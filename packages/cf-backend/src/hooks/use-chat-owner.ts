/** One chat's connection and conversation: its socket, its transcript and sends, and the opening it reads. */
import { useState, useCallback, useEffect, useRef, useMemo, type RefObject } from "react";
import { useAgent } from "agents/react";
import { Cause, Effect } from "effect";
import {
  digestOfUiPart, ORCHESTRATOR_AGENT_SLUG, PAGE_KEEPALIVE, hostedActorSocketPath, type ActorSnapshot, type InlineSteer, type PlanReview,
  type ReasoningEffort,
} from "@kinu.run/core";
import { useAgentChat } from "@cloudflare/ai-chat/react";
import { uploadOfPart } from "@/lib/attachments-api";
import type { FileUIPart, UIMessage } from "ai";
import * as v from "valibot";
import type { SendLanding, SendState } from "@kinu.run/core";
import { workspaceRpc } from "@/lib/workspace-rpc";
import { reportedPath, socketAddress } from "@kinu.run/core/utils/client-address";
import type { OrchestratorAgent } from "@/orchestrator";
import { sendLanding } from "@kinu.run/core";
import { attempt, attemptInItsWords, chainOf, detach, detachPromise, diagnostics, KinuError, settle } from "@kinu.run/core/obs";
import {
  createSessionRecovery, fetchDeployedBuildSha, isNewerDeployedBuild, pageDeployedBuildSha, reportChatStreamFailure,
  routeTemplateOf, workspaceRoute, type SessionRecovery,
} from "@kinu.run/core";
import { abandonTurn, abandonTurnIfOwner, admitTurn, newSendLatch } from "@kinu.run/core";
import { terminalChatError, turnFailure, type ChatTurnError } from "@kinu.run/core";
import { MESSAGE_AMENDED_FRAME, turnLiveness, SLATE_PUSH_EVENT, slatePushes, TURN_CLAIM_FRAME, type TurnClaimState } from "@kinu.run/core";
import { useSocketFrames, type SocketFrame } from "./socket-frames";
import type { ConnectionStatus } from "./use-workspace-rpc";
import type { SeedEdge } from "./use-chat-thread";
import {
  createLiveRefreshAdmission, formatWorkspaceError, loadWorkspaceSnapshot, readFailureText, refreshLiveResource,
  SNAPSHOT_SEEDED_SOURCES, type ErrorSource, type LiveRefreshAdmission, type LiveRefreshSource,
} from "@kinu.run/core";
import { PlanReviewSchema, PositionCursorSchema, UIMessageSchema } from "@kinu.run/core";
import { keep, kept } from "@kinu.run/core/utils/kept";
import { useRosterYield } from "@/hooks/use-workspace-roster";

/** `stdout`/`stderr` are clipped by the server; `*_len` are the stored lengths, so the pane
 *  can say what it withheld. */
export interface ExecutorOutput {
  id: string; command: string;
  stdout: string; stdout_len: number;
  stderr: string; stderr_len: number;
  exit_code: number; created_at: number;
}

export interface KinuActorAddress {
  workspace: string;
  subagent?: string;
}

/** Where the message landed, once its request has ended; it rejects `cancelled` when no turn took it, as when a Stop
 *  handed it back. Null: the press was not taken. */
export type SendAdmission = Promise<SendLanding> | null;

/** The snapshot and the lists the first screen draws, in the one read a workspace tab opens with: as the server answers it. */
export type WorkspaceOpening = Awaited<ReturnType<OrchestratorAgent["getWorkspaceOpening"]>>;

/** Doubling from 1s, capped so a long outage keeps a slow heartbeat instead of hammering the DO. */
const RETRY_BASE_MS = 1_000;

const RETRY_MAX_MS = 30_000;

export interface WorkspaceExtension {
  readonly snapshot: (snap: WorkspaceOpening, isSourceCurrent: (source: LiveRefreshSource) => boolean) => Effect.Effect<void>;
  readonly frame: (msg: SocketFrame) => Promise<void>;
  readonly refresh: () => void;
  readonly jobs: () => Promise<void>;
}

/**
 * Chats revisited in this page: switching to one paints the transcript it showed last while its socket reconnects
 * (2026-10-09 on production: 113-130 ms desktop, 330-404 ms mobile before a chat's transcript arrived). The socket's
 * own transcript replaces it as it lands. Bounded to the chats a person moves between; each holds only the window its
 * pane already held.
 */
const REVISITED_CHATS = 8;

const revisited = new Map<string, UIMessage[]>();

/** The last window the room sent a chat, as the client's own store keeps it (`utils/kept.ts`): the frame it came in. */
const KeptWindowSchema = v.object({ messages: v.pipe(v.array(UIMessageSchema), v.minLength(1)), older: v.optional(v.nullable(PositionCursorSchema)) });

const windowPath = ({ workspace, subagent }: KinuActorAddress): readonly string[] => ["chats", workspace, ...(subagent?.split("/") ?? [])];

