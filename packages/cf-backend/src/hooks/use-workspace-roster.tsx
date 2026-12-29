/** The owner's roster: pages read from the owner's object, kept current by one socket per tab. */
import { Cause, Effect } from 'effect';
import * as v from "valibot";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { rosterBucket, rosterMatches, AccountForegroundFrameSchema, AccountMemoryFrameSchema, RosterFrameSchema, RosterPageSchema, type RosterCounts, type RosterEntry, type RosterFrame, type RosterPage, type WorkspaceEntry, rosterComesBefore } from "@kinu.run/core";
import type { AccountMemoryProposal, ForegroundReport } from "@kinu.run/core";
import {
  decideAccountMemory, getAccountMemory, listWorkspaces, registerWorkspace, ROSTER_SOCKET_ROUTE,
  type KeptImportFact, type RosterFilterBucket,
} from "@/lib/user-api";
import { ApiError } from "@/lib/http";
import { keep, kept } from "@kinu.run/core/utils/kept";
import { socketUrl } from "@kinu.run/core/utils/client-address";
import { detach, diagnostics, renderThrownChain, settle, settleSync, tolerate } from "@kinu.run/core/obs";

const ROSTER_PAGE = 50;

export const RECENT_WORKSPACES = 5;

const NO_COUNTS: RosterCounts = { all: 0, needs: 0, working: 0, idle: 0, unreported: 0, decisions: 0 };

type FrameListener = (frame: RosterFrame) => void;

export interface RosterFilter {
  readonly bucket?: RosterFilterBucket;
  readonly q?: string;
}

interface RosterPages {
  readonly entries: readonly RosterEntry[];
  readonly total: number;
  readonly counts: RosterCounts;
  readonly hasMore: boolean;
  readonly loading: boolean;
  readonly error: string | null;
  readonly loadMore: () => void;
}

interface WorkspaceRosterValue extends RosterPages {
  readonly pending: boolean;
  readonly refresh: () => void;
  readonly upsert: (entry: WorkspaceEntry) => void;
  /** Makes a workspace from its mission (its SOUL.md and title, not a chat turn) and lists it at once. */
  readonly create: (mission: string) => Promise<WorkspaceEntry>;
  readonly rename: (name: string, displayName: string) => void;
  readonly remove: (name: string) => void;
  readonly subscribe: (listener: FrameListener) => () => void;
  /** Moves on each socket open, since frames missed while it was down are not replayed. */
  readonly epoch: number;
  /** What waits on the owner in the account's memory: the newest of the socket's frames and this provider's reads; null
   *  before either answers. The one list chat and Settings show; Settings reads facts and notes itself. */
  readonly accountProposals: readonly AccountMemoryProposal[] | null;
  /** Decides a proposal, then reads what waits again, so a page with no socket loses the row too. */
  /** `facts`: an import's facts as the owner kept and edited them. */
  readonly decideAccountProposal: (id: string, decision: "accept" | "decline", facts?: KeptImportFact[]) => Promise<void>;
  /** How many of the account's pages, on every device, the owner is looking at, as the socket last said; 0 before it has. */
  readonly accountLooking: number;
  /** Tells the account whether the owner is looking at this page: now, and again on every socket the page opens. */
  readonly reportForeground: (looking: boolean) => void;
}

const WorkspaceRosterContext = createContext<WorkspaceRosterValue | null>(null);

/** Holds the roster's live socket back until the release it answers is called (`useRosterYield`). */
const RosterYieldContext = createContext<(() => () => void) | null>(null);

/**
 * Holds the roster's live socket back while a chat is `opening`. Chromium runs one WebSocket handshake per server address
 * at a time (the WebSocket spec's rule for a connection in the CONNECTING state), so the roster, opened first, held a
 * workspace's chat back by its whole handshake; and its first frames re-render the sidebar, which inside the chat's
 * first render lengthened it. A layout effect, so a chat mounted with the page holds it before the roster's first connect.
 */
export function useRosterYield(opening: boolean): void {
  const hold = useContext(RosterYieldContext);

  useLayoutEffect(() => (opening && hold !== null ? hold() : undefined), [opening, hold]);
}

function matchesFilter(entry: RosterEntry, filter: RosterFilter): boolean {
  const bucket = rosterBucket(entry.overview?.activity ?? null, entry.decisions);

  return (filter.bucket === undefined || bucket === filter.bucket) && rosterMatches(entry, filter.q ?? "");
}

/** A change that falls past the loaded pages is left to the page that brings it. */
function applyFrame(entries: readonly RosterEntry[], frame: RosterFrame, filter: RosterFilter, complete: boolean): RosterEntry[] {
  const rest = entries.filter((entry) => entry.name !== frame.name);
  const changed = frame.entry;

  if (changed === null || !matchesFilter(changed, filter)) return rest;
  const at = rest.findIndex((other) => rosterComesBefore(changed, other));

  if (at < 0) return complete ? [...rest, changed] : rest;

  return [...rest.slice(0, at), changed, ...rest.slice(at)];
}

/** A search's total moves only with what the loaded pages saw enter or leave. */
function totalAfter(before: Pick<PagesState, 'entries' | 'total'>, frame: RosterFrame, filter: RosterFilter, entries: readonly RosterEntry[]): number {
  if ((filter.q ?? "").trim() === "") return filter.bucket === undefined ? frame.counts.all : frame.counts[filter.bucket];
  const was = before.entries.some((entry) => entry.name === frame.name);
  const is = entries.some((entry) => entry.name === frame.name);

  return before.total + (is ? 1 : 0) - (was ? 1 : 0);
}

interface PagesState {
  readonly filter: RosterFilter | null;
  readonly entries: readonly RosterEntry[];
  readonly total: number;
  readonly counts: RosterCounts;
  readonly nextCursor: string | null;
}

const EMPTY_PAGES: PagesState = { filter: null, entries: [], total: 0, counts: NO_COUNTS, nextCursor: null };

const ALL: RosterFilter = {};

/** Where this client keeps the whole roster as it last read it (`utils/kept.ts`). */
const WHOLE_ROSTER = ["roster"] as const;

function keptPages(at: readonly string[] | null, filter: RosterFilter): PagesState {
  const page = at === null ? undefined : kept(at, RosterPageSchema);

  return page === undefined ? EMPTY_PAGES : { filter, ...page };
}

/** A frame that lands during a read is applied again over its answer, which may predate it. `keptAt`: where this client
 *  keeps the pages, shown until the first read answers. */
function useRosterPages(filter: RosterFilter | null, subscribe: WorkspaceRosterValue["subscribe"], epoch: number, keptAt: readonly string[] | null = null) {
  const active = filter !== null;
  const bucket = filter?.bucket;
  const q = filter?.q;
  const stable = useMemo<RosterFilter>(() => ({ bucket, q }), [bucket, q]);
  const [state, setState] = useState<PagesState>(() => keptPages(keptAt, stable));
  const [error, setError] = useState<string | null>(null);
  /** A retired read counts until its reply is consumed. */
  const [reading, setReading] = useState(0);
  /** Bumped by every read and every local edit, so an older reply never publishes over either. */
  const generation = useRef(0);
  const framesDuringRead = useRef<RosterFrame[]>([]);
  const loaded = useRef(state.entries.length);

  const publish = useCallback((current: number, answer: RosterPage, merge: (answer: RosterPage) => PagesState): void => {
    if (current !== generation.current) return;
    const merged = merge(answer);
    let { entries, total, counts } = merged;

    for (const frame of framesDuringRead.current) {
      const moved = applyFrame(entries, frame, stable, merged.nextCursor === null);
      total = totalAfter({ entries, total }, frame, stable, moved);
      entries = moved;
      counts = frame.counts;
    }

    loaded.current = entries.length;
    setState({ ...merged, entries, total, counts });
    setError(null);

    if (keptAt !== null) keep(keptAt, JSON.stringify({ entries, total, counts, nextCursor: merged.nextCursor }));
  }, [stable, keptAt]);

  const read = useCallback((cursor: string | null, limit: number, merge: (answer: RosterPage) => PagesState): void => {
    const current = ++generation.current;
    framesDuringRead.current = [];
    setReading((count) => count + 1);

    // Dropped in the publish's batch, so `pending` never falls before the answer shows.
    detach(Effect.matchCause(Effect.promise(() => listWorkspaces({ cursor, limit, bucket: stable.bucket, q: stable.q })), {
      onSuccess: (answer) => {
        publish(current, answer, merge);
        setReading((count) => count - 1);
      },
      onFailure: (failure) => {
        if (current === generation.current) setError(renderThrownChain({ cause: Cause.squash(failure) }));
        setReading((count) => count - 1);
      },
    }));
  }, [stable, publish]);

  // Everything loaded, in one read the object clamps, so a reconnect keeps the reader's place.
  const reload = useCallback((): void => {
    read(null, Math.max(ROSTER_PAGE, loaded.current), (answer) => ({
      filter: stable, entries: answer.entries, total: answer.total, counts: answer.counts, nextCursor: answer.nextCursor,
    }));
  }, [read, stable]);

  const loadMore = useCallback((): void => {
    if (state.nextCursor === null) return;
    const known = new Set(state.entries.map((entry) => entry.name));

    read(state.nextCursor, ROSTER_PAGE, (answer) => ({
      filter: stable, entries: [...state.entries, ...answer.entries.filter((entry) => !known.has(entry.name))],
      total: answer.total, counts: answer.counts, nextCursor: answer.nextCursor,
    }));
  }, [read, state, stable]);

  useEffect(() => {
    if (active && epoch > 0) reload();
  }, [active, epoch, reload]);

  useEffect(() => active ? subscribe((frame) => {
    framesDuringRead.current.push(frame);
    setState((current) => {
      const entries = applyFrame(current.entries, frame, stable, current.nextCursor === null);

      return { ...current, entries, total: totalAfter(current, frame, stable, entries), counts: frame.counts };
    });
  }) : undefined, [active, subscribe, stable]);

  /** A local edit retires any in-flight read; publishing it would undo the edit. */
  const edit = useCallback((change: (entries: readonly RosterEntry[]) => readonly RosterEntry[]): void => {
    generation.current += 1;
    setState((current) => ({ ...current, filter: stable, entries: change(current.filter === stable ? current.entries : []) }));
  }, [stable]);

  const pages = useMemo<RosterPages>(() => {
    const current = state.filter === stable;

    return {
      entries: current ? state.entries : [], total: current ? state.total : 0, counts: state.counts,
      hasMore: current && state.nextCursor !== null, loading: !current, error, loadMore,
    };
  }, [state, stable, error, loadMore]);

  return { pages, reload, edit, pending: reading > 0 };
}