/** What a chat showed last: in this page, else on this device. */
function lastWindow(address: KinuActorAddress, actorKey: string): v.InferOutput<typeof KeptWindowSchema> | undefined {
  const messages = revisited.get(actorKey);

  return messages === undefined ? kept(windowPath(address), KeptWindowSchema) : { messages };
}

/** Hoisted, so a chat with no stamped rows keeps one map across renders. */
const NO_AMENDED: ReadonlyMap<string, UIMessage> = new Map();

function keepRevisited(actorKey: string, messages: UIMessage[]): void {
  revisited.delete(actorKey);
  revisited.set(actorKey, messages);

  for (const oldest of revisited.keys()) {
    if (revisited.size <= REVISITED_CHATS) break;
    revisited.delete(oldest);
  }
}

/** Where a window's scroll-back reads on from; null for one that does not say. */
function edgeOf(window: { readonly messages?: readonly { readonly id: string }[] | undefined; readonly older?: SeedEdge["older"] | undefined } | undefined): SeedEdge | null {
  return window?.older === undefined ? null : { from: window.messages?.[0]?.id ?? null, older: window.older };
}

/** A turn's wait on its provider as the composer counts it down: `untilMs` is this browser's clock, and `retry` which
 *  of the call's `retries` comes after it. */
export interface ProviderWaitShown {
  readonly provider: string;
  readonly untilMs: number;
  readonly retry?: number;
  readonly retries?: number;
}