interface RosterSocket extends EventTarget {
  send(data: string): void;
  close(): void;
}

/** Null: reads only. */
type RosterLive = (() => RosterSocket) | null;

function openRosterSocket(): RosterSocket {
  return new WebSocket(socketUrl(ROSTER_SOCKET_ROUTE));
}

/** A refused upgrade closes like any failure; only a read tells a refused session. */
function sessionRefused(): Effect.Effect<boolean> {
  return Effect.matchCause(Effect.promise(() => listWorkspaces({ limit: 1 })), {
    onSuccess: () => false,
    onFailure: (failed) => {
      const cause = Cause.squash(failed);

      return cause instanceof ApiError && cause.status === 401;
    },
  });
}

export function WorkspaceRosterProvider({ children, live = openRosterSocket }: { readonly children: ReactNode; readonly live?: RosterLive }) {
  const listeners = useRef(new Set<FrameListener>());
  const [epoch, setEpoch] = useState(0);
  const [accountProposals, setAccountProposals] = useState<readonly AccountMemoryProposal[] | null>(null);
  // Counts the socket's memory frames, so a read cannot overwrite a frame newer than it.
  const memoryFrames = useRef(0);
  const [accountLooking, setAccountLooking] = useState(0);
  // This page's last word on being looked at, and the socket open to say it on: a new socket starts the page unlooked-at.
  const foreground = useRef<boolean | null>(null);
  const said = useRef<RosterSocket | null>(null);

  const reportForeground = useCallback((looking: boolean): void => {
    foreground.current = looking;
    said.current?.send(JSON.stringify({ type: "foreground", looking } satisfies ForegroundReport));
  }, []);

  // Only the newest read publishes; an unmount retires the one in flight.
  const memoryReads = useRef(0);

  const readAccountProposals = useCallback((): Effect.Effect<void> => {
    const read = ++memoryReads.current;
    const since = memoryFrames.current;

    return Effect.matchCause(Effect.promise(getAccountMemory), {
      onSuccess: (memory) => { if (read === memoryReads.current && memoryFrames.current === since) setAccountProposals(memory.pending); },
      onFailure: (failed) => { diagnostics.event("account_memory.read_failed", { reason: renderThrownChain({ cause: Cause.squash(failed) }) }); },
    });
  }, []);

  // Read at mount, so a socket that never opens still shows what waits; every frame after is newer.
  useEffect(() => {
    detach(readAccountProposals());

    return () => { memoryReads.current += 1; };
  }, [readAccountProposals]);

  const decideAccountProposal = useCallback((id: string, decision: "accept" | "decline", facts?: KeptImportFact[]): Promise<void> => settle(
    Effect.andThen(Effect.promise(() => decideAccountMemory(id, decision, facts)), readAccountProposals()),
  ), [readAccountProposals]);

  const subscribe = useCallback((listener: FrameListener): () => void => {
    listeners.current.add(listener);

    return () => { listeners.current.delete(listener); };
  }, []);

  const { pages, reload: refresh, edit, pending } = useRosterPages(ALL, subscribe, epoch, WHOLE_ROSTER);

  // The chats connecting now (`useRosterYield`), and the connect that waits for them.
  const holds = useRef(0);
  const parked = useRef<(() => void) | null>(null);

  const hold = useCallback((): (() => void) => {
    holds.current += 1;
    let held = true;

    return () => {
      if (!held) return;
      held = false;
      holds.current -= 1;
      const waiting = parked.current;

      if (holds.current === 0 && waiting !== null) {
        parked.current = null;
        waiting();
      }
    };
  }, []);

  // A socket that cannot open still owes the page its first read.
  useEffect(() => {
    if (live === null) {
      setEpoch(1);

      return undefined;
    }

    let stopped = false;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let socket: RosterSocket | null = null;

    const reconnect = (): void => {
      timer = setTimeout(begin, Math.min(30_000, 1_000 * 2 ** attempts));
      attempts += 1;
    };

    const begin = (): void => {
      if (holds.current > 0) parked.current = connect;
      else connect();
    };

    const connect = (): void => {
      const opened = live();
      let open = false;
      socket = opened;

      opened.addEventListener("open", () => {
        open = true;
        attempts = 0;
        said.current = opened;

        if (foreground.current !== null) opened.send(JSON.stringify({ type: "foreground", looking: foreground.current } satisfies ForegroundReport));
        setEpoch((current) => current + 1);
      });

      opened.addEventListener("message", (event: Event) => {
        const data: unknown = event instanceof MessageEvent ? event.data : null;
        const text = typeof data === "string" ? data : "";
        const parsed: unknown = tolerate(() => JSON.parse(text), "malformed-input");
        const memory = v.safeParse(AccountMemoryFrameSchema, parsed);

        if (memory.success) {
          memoryFrames.current += 1;
          setAccountProposals(memory.output.pending);

          return;
        }

        const looking = v.safeParse(AccountForegroundFrameSchema, parsed);

        if (looking.success) {
          setAccountLooking(looking.output.looking);

          return;
        }

        const frame = v.safeParse(RosterFrameSchema, parsed);

        if (!frame.success) return;

        for (const listener of listeners.current) listener(frame.output);
      });

      opened.addEventListener("close", () => {
        if (said.current === opened) said.current = null;

        if (stopped || socket !== opened) return;

        if (open) {
          reconnect();

          return;
        }

        setEpoch((current) => Math.max(current, 1));
        detach(Effect.map(sessionRefused(), (refused) => { if (!refused && !stopped) reconnect(); }));
      });
    };

    begin();

    return () => {
      stopped = true;
      parked.current = null;
      clearTimeout(timer);
      socket?.close();
    };
  }, [live]);

  const upsert = useCallback((entry: WorkspaceEntry): void => {
    const added: RosterEntry = { ...entry, overview: null, decisions: 0 };

    edit((entries) => entries.some((each) => each.name === entry.name)
      ? entries.map((each) => each.name === entry.name ? { ...each, ...entry } : each)
      : [added, ...entries]);
  }, [edit]);

  const create = useCallback(async (mission: string): Promise<WorkspaceEntry> => {
    const created = await registerWorkspace(undefined, mission.trim());

    upsert(created);

    return created;
  }, [upsert]);

  const rename = useCallback((name: string, displayName: string): void => {
    edit((entries) => entries.map((entry) => entry.name === name ? { ...entry, displayName } : entry));
  }, [edit]);

  const remove = useCallback((name: string): void => {
    edit((entries) => entries.filter((entry) => entry.name !== name));
  }, [edit]);

  const value = useMemo<WorkspaceRosterValue>(() => ({
    ...pages, total: pages.counts.all, pending, refresh, upsert, create, rename, remove, subscribe, epoch, accountProposals,
    decideAccountProposal, accountLooking, reportForeground,
  }), [pages, pending, refresh, upsert, create, rename, remove, subscribe, epoch, accountProposals, decideAccountProposal, accountLooking, reportForeground]);

  return <WorkspaceRosterContext.Provider value={value}><RosterYieldContext.Provider value={hold}>{children}</RosterYieldContext.Provider></WorkspaceRosterContext.Provider>;
}

/** The roster, where a page has one: a frame drawn without its provider (the landing, a gallery frame) has none. */
export function useWorkspaceRosterIfAny(): WorkspaceRosterValue | null {
  return useContext(WorkspaceRosterContext);
}

export function useWorkspaceRoster(): WorkspaceRosterValue {
  return settleSync(Effect.gen(function* () {
    const roster = useContext(WorkspaceRosterContext);

    if (roster === null) return yield* Effect.die(new Error("useWorkspaceRoster requires WorkspaceRosterProvider"));

    return roster;
  }));
}

export function useFilteredRoster(filter: RosterFilter | null): RosterPages | null {
  const { subscribe, epoch } = useWorkspaceRoster();
  const { pages } = useRosterPages(filter, subscribe, epoch);

  return filter === null ? null : pages;
}

export function useRosterActivity() {
  const { counts } = useWorkspaceRoster();

  return { working: counts.working > 0, decisions: counts.decisions };
}