export function useChatOwner(target: KinuActorAddress, extension: RefObject<WorkspaceExtension | null> | null) {
  const { workspace, subagent } = target;

  const actorAddress = useMemo<KinuActorAddress>(() => (subagent ? { workspace, subagent } : { workspace }), [workspace, subagent]);

  const actorKey = useMemo(
    () => JSON.stringify([actorAddress.workspace, subagent ?? null]),
    [actorAddress.workspace, subagent],
  );

  const isSubagent = subagent !== undefined;
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>("connecting");
  /**
   * Whether the server has answered the resume probe the SDK sends as this socket opens. Until it has, the chat is not
   * settled: `useChat` keeps one status for a resume and a send, so a send before the answer has its turn's state ended
   * by it (the Stop of a new chat's opening turn lasted 10 ms, 2026-10-14), and a stream the drop interrupted is still
   * the SDK's to rejoin. `answered` is the open socket's wait for it, settled once the answer is committed, after every
   * reader of its frame: the SDK's own reader may run after this hook's, and the resume it then ends set the status a
   * send had just set (a new chat's opening showed Send, not Stop, for its whole first wait, 2026-10-18). The answered
   * socket's own wait is the state, so a close and the next answer committed together still settle the next one.
   */
  const [answeredProbe, setAnsweredProbe] = useState<ReturnType<typeof Promise.withResolvers<void>> | null>(null);
  const probeAnswered = answeredProbe !== null;
  const answered = useRef(Promise.withResolvers<void>());

  useEffect(() => {
    answeredProbe?.resolve();
  }, [answeredProbe]);

  /** Its agent as the pane draws it: set by each completed load, cleared only by a switch to another chat, so it means
   *  "this chat has last known data". */
  const [actorSnapshot, setActorSnapshot] = useState<ActorSnapshot | null>(null);
  // Keyed by source so one recovery never erases another's error; none expire on a timer.
  const [errors, setErrors] = useState<Partial<Record<ErrorSource, string>>>({});

  const setSourceError = useCallback((source: ErrorSource, message: string | null) => {
    setErrors((prev) => {
      if ((prev[source] ?? null) === message) return prev;
      const next = { ...prev };

      if (message) next[source] = message; else delete next[source];

      return next;
    });
  }, []);

  const liveRefreshAdmissionRef = useRef<LiveRefreshAdmission | null>(null);

  liveRefreshAdmissionRef.current ??= createLiveRefreshAdmission();

  const liveRefreshAdmission = liveRefreshAdmissionRef.current;

  const refreshCurrentLiveResource = useCallback(<Value,>(
    source: LiveRefreshSource,
    read: () => Promise<Value>,
    apply: (value: Value) => void,
  ) => refreshLiveResource({
    source,
    read,
    apply,
    report: setSourceError,
    isCurrent: liveRefreshAdmission.admit(actorKey, source),
  }), [actorKey, liveRefreshAdmission, setSourceError]);

  useEffect(() => {
    liveRefreshAdmission.activateActor(actorKey);

    return () => liveRefreshAdmission.invalidateActor(actorKey);
  }, [actorKey, liveRefreshAdmission]);

  const error = formatWorkspaceError(errors, actorSnapshot !== null);
  /** Read by the socket's reader at each frame; null on the workspace pane, and until the load resolves it. */
  const ownActorIdRef = useRef<string | null>(null);
  const [paneActorId, setPaneActorId] = useState<string | null>(null);
  const [planFocus, setPlanFocus] = useState<string | null>(null);
  const knownPlans = useRef(new Set<string>());
  const [modelFallbacks, setModelFallbacks] = useState<string[]>([]);
  /** Seeded by the snapshot each (re)connect loads, then replaced by every `turn_claim` frame. */
  const [turnClaim, setTurnClaim] = useState<TurnClaimState>({ kind: "settled" });

  // Shown from the moment the server takes a steer until its durable user row arrives.
  const [steerRuns, setSteerRuns] = useState<InlineSteer[]>([]);
  // Every frame ending a chat response in failure (`terminalChatError`), the runtime's refusal of this tab among them,
  // whose request id the ws transport may not hold. A stream's own error is read live from useChat (`standingStreamError`).
  const [frameError, setFrameError] = useState<ChatTurnError | null>(null);

  /** This chat's turn waiting on its provider, told only to the turn's own windows. Cleared by the next stream frame or
   *  socket close; the notice itself ends at `untilMs`, the wait's end on this browser's clock. */
  const [providerWait, setProviderWait] = useState<ProviderWaitShown | null>(null);
  const [activePlan, setActivePlan] = useState<PlanReview | null>(null);
  // What this chat showed when it was last open here, drawn until its connect frame lands.
  const [lastShown] = useState(() => lastWindow(actorAddress, actorKey));
  // Set by the connect frame, or by a revisited chat's last transcript, which is never empty; the only things that
  // entitle the pane to draw a conversation. False is "not yet", never "nothing".
  const [transcriptSeeded, setTranscriptSeeded] = useState(lastShown !== undefined);
  // Where each window the room sent starts reading older rows from: scroll-back continues from the one it shows first.
  const [seedEdge, setSeedEdge] = useState<SeedEdge | null>(() => edgeOf(lastShown));
  // The rows the room's newest window holds, a revisited chat's last ones until it lands: what a finished turn drew. A
  // turn a signal opened draws into the last row none of them is (`liveTailRow`).
  const [stored, setStored] = useState<ReadonlySet<string>>(() => new Set(lastShown?.messages.map((message) => message.id)));
  // Rows the room stamped after they ended, by id, latest stamp each: drawn over whichever copy the tab holds.
  const [amended, setAmended] = useState<ReadonlyMap<string, UIMessage>>(NO_AMENDED);

  const clearProviderWait = useCallback(() => setProviderWait(null), []);

  const agentOptions: Parameters<typeof useAgent>[0] = {
    agent: ORCHESTRATOR_AGENT_SLUG,
    name: actorAddress.workspace,
    ...socketAddress(),
    // onOpen always wins: a successful reopen must recover from a prior onError.
    onOpen: useCallback(() => setConnectionStatus("connected"), []),
    onClose: useCallback(() => {
      // No close-code list: the SDK classifies terminal closes (`isTerminalCloseEvent`) and
      // publishes `connectionError`.
      setConnectionStatus("disconnected");
      setAnsweredProbe(null);

      // The next socket asks anew: a send still waiting on this one's answer waits on that one's.
      const next = Promise.withResolvers<void>();

      answered.current.resolve(next.promise);
      answered.current = next;
      // Nothing can re-announce this socket's wait once it is gone.
      clearProviderWait();
    }, [clearProviderWait]),
    // Transient no-op; partysocket auto-reconnects and the next onOpen recovers.
    onError: useCallback(() => {}, []),
  };

  if (subagent) {
    // The actor's own chat path under this room, not the SDK's `sub` facet hop: there is no child
    // Durable Object, so that path is refused. See `hostedActorSocketPath`.
    agentOptions.path = hostedActorSocketPath(subagent);
  }

  const agent = useAgent(agentOptions);

  // The page's other socket waits until this chat has its transcript, or its socket has closed (`useRosterYield`).
  useRosterYield(!transcriptSeeded && (connectionStatus === "connecting" || connectionStatus === "connected"));

  // Whoever a frame names: a rename, stream bookkeeping, a provider wait, a turn's error.
  const everyFrame = useCallback((data: SocketFrame) => {
    if (data.type === "cf_agent_stream_resuming" || data.type === "cf_agent_stream_resume_none") {
      setAnsweredProbe(answered.current);
    } else if (data.type === "provider_wait") {
      // Each wait in a chain replaces the one before.
      setProviderWait({
        provider: data.provider, untilMs: Date.now() + data.waitMs,
        ...(data.retry !== undefined && data.retries !== undefined && { retry: data.retry, retries: data.retries }),
      });
    } else if (data.type === "cf_agent_use_chat_response") {
      // A stream frame ends the wait; the on-connect replay must not paint "waiting" either.
      clearProviderWait();
      const failed = terminalChatError(data);

      if (failed !== null) setFrameError(failed);
    }
  }, [clearProviderWait]);

  /** Openings whose landing is not known yet. The SDK sends the whole thread with each request and the room sends the
   *  agent every message in it the agent does not hold, so words a Stop handed back, this tab's Stop or another's, ran on
   *  the next request: none carries these but the request that submits them. Each by its landing, which settles in the
   *  microtasks its caller puts words no turn read back in the draft. */
  const unlanded = useRef(new Map<string, Promise<void>>());

  /** Stops still waiting on the landings they found unknown: the composer stays on the Stop until each is known, so words
   *  a Stop hands back are in the draft before Send returns (1008-e: a Continue sent first ran without the brief). */
  const [stopsLanding, setStopsLanding] = useState(0);

  const {
    messages,
    sendMessage,
    setMessages,
    regenerate,
    stop,
    isStreaming: streamingTokens,
    status: chatStatus,
    error: streamError,
    clearError: clearStreamError,
    connectionError,
  } = useAgentChat({
    agent,
    // The connect frame seeds the transcript; `transcriptSeeded` holds the skeleton until it, or a revisit's last one.
    getInitialMessages: null,
    ...(lastShown !== undefined && { messages: lastShown.messages }),
    // Matches the SDK default (cloudflare/agents#2058), pinned so an upstream change cannot move it.
    throttle: 50,
    // A submit's own message is its newest. A Retry's window keeps them: the room reruns its newest user message, and
    // sends the agent no words of it.
    prepareSendMessagesRequest: ({ messages: thread, trigger }) => (trigger === "submit-message"
      ? { body: { messages: thread.filter((message, at) => at === thread.length - 1 || !unlanded.current.has(message.id)) } }
      : {}),
  });

  useEffect(() => {
    if (transcriptSeeded && messages.length > 0) keepRevisited(actorKey, messages);
  }, [actorKey, messages, transcriptSeeded]);

  /** The SDK's flag is false during `submitted` (message sent, no token yet); including it keeps
   *  the composer from admitting a second press in that window. */
  const isStreaming = streamingTokens || chatStatus === "submitted";

  /** The one answer to "is a turn live", folded over the durable claim and the socket. The claim covers a turn
   *  that began before this tab loaded; the socket, one that begins while it is open. */
  const liveness = useMemo(
    () => turnLiveness({ claim: turnClaim, streaming: isStreaming || stopsLanding > 0 }),
    [turnClaim, isStreaming, stopsLanding],
  );

  /** The latch is mutated in the statement that reads it, so a second press in one tick sees it
   *  held. `isStreaming` only mirrors it for rendering. */
  const sendLatch = useRef(newSendLatch());

  /** Every send that starts a turn, the opening's, the composers' and Retry's, begins once the socket's probe is
   *  answered: no caller can send into the probe's answer, and none checks for itself. A Stop pressed meanwhile
   *  frees the latch, and the send never goes. The admitted run, which settles once the send's request has ended or
   *  never went; null when another turn holds the latch. */
  const startTurn = useCallback((begin: () => Promise<void>): Promise<void> | null => admitTurn(sendLatch.current, async () => {
    const owner = sendLatch.current.owner;

    setModelFallbacks([]);
    await answered.current.promise;

    if (sendLatch.current.owner !== owner) return;

    await begin();
  }), []);

  // Read live, never latched. A stream whose socket closes mid-answer ends in an error (agents 0.26,
  // `interruptChatStream`) that the reconnect's resume replaces, clearing useChat's error as it starts: until the
  // reopened socket's probe is answered the turn is the SDK's to rejoin, not a failed one. On the reconnect row the
  // error stood between the open and the resume as a Retry notice (2026-10-14).
  const standingStreamError = connectionStatus === "connected" && probeAnswered ? streamError : undefined;

  const turnError = frameError ?? (standingStreamError === undefined
    ? null
    : { body: standingStreamError.message || String(standingStreamError), refused: false });

  // A failure the newest answer records is drawn on it, where a reload finds it too.
  const chatError = turnError?.refused === false && turnFailure({ metadata: messages.at(-1)?.metadata }) !== null ? null : turnError;

  const clearChatError = useCallback(() => {
    setFrameError(null);
    clearStreamError();
  }, [clearStreamError]);

  useEffect(() => {
    if (!standingStreamError) return;
    const failed = standingStreamError;

    // Reported once per failure; a report that cannot be sent is a diagnostic, never the page's failure.
    detach(Effect.catchCause(Effect.promise(() => reportChatStreamFailure(failed, subagent === undefined ? "root" : "actor", {
      release: pageDeployedBuildSha(),
      route: routeTemplateOf(reportedPath(workspaceRoute(workspace))),
    })), (unsent) => Effect.sync(() => { diagnostics.event("client_error.reporter_failed", { reason: chainOf(unsent) }); })));
  }, [standingStreamError, subagent, workspace]);

  // Version skew: /api/health's build sha against the page's own (`pageDeployedBuildSha`), on each reconnect.
  const [newerDeployedBuild, setNewerDeployedBuild] = useState(false);

  const refreshDeployedBuild = useCallback(async () => {
    if (isNewerDeployedBuild(pageDeployedBuildSha(), await fetchDeployedBuildSha())) setNewerDeployedBuild(true);
  }, []);

  // A generation counter, because a ref cannot retrigger an effect. Bumped by backoff retry, every
  // reconnect after the first, and `retryLoad`. Calls queue client-side while the socket is down.
  const [loadGeneration, setLoadGeneration] = useState(0);
  const failureStreak = useRef(0);

  // `agentRef` indirection keeps the recovery callbacks stable across renders.
  const agentRef = useRef(agent);
  agentRef.current = agent;
  const sessionRecoveryRef = useRef<SessionRecovery | null>(null);

  sessionRecoveryRef.current ??= createSessionRecovery({
    refetch: () => setLoadGeneration((g) => g + 1),
    forceRedial: () => agentRef.current?.reconnect(),
  });

  const sessionRecovery = sessionRecoveryRef.current;
  // Policy lives in core utils/session-recovery.ts; a corpse socket (open but every RPC times out)
  // is forced to redial.
  const recoveryFirstOpen = useRef(true);
  useEffect(() => {
    if (!agent) return;

    const opened = () => {
      const isFirst = recoveryFirstOpen.current;
      recoveryFirstOpen.current = false;
      sessionRecovery.socketOpened(isFirst);

      if (isFirst) return;
      detach(Effect.catch(attempt({ doing: 'check the deployed build after reconnect', otherwise: 'io' }, refreshDeployedBuild), (failed) => Effect.sync(() => {
        diagnostics.failure('session.build_check_failed', failed);
      })));
    };

    agent.addEventListener("open", opened);

    return () => agent.removeEventListener("open", opened);
  }, [agent, refreshDeployedBuild, sessionRecovery]);

  // A reconnect or manual retry changes the transport identity so mounted readers reload too.
  // A call's failure is the caller's as it came; the recovery only counts it.
  const rpc = useMemo(() => workspaceRpc(<T,>(method: string, args?: unknown[]): Promise<T> => settle(Effect.tapDefect(
    Effect.tap(Effect.promise(() => agent.call<T>(method, args)), () => Effect.sync(() => { sessionRecovery.rpcSucceeded(); })),
    (cause) => Effect.sync(() => { sessionRecovery.rpcFailed({ cause }, agent.readyState === WebSocket.OPEN); }),
  ))), [agent, sessionRecovery, loadGeneration]);

  // Answered by the socket's auto-response, never the object: an idle page wakes nothing (2026-09-26, 180 RPCs a
  // minute to none). A silently dead socket shows in the next calls' timeouts, the workspace's and an agent's alike.
  useEffect(() => {
    if (connectionStatus !== "connected") return;

    const id = setInterval(() => {
      if (agent.readyState === WebSocket.OPEN) agent.send(PAGE_KEEPALIVE.ping);
    }, 25_000);

    return () => clearInterval(id);
  }, [agent, connectionStatus]);

  // Speaks only for itself. Re-running admits a newer load, which retires this one. It starts a microtask after the
  // commit, so a load retired in the commit that made it (a remount, StrictMode's included) issues no read: the opening
  // is a dozen reads, and a retired one paid them all for nothing (2026-10-09, two openings per arrival in the gallery).
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let disposed = false;

    detach(Effect.catch(Effect.gen(function* () {
      yield* Effect.promise(() => Promise.resolve());

      if (disposed) return;

      const outcome = yield* loadWorkspaceSnapshot(
        loadChat,
        setSourceError,
        (requestKey) => liveRefreshAdmission.admit(actorKey, requestKey),
        // A hosted chat's load seeds only its plan; the workspace's seeds every read its opening carries.
        isSubagent ? ["plan"] : SNAPSHOT_SEEDED_SOURCES,
      );

      if (disposed || outcome === "superseded") return;

      if (outcome === "loaded") {
        failureStreak.current = 0;

        return;
      }

      const delay = Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** failureStreak.current);
      failureStreak.current += 1;
      timer = setTimeout(() => setLoadGeneration((g) => g + 1), delay);
    }), (failed) => Effect.sync(() => { diagnostics.failure('workspace.initial_snapshot_task_failed', failed); })));

    return () => {
      disposed = true;
      clearTimeout(timer);
    };
  }, [actorKey, isSubagent, liveRefreshAdmission, loadGeneration, rpc, setSourceError, subagent, workspace]);

  /** Aborts the SDK request and the server turn in parallel. Unread messages come back on their
   *  `returned` broadcasts. Releases the send latch on settle, success or failure. */
  const abortChat = useCallback((): Promise<void> => {
    // Snapshot before the awaits: a Send admitted meanwhile owns the latch and must keep it.
    const aborting = sendLatch.current.owner;
    const landing = [...unlanded.current.values()];

    // Drawn with the Stop press itself.
    if (landing.length > 0) setStopsLanding((stops) => stops + 1);

    // The latch is released and the jobs read whether or not the abort was answered; its failure is the caller's.
    return settle(Effect.ensuring(Effect.asVoid(Effect.promise(() => Promise.all([stop(), rpc("cancelCurrentWork", [])]))), Effect.gen(function* () {
      abandonTurnIfOwner(sendLatch.current, aborting);
      yield* Effect.catch(attempt({ doing: 'refreshing live workspace data', otherwise: 'io' }, async () => extension?.current?.jobs()), (failed) => Effect.sync(() => {
        diagnostics.failure('workspace.abort_refresh_failed', failed);
      }));

      // Released in the render the caller's restore of handed-back words lands in: both follow the same landings.
      if (landing.length > 0) {
        yield* Effect.promise(() => Promise.all(landing));
        setStopsLanding((stops) => stops - 1);
      }
    })));
  }, [stop, rpc, extension]);

  const adoptPlan = (plan: PlanReview): void => {
    const key = `${plan.id}:${plan.revision}`;

    if (!knownPlans.current.has(key) && plan.status === "pending") setPlanFocus(key);
    knownPlans.current.add(key);
    setActivePlan(plan);
  };

  const paneFrame = async (msg: SocketFrame, text: string): Promise<void> => {
    if (msg.type === "cf_agent_chat_messages") {
      setTranscriptSeeded(true);
      setStored(new Set(msg.messages?.map((message) => message.id)));

      if (msg.older !== undefined) setSeedEdge(edgeOf(msg));
      keep(windowPath(actorAddress), text);
    } else if (msg.type === "model_fallback") {
      setModelFallbacks((prev) => [...prev, msg.message]);
    } else if (msg.type === "steer_status") {
      // `returned` (handed back to the composer) and `turn` (now its own user turn) both remove the bubble.
      setSteerRuns((prev) => msg.status === "returned" || msg.status === "turn"
        ? prev.filter((s) => s.id !== msg.steerId)
        : [
          ...prev.filter((s) => s.id !== msg.steerId),
          {
            id: msg.steerId, text: msg.text, state: msg.status,
            atStep: msg.atStep ?? null,
          },
        ]);
    } else if (msg.type === "plan_updated") {
      adoptPlan(msg.plan);
    } else if (msg.type === TURN_CLAIM_FRAME) {
      setTurnClaim(msg.claim);
    } else if (msg.type === MESSAGE_AMENDED_FRAME) {
      setAmended((rows) => new Map(rows).set(msg.message.id, msg.message));
    } else if (msg.type === SLATE_PUSH_EVENT) {
      // What an answer's page's server pushed, to each frame this chat draws it in.
      slatePushes.deliver(msg.page, msg.data);
    } else {
      await extension?.current?.frame(msg);
    }
  };


  useSocketFrames(agent, () => ({ isSubagent, ownActorId: ownActorIdRef.current }), { everyFrame, paneFrame });

  const retryLoad = useCallback(() => {
    failureStreak.current = 0;
    setSourceError("model", null);
    // The SDK stops auto-redialling exactly when it sets `connectionError`, so Retry must force one.
    sessionRecovery.manualRetry(agentRef.current?.connectionError != null);

    extension?.current?.refresh();
  }, [extension, sessionRecovery, setSourceError]);

  /** Never edits the claim locally: the server's `turn_claim` frame retires the button, so a refused
   *  recovery still shows as stuck. Resolves the failure reason (also the workspace notice) or null. */
  const recoverTurn = useCallback(async (): Promise<string | null> => {
    setSourceError("recover", null);

    return settle(Effect.catchCause(Effect.map(Effect.promise(() => rpc("recoverStrandedTurn", [])), () => {
      extension?.current?.refresh();

      return null;
    }), (failed) => Effect.sync(() => {
      const reason = `Recovery failed: ${readFailureText({ cause: Cause.squash(failed) })}`;

      setSourceError("recover", reason);

      return reason;
    })));
  }, [extension, rpc, setSourceError]);

  /**
   * This chat's agent, the workspace's or a hosted one's, read the same way. The workspace's comes in its opening, one
   * round trip: a second awaited RPC for the active plan made a plan-gated composer paint in build mode and jump, and
   * the lists the first screen draws came back a wave later. The exploration canvas is not seeded here; its surface
   * fetches its own.
   */
  function loadChat(
    isCurrent: () => boolean,
    isSourceCurrent: (source: LiveRefreshSource) => boolean,
  ): Effect.Effect<void, KinuError> {
    return Effect.gen(function* () {
      const opening = isSubagent ? null : yield* Effect.promise(() => rpc("getWorkspaceOpening", []));
      // The root resolves the name through its directory, so a tab cannot ask about a non-child actor.
      const chat = opening?.chat ?? (yield* Effect.promise(() => rpc("getActorSnapshot", [subagent])));

      if (!isCurrent()) return;
      // Decoded before anything is published: a chat whose plan does not decode fails whole, never half-loaded nor read
      // as "no plan".
      const loadedPlan = yield* parseActivePlanReview({ value: chat.activePlan });

      // Set before anything is admitted: stamped frames are a hosted chat's only while the id matches, and a page request
      // without it reads the workspace's rows.
      if (isSubagent) {
        ownActorIdRef.current = chat.actorId;
        setPaneActorId(chat.actorId);
      }

      setActorSnapshot(chat);

      if (isSourceCurrent("plan")) {
        if (loadedPlan) knownPlans.current.add(`${loadedPlan.id}:${loadedPlan.revision}`);
        setActivePlan(loadedPlan);
      }

      // Replace, never merge: durable rows are the authority, so a reconnecting tab learns missed
      // transitions and drops settled chips. A racing broadcast upserts by id afterwards.
      setSteerRuns([...chat.pendingSteers]);

      if (opening === null) return;
      setTurnClaim(opening.turnClaim);
      yield* extension?.current?.snapshot(opening, isSourceCurrent) ?? Effect.void;
    });
  }

  useEffect(() => {
    setLoadGeneration(0);
    failureStreak.current = 0;
    // The abandoned turn's stale owner token can no longer release the latch, so a late
    // completion cannot open it for the next holder.
    abandonTurn(sendLatch.current);
    setErrors({});
    setActorSnapshot(null);
    knownPlans.current.clear();
    setPlanFocus(null);
    setActivePlan(null);
    setFrameError(null);
    setModelFallbacks([]);
    // The last actor's id would admit its frames here and page its history.
    ownActorIdRef.current = null;
    setPaneActorId(null);
  }, [workspace, subagent]);

  /**
   * Idle: starts a turn under the send latch via the SDK chat path; the agent may still read it mid-turn, as a turn this
   * tab has not heard of yet runs, and any tab's Stop may hand it back before a turn takes it. Otherwise the actor's
   * `send` RPC splices it into the running turn or runs it as the next turn. Either way, where it landed is read from
   * the workspace's record of the message under the id minted here; nothing here re-sends. `null`: nothing was sent.
   * The decision reads the latch, not `isStreaming`: two presses in one tick both see stale reactive state.
   */
  const sendChat = useCallback((
    content: string,
    files: FileUIPart[] = [],
    mode: "plan" | "build" = "build",
  ): SendAdmission => {
    const parts: UIMessage["parts"] = [
      ...files,
      ...(content ? [{ type: "text" as const, text: content }] : []),
    ];

    if (parts.length === 0) return null;

    // Id minted here, so a send whose socket closes before its answer is still asked about by name.
    const id = crypto.randomUUID();

    const record = {
      open: () => agent.readyState === WebSocket.OPEN,
      awaitSend: (sent: string) => agent.call<SendState>("awaitSend", [sent], { timeout: 0 }),
    };

    if (sendLatch.current.owner === null && !isStreaming) {
      const run = startTurn(() => {
        setFrameError(null);

        return sendMessage({ id, role: "user", parts, metadata: { kinuMode: mode } });
      });

      if (run !== null) {
        const landed = Promise.withResolvers<void>();

        unlanded.current.set(id, landed.promise);

        // Words no turn took leave the chat: they return to their composer.
        return settle(Effect.ensuring(
          Effect.tapError(attemptInItsWords("io", () => sendLanding(record, run, id)), (refused) => Effect.sync(() => {
            if (refused.code === "cancelled") setMessages((shown) => shown.filter((message) => message.id !== id));
          })),
          Effect.sync(() => {
            unlanded.current.delete(id);
            landed.resolve();
          }),
        ));
      }
    }

    // A Plan-locked message that misses its turn must still run as a Plan turn.
    // Each by the path its upload answered: the message carries no bytes. A part naming none is refused at admission.
    const attachments = files.map((file) => {
      const digest = digestOfUiPart(file);

      return { filename: file.filename ?? "attachment", mediaType: file.mediaType, path: uploadOfPart(file) ?? "", ...(digest !== null && { digest }) };
    });

    return sendLanding(record, rpc("send", [content, id, attachments, mode]), id);
  }, [startTurn, sendMessage, setMessages, isStreaming, rpc, agent]);

  /** `regenerate`, not `sendMessage`, which appended a duplicate user message per press. Under the
   *  same latch as `sendChat`: a retry starts a turn. */
  const retryLastMessage = useCallback((): boolean => {
    if (messages.length === 0) return false;

    const run = startTurn(() => {
      setFrameError(null);

      return regenerate();
    });

    if (run === null) return false;
    // Its stream tells how the turn ended; a run that fails outside it is reported, never dropped.
    detachPromise(() => run);

    return true;
  }, [startTurn, messages.length, regenerate]);

  /** Every per-chat call names a hosted chat's agent last; the workspace's names none. */
  const actorArgs = useMemo((): [] | [string] => (subagent === undefined ? [] : [subagent]), [subagent]);

  /** Resolves null on success or the failure reason, which is also recorded on `error` after the
   *  picker is rolled back. Callers reporting "Saved" must check the result; it never rejects. */
  const setModel = useCallback(async (modelId: string): Promise<string | null> => {
    const showing = (model: string) => setActorSnapshot((prev) => prev ? { ...prev, model: { ...prev.model, model } } : prev);

    showing(modelId);

    const call = <A,>(work: () => Promise<A>) => Effect.tryPromise({ try: work, catch: (cause) => ({ cause }) });

    return settle(Effect.catch(Effect.map(call(() => rpc("setModel", [modelId, ...actorArgs])), ({ spec }) => {
      // The server may have normalized the spec.
      if (spec) showing(spec);
      setSourceError("model", null);

      return null;
    }), (refused) => Effect.gen(function* () {
      // Roll back to the model the chat runs, so the picker never shows an unsaved one.
      const reason = `Could not switch model: ${readFailureText(refused)}`;

      const reread = yield* Effect.match(call(() => rpc("getActorSnapshot", actorArgs)), {
        onSuccess: (snapshot) => {
          showing(snapshot.model.model);

          return "";
        },
        onFailure: (unread) => `. Could not re-read the saved model either (${readFailureText(unread)}), so the picker may not show the saved model`,
      });

      setSourceError("model", reason + reread);

      return reason + reread;
    })));
  }, [rpc, setSourceError, actorArgs]);

  /** Null clears to the tier's. Optimistic, rolled back on refusal. */
  const setReasoningEffort = useCallback((effort: ReasoningEffort | null): Promise<void> => {
    const before = actorSnapshot?.reasoningEffort ?? null;

    setActorSnapshot((prev) => prev ? { ...prev, reasoningEffort: effort } : prev);

    return settle(Effect.match(Effect.tryPromise({ try: () => rpc("setReasoningEffort", [effort, ...actorArgs]), catch: (cause) => ({ cause }) }), {
      onSuccess: () => { setSourceError("model", null); },
      onFailure: (refused) => {
        setActorSnapshot((prev) => prev ? { ...prev, reasoningEffort: before } : prev);
        setSourceError("model", `Could not set the thinking level: ${readFailureText(refused)}`);
      },
    }));
  }, [rpc, setSourceError, actorArgs, actorSnapshot?.reasoningEffort]);

  // A plan that does not decode fails the read, reported as a failed read is.
  const rereadPlan = useCallback(() => refreshCurrentLiveResource(
    "plan",
    () => settle(Effect.flatMap(Effect.promise(() => rpc("getActivePlanReview", [])), (plan) => parseActivePlanReview({ value: plan }))),
    setActivePlan,
  ), [refreshCurrentLiveResource, rpc]);

  return {
    chat: {
      messages,
      /** Null when nothing is being waited on: "working" vs "waiting on {provider}". */
      providerWait,
      liveness,
      recoverTurn,
      /** Until true, empty `messages` means "not delivered", not "there is nothing". */
      transcriptSeeded,
      /** Where the newest window's scroll-back reads on from (`use-chat-thread.ts`). */
      seedEdge,
      /** The rows the room's newest window holds: a live turn's row is never one of them (`liveTailRow`). */
      stored,
      /** Rows stamped after they ended, by id: each replaces the copy the tab holds (`use-chat-thread.ts`). */
      amended,
      connectionStatus,
      /** Set when reconnecting cannot help (not this caller's workspace, or gone). The SDK owns the
       *  classification and clears it on open. */
      terminalClose: connectionError,
      /** Latched once per page load. */
      newerDeployedBuild,
      /** Never auto-expires. */
      error,
      /** Also cancels the pending backoff retry and clears a stale action error. */
      retryLoad,
      chatError,
      clearChatError,
      retryLastMessage,
      actorSnapshot,
      activePlan,
      planFocus,
      sendChat,
      abortChat,
      /** Answered, and refused while a turn runs; the clear frame the server sends ahead of the answer empties every window. */
      clearConversation: () => rpc("clearConversation", []),
      setModel,
      setReasoningEffort,
      modelFallbacks,
      /** Returned steers are removed by the server's broadcast, not by the surface. */
      steerRuns,
      rpc,
      rawAgent: agent,
      actorAddress,
      isSubagent,
      /** Addresses cursored reads of this chat's older history. */
      paneActorId,
    },
    link: {
      agent, rpc, actorKey, liveRefreshAdmission, refreshCurrentLiveResource, setSourceError, errors,
      loaded: actorSnapshot !== null, streaming: isStreaming, rereadPlan,
    },
  };
}

export type ChatLink = ReturnType<typeof useChatOwner>["link"];

/** The opening's plan, or null when it holds none; a plan that does not decode fails the opening. */
function parseActivePlanReview({ value }: { value: unknown }): Effect.Effect<PlanReview | null, KinuError> {
  const parsed = v.safeParse(v.nullable(PlanReviewSchema), value);

  return parsed.success
    ? Effect.succeed(parsed.output)
    : Effect.fail(new KinuError("bad_input", "Active plan returned an invalid response", { cause: new v.ValiError(parsed.issues) }));
}
