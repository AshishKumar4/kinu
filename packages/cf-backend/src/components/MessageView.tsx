import { createContext, Fragment, memo, useContext, useState, useRef, useEffect, useId, type ReactNode } from "react";
import {
  ArrowClockwiseIcon,
  WrenchIcon, CaretRightIcon,
  GitBranchIcon, CheckCircleIcon,
  WarningCircleIcon,
  ClockCounterClockwiseIcon, LightningIcon,
  ArrowBendUpRightIcon,
  TerminalWindowIcon, FileTextIcon, UsersThreeIcon, BrainIcon,
  ListChecksIcon, GlobeIcon, ChartLineUpIcon, DotsThreeCircleIcon, DesktopTowerIcon, ArrowsLeftRightIcon,
  ThumbsUpIcon, ThumbsDownIcon, type Icon,
} from "@phosphor-icons/react";
import { Link } from "react-router-dom";
import { settingsPath } from "@/components/SettingsRail";
import { WorkersAiWaits } from "@/components/limits/limit-words";
import { PlanNotice } from "@/components/limits/PlanNotice";
import { limitRefusalOf } from "@/lib/limits-api";
import { AskRecord } from "@/components/QuestionCard";
import { isToolUIPart, getToolName } from "ai";
import type { UIMessage, FileUIPart, ReasoningUIPart } from "ai";
import {
  describeToolCall, executorLabel, rowText, summarizeToolCall,
} from "@kinu.run/core";
import type { DiffAnchor, InlineSteer, JsonObject, JsonValue, PlacedSteer, ProgramEffects, ToolCallEffect } from "@kinu.run/core";
import { ASK_OWNER_TOOL, changeNotesCard, clockTime, isBuiltinToolName, slatesChanged, type BuiltinToolName } from "@kinu.run/core";
import { FeedbackCard } from "@/components/surfaces/changes/FeedbackCard";
import * as v from "valibot";
import { useLabelledStep } from "@/hooks/use-labelled-step";
import { PreviewFrame } from "@/components/PreviewFrame";
import { SlateInlineContext, usePreviewFold } from "@/components/slates/context";
import { AnswerText, MarkdownContent, CodeBlock, SlateLink, type AnswerChat } from "@/components/surfaces/shared";
import { AttachmentChip } from "@/components/AttachmentChip";
import { uploadHref, uploadOfPart } from "@/lib/attachments-api";
import { useOpenWorkspace } from "@/hooks/use-open-workspace";
import { AnswerPicturesContext, PartPictures, useAnswerPictures } from "@/components/ChatImages";
import { extractPreviewUrl, previewSite } from "@kinu.run/core";
import {
  groupMessageParts, phaseCalls, phaseTitle, rollUpTurn, writtenTitles,
  partOutput, partInput, partEffect, partProgramEffects, callFailed, parseProvisionError,
  type AnyToolPart, type PartBlock,
} from "@kinu.run/core";
import { drawnText, toolCallRunning, type LiveTail } from "@kinu.run/core";
import { RECORDED_AT_METADATA_KEY, redactPayload, redactSecrets, segmentBySteers, splicesSeenOn, type SeenSplice, type SignalCard } from "@kinu.run/core";
import { classifyProgrammaticTurn, endedMidWork, isSteeredMessage, systemEventTurn, turnFailure, turnFailureFacts } from "@kinu.run/core";
import { EventRow, foldRepeats, ProgrammaticTurnCard, type CardState } from "@/components/ProgrammaticTurnCard";
import { useToggledSet } from "@/hooks/use-toggled-set";
import { StatePill, type StatePillTone } from "@/components/ui/Status";
import { Dot } from "@/components/ui/Dot";
import { ChatDisclosure, ToolRun, TurnRollup, usePhaseLinesOnSeen, useSeenRunning, WorkLabel } from "@/components/ChatDisclosure";
import type { UnavailableDevice } from "@/hooks/use-workspace-reads";
import { Bubble } from "@/components/ui/Bubble";
import { CallReceipt, ReceiptDetail } from "@/components/CallReceipt";
import { Button, buttonClass } from "@/components/ui/Button";
import { Pressable } from "@/components/ui/Pressable";
import { IconControl } from "@/components/ui/IconControl";
import { InlineAction } from "@/components/ui/InlineAction";
import { Surface } from "@/components/ui/Surface";

const RecordedAtSchema = v.looseObject({ [RECORDED_AT_METADATA_KEY]: v.number() });

/** When the message's row was recorded, in ms since the epoch; undefined for one the store has not drawn yet (a turn's
 *  live answer, a message only just sent). */
export function messageTime(message: UIMessage): number | undefined {
  const parsed = v.safeParse(RecordedAtSchema, message.metadata);

  return parsed.success ? parsed.output[RECORDED_AT_METADATA_KEY] : undefined;
}

/** What a turn nobody typed draws as, to fold the same one in a row; null for a turn a person wrote. */
export function eventTurnKey(message: UIMessage): string | null {
  const programmatic = classifyProgrammaticTurn({ metadata: message.metadata });
  const kind = programmatic?.kind ?? (message.role === "system" ? "system" : null);

  if (kind === null || kind === "workspace_created") return null;

  return JSON.stringify([kind, rowText(message)]);
}

/** A sent file, drawn from where it is kept: an upload of this workspace by its address on the plane. */
function FilePartView({ part }: { part: FileUIPart }) {
  const workspace = useOpenWorkspace();
  const upload = uploadOfPart(part);
  const shown = upload === null || workspace === null ? part : { ...part, url: uploadHref(workspace, upload) };

  return shown.mediaType.startsWith("image/")
    ? <Surface look="outlined" as="img" className="max-h-48 max-w-full" src={shown.url} alt={shown.filename ?? "image"} />
    : <a href={shown.url} target="_blank" rel="noreferrer" className="inline-flex"><AttachmentChip part={shown} /></a>;
}

function MessageTimestamp({ at }: { at: number | undefined }) {
  if (at === undefined) return null;

  return <span className="t-meta t-mono p-text-3 mt-1 block">{clockTime(new Date(at))}</span>;
}

// A settled call takes a line's gap, prose and grouped cards a section's. The block carries
// its own margin because a stack utility cannot be overridden per child.
const BLOCK_GAP = {
  row: "mt-2 first:mt-0",
  section: "mt-4 first:mt-0",
} as const;

// A sibling of the message list, not a child of its last message: a turn with no assistant
// row yet has nothing to hang it on.
export function ChatLiveTail({ tail }: { tail: LiveTail | null }) {
  if (tail?.kind !== "thinking") return null;

  return (
    <div data-live-indicator="thinking" className="animate-fade-in py-1" aria-live="polite">
      {/* A pause and a reasoning block share one "Thinking" label, so the indicator keeps its shape. */}
      <WorkLabel live>Thinking</WorkLabel>
    </div>
  );
}

/** While live, a few lines that follow the newest. Once done it is a thought had: "Thought", folded to its line as a
 *  settled phase is, a click away (the owner, 2026-10-23). */
function ReasoningBlock({ text, live = false }: { text: string; live?: boolean }) {
  return (
    <ChatDisclosure label={live ? "Thinking" : "Thought"} live={live} folded="hidden" follow={text} viewport="max-h-[4lh]" liveIndicator="reasoning"
      bodyClass="prose-thinking" data-reasoning={live ? "live" : "done"}>
      <MarkdownContent content={text} />
    </ChatDisclosure>
  );
}

/** Where a turn stopped on a failure: one quiet line in the provider's own words, the raw response a click away. The
 *  notice above the prompt box acts on the newest; dismissed, this line keeps its Retry. */
function FailedTurnRow({ message, live, onRetry }: { message: UIMessage; live: boolean; onRetry: (() => void) | undefined }) {
  const failure = live ? null : turnFailure({ metadata: message.metadata });
  const [open, setOpen] = useState(false);

  if (failure === null) return null;

  // Said as its own notice, with the way on.
  if (limitRefusalOf({ cause: failure })?.limit === "own_workers_ai") return <WorkersAiWaits />;
  const { provider, words, raw, needsPaidPlan } = turnFailureFacts(failure);

  if (needsPaidPlan) {
    return (
      <PlanNotice other={<Link to={settingsPath("models")} className={buttonClass({ variant: "ghost", size: "sm" })}>Use another model</Link>}>
        This turn didn&apos;t run: your Cloudflare plan can&apos;t run this model. Pick another one, or upgrade Cloudflare, then send your message again.
      </PlanNotice>
    );
  }

  const said = provider === null ? words : `${provider}: ${words}`;

  return (
    <div className="py-px" role="status" data-turn-failure>
      <div className="p-turn-mark">
        <WarningCircleIcon size={14} weight="fill" className="p-danger" aria-hidden />
        <span className="min-w-0 truncate" title={said}><span className="p-text-2">This turn stopped.</span> {said}</span>
        <InlineAction quiet className="shrink-0" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Hide" : "Details"}</InlineAction>
        {onRetry !== undefined && (
          <InlineAction quiet onClick={onRetry} className="inline-flex shrink-0 items-center gap-1">
            <ArrowClockwiseIcon size={14} aria-hidden />Retry
          </InlineAction>
        )}
      </div>
      {open && <pre className="p-pill-detail">{raw}</pre>}
    </div>
  );
}

/** A turn its owner stopped before its work was done: the failure line's quiet shape, with nothing to act on. */
function StoppedMidWorkRow() {
  return (
    <div className="p-turn-mark py-px" role="status">
      <Dot tone="danger" className="ml-1 mr-px self-center" />
      <span>Stopped before the work was finished</span>
    </div>
  );
}

function jsonString(input: JsonObject | undefined, key: string): string | null {
  const value = input?.[key];

  return typeof value === "string" ? value : null;
}

function displayToolValue(value: JsonValue): string {
  return typeof value === "string" ? value : JSON.stringify(value, null, 2) ?? "";
}

/** Each native tool's name in a call's head, and its mark: keyed by core's names, so a renamed tool fails the build. */
const TOOL_FACE = {
  shell: { label: "Run command", Icon: TerminalWindowIcon },
  eval: { label: "Tool program", Icon: LightningIcon },
  file: { label: "Files", Icon: FileTextIcon },
  agents: { label: "Agents", Icon: UsersThreeIcon },
  memory: { label: "Memory", Icon: BrainIcon },
  tasks: { label: "Tasks", Icon: ListChecksIcon },
  web: { label: "Web", Icon: GlobeIcon },
  report: { label: "Report", Icon: ChartLineUpIcon },
} satisfies Record<BuiltinToolName, { label: string; Icon: Icon }>;

function toolLabel(toolName: string): string {
  return isBuiltinToolName(toolName) ? TOOL_FACE[toolName].label : toolName;
}

function toolIcon(toolName: string): ReactNode {
  const { Icon } = isBuiltinToolName(toolName) ? TOOL_FACE[toolName] : { Icon: DotsThreeCircleIcon };

  return <Icon size={16} />;
}

/** Where a one-question subagent's chat opens, relative to the chat its `agents` call sits in; null draws no link. */
export const SubagentChatBase = createContext<{ readonly base: string; readonly parent: string | null } | null>(null);

const AnsweredSubagentObject = v.looseObject({ agent: v.string(), lifetime: v.literal("task") });

const AnsweredSubagentSchema = v.union([AnsweredSubagentObject, v.pipe(v.string(), v.parseJson(), AnsweredSubagentObject)]);

/** A task-lifetime subagent has no tab and makes no report card: the call that asked it is its durable door. */
function SubagentChatLink({ output }: { output?: JsonValue }) {
  const base = useContext(SubagentChatBase);
  const subagent = v.safeParse(AnsweredSubagentSchema, output);

  if (base === null || !subagent.success) return null;
  const name = subagent.output.agent;

  return (
    <Link to={`${base.base}${encodeURIComponent(name)}${base.parent === null ? "" : `?parent=${encodeURIComponent(base.parent)}`}`} aria-label={`Open ${name}'s conversation`}
      className="t-meta t-mono ml-12 inline-block p-link">{name}</Link>
  );
}

/** What a tool printed, as it printed it; a tool that printed nothing says so instead of drawing an empty box. */
function ToolOutput({ output }: { output: JsonValue }) {
  const printed = displayToolValue(redactPayload(output));

  return (
    <div>
      <div className="t-label mb-1">Output</div>
      {printed.trim() === ""
        ? <p className="t-meta p-text-3">Nothing printed.</p>
        : <pre className="t-code p-text-2 max-h-40 overflow-auto whitespace-pre-wrap break-words m-0">{printed}</pre>}
    </div>
  );
}

function ToolCallBlock({ toolName, input, output, effect, receipt, isRunning, isError, errorText, expanded, onToggleExpand }: {
  toolName: string; input?: JsonObject; output?: JsonValue; isRunning: boolean; isError: boolean;
  effect: ToolCallEffect;
  /** A program's record of what it changed, the host's (`CallReceipt`); null for any other call. */
  receipt: ProgramEffects | null;
  /** Protocol-level failure reason; never present together with `output`. */
  errorText?: string;
  /** Keyed by toolCallId on the message: a row that joins a fold mid-stream remounts. */
  expanded: boolean;
  onToggleExpand: () => void;
}) {
  const startTime = useRef<number | null>(null);
  const [elapsed, setElapsed] = useState<number | null>(null);
  const wasRunning = useRef(false);

  useEffect(() => {
    if (isRunning) {
      startTime.current = Date.now();
      wasRunning.current = true;
      setElapsed(null);
    } else if (wasRunning.current && startTime.current) {
      setElapsed(Date.now() - startTime.current);
      wasRunning.current = false;
    }
    // Mounted already settled: never observed running, so no duration.
  }, [isRunning]);

  const durationLabel = elapsed !== null && elapsed > 100 ? `${(elapsed / 1000).toFixed(1)}s` : null;

  const runtime = toolName === 'shell'
    ? executorLabel(jsonString(input, "runtime") ?? 'workspace')
    : null;

  const provisionErr = parseProvisionError(output);
  const summary = summarizeToolCall(toolName, input);
  const description = describeToolCall(toolName, input);

  const failed = isError || provisionErr !== null;

  // Free-text previews bypass the structured `redactPayload` walk, so they pass through
  // `redactSecrets` here.
  let codePreview: string | null = null;

  if (toolName === "eval") codePreview = jsonString(input, "code");
  else if (toolName === "shell") codePreview = jsonString(input, "command");

  let stateName = "done";
  let stateTone: StatePillTone = "done";
  let stateBadge: ReactNode = <><CheckCircleIcon size={11} weight="fill" />{durationLabel ?? "Done"}</>;

  if (isRunning) {
    stateName = "running";
    stateTone = "live";
    stateBadge = <><Dot tone="live" />Running</>;
  } else if (failed) {
    stateName = "failed";
    stateTone = "quiet";
    stateBadge = <><WarningCircleIcon size={11} weight="fill" />Failed</>;
  }

  return (
    <div>
      <Pressable className="group/tool grid grid-cols-[var(--layout-tool-row)] items-center gap-2 px-3 py-2" onClick={onToggleExpand} aria-expanded={expanded} data-tool-state={stateName} data-tool-effect={effect}>
        <span className="flex size-5 items-center justify-center p-text-3">
          {toolIcon(toolName)}
        </span>
        <span className="flex min-w-0 items-baseline gap-2">
          <strong className="t-item min-w-0 truncate p-text-2">{description || toolLabel(toolName)}</strong>
          <span className="t-meta t-mono min-w-0 flex-1 truncate p-text-3" title={[summary, description].filter(Boolean).join(" · ")}>{summary || "Tool call"}</span>
          {runtime && <span className="t-meta t-mono shrink-0 p-text-3">{runtime}</span>}
        </span>
        <StatePill tone={stateTone}>{stateBadge}</StatePill>
        <CaretRightIcon size={11} aria-hidden className={`shrink-0 p-text-3 transition-transform duration-150 ${expanded ? "rotate-90" : ""}`} />
        <CallReceipt effects={receipt} />
      </Pressable>
      {toolName === "agents" && <SubagentChatLink output={output} />}
      {expanded && provisionErr && (
        <Surface look="outlined" className="t-meta p-tint-warning mt-2 ml-5 px-3 py-2 p-text-2 flex items-start gap-2">
          <WrenchIcon size={12} className="p-warning mt-px shrink-0" />
          <div className="space-y-1">
            <div>
              The agent asked for <strong>{executorLabel(provisionErr.runtime)}</strong>, which isn't
              provisioned yet.
            </div>
            <div className="p-text-3">{provisionErr.message}</div>
            <div className="p-text-3">
              Open the <strong>Environment</strong> tab to provision it.
            </div>
          </div>
        </Surface>
      )}
      {expanded && (
        <Surface look="well" className="p-rule-dashed px-4 py-3 space-y-2 animate-scale-in">
          {errorText && (
            <div>
              <div className="t-label mb-1 p-danger">Error</div>
              <pre className="t-code p-danger max-h-40 overflow-auto whitespace-pre-wrap m-0">{redactSecrets(errorText)}</pre>
            </div>
          )}
          {/* eval and shell args render as source, not JSON: JSON escapes every quote and newline. */}
          {codePreview !== null && (
            <CodeBlock className={toolName === "eval" ? "language-js" : "language-bash"}>{redactSecrets(codePreview)}</CodeBlock>
          )}
          {codePreview === null && input != null && (
            <div>
              <div className="t-label mb-1">Input</div>
              <div className="max-h-40 overflow-auto"><CodeBlock wrap className="language-json">{JSON.stringify(redactPayload(input), null, 2)}</CodeBlock></div>
            </div>
          )}
          <ReceiptDetail effects={receipt} />
          {output != null && <ToolOutput output={output} />}
        </Surface>
      )}
    </div>
  );
}

function ToolCallPart({ part, expanded, onToggleExpand }: { part: AnyToolPart; expanded: boolean; onToggleExpand: () => void }) {
  const output = partOutput(part);
  const input = partInput(part);
  const running = toolCallRunning(part);

  useSeenRunning(part.toolCallId, running);

  // A call the SDK refused asked nothing: it reads as any refused call does.
  if (getToolName(part) === ASK_OWNER_TOOL && part.state !== "output-error") return <AskRecord callId={part.toolCallId} input={input} />;

  const previewUrl = extractPreviewUrl(output);

  return (
    <div>
      <ToolCallBlock
        toolName={getToolName(part)}
        input={input}
        output={output}
        effect={partEffect(part)}
        receipt={partProgramEffects(part)}
        isRunning={running}
        isError={callFailed(part)}
        errorText={part.state === "output-error" ? part.errorText : undefined}
        expanded={expanded}
        onToggleExpand={onToggleExpand}
      />
      {previewUrl && <SitePreview url={previewUrl} />}
      <PartPictures part={part} size="thumb" />
    </div>
  );
}

/**
 * A tool's preview of a site: the newest of each site's previews stays live, and an older one folds to its address. A
 * long turn's 35 calls named one site, and each drew it live (quiet-cairn-da44d09f, 2026-10-30). A folded preview
 * drops its frame, so the site runs once; its call joins its phase (`groupMessageParts`).
 */
function SitePreview({ url }: { url: string }) {
  const { register, reason, folded, toggle } = usePreviewFold(previewSite(url));
  const inInspector = useContext(SlateInlineContext)?.openSite?.(url);
  const body = useId();

  return (
    <div ref={register} data-site-preview={url} className="mt-2">
      {reason !== null && (
        <Pressable look="compact" onClick={toggle} aria-expanded={!folded} aria-controls={body} title={folded ? `Show ${url}` : `Fold ${url}`}
          className="flex w-full min-w-0 items-center gap-2 px-1 py-px">
          <CaretRightIcon size={10} weight="bold" className={`shrink-0 p-text-3 p-fold-turn ${folded ? "" : "rotate-90"}`} />
          <code className="t-meta t-mono p-text-3 truncate">{url}</code>
          {folded && <span className="t-meta ml-auto shrink-0 pl-2 p-text-3">{reason}</span>}
        </Pressable>
      )}
      <div id={body}>
        {!folded && (
          <Surface look="outlined" className="h-64 overflow-hidden">
            <PreviewFrame url={url} inInspector={inInspector} />
          </Surface>
        )}
      </div>
    </div>
  );
}

/** Shown when it happens, as the chat's other events are; the agent reads it at its next step. */
export function DeviceOfflineRow({ devices }: { devices: ReadonlyArray<UnavailableDevice> | null }) {
  if (devices === null) return null;
  const [only] = devices;

  let offline = "No machine connected";

  if (only !== undefined && devices.length === 1) {
    offline = `${only.label} is offline`;
  } else if (devices.length > 1) {
    offline = "Your machines are offline";
  }

  return (
    <EventRow
      icon={DesktopTowerIcon}
      tone="p-warning"
      label="Machine"
      body={offline}
      action={devices.length === 0 ? <Link to={settingsPath("devices")} className="t-body mt-1 mr-2 shrink-0 p-link">Connect</Link> : undefined}
      hooks={{ "data-device-offline": String(devices.length) }}
    />
  );
}

export function ModelFallbackRows({ notices }: { notices: readonly string[] }) {
  return foldRepeats(notices, (notice) => notice).map(({ item: notice, count }, index) => (
    <div key={`${String(index)}:${notice}`} role="status">
      <EventRow icon={ArrowsLeftRightIcon} tone="p-warning" label="Model" body={notice} count={count} hooks={{ "data-model-fallback": "" }} />
    </div>
  ));
}

/** `wrap-anywhere`: a long unbroken token must break inside the bubble, not widen the column. */
const USER_BUBBLE_TEXT = "prose-chat whitespace-pre-wrap wrap-anywhere";

export function SteerBubble({ steer, onFork }: {
  steer: InlineSteer;
  onFork?: (messageId: string) => void;
}) {
  return (
    <div className="group flex flex-col items-end animate-fade-in" data-steer={steer.state}>
      <Bubble className={USER_BUBBLE_TEXT}>
        {steer.text}
        {onFork && steer.state === "landed" && (
          <Button variant="ghost" size="sm" icon={<GitBranchIcon size={14} />} className="absolute -left-8 top-2 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity" onClick={() => onFork(steer.id)} title="Fork the workspace from here" aria-label="Fork the workspace from here" />
        )}
      </Bubble>
      <SteeredMark state={steer.state === "queued" ? "queued" : "landed"} />
    </div>
  );
}

function SteeredMark({ state }: { state: "queued" | "landed" }) {
  return (
    <span className="t-meta mt-1 inline-flex items-center gap-1 p-text-3">
      <ArrowBendUpRightIcon size={10} weight="bold" />
      {state === "queued" ? "queued for the next step" : "steered mid-turn"}
    </span>
  );
}

/** An event the agent read mid-answer, with where it read it and how far it has got. */
interface AnswerSplice {
  readonly id: string;
  readonly atStep: number;
  readonly text: string;
  readonly metadata: JsonObject;
  readonly state: CardState;
}

/** What the answer keeps or landed while it ran, seen, then the live cards it does not hold yet: each once. */
function answerSplices(message: UIMessage, live: readonly SignalCard[] = [], landed: readonly SeenSplice[] = []): readonly AnswerSplice[] {
  const held = [...splicesSeenOn({ metadata: message.metadata }), ...landed];
  const kept = held.filter((splice, at) => held.findIndex((other) => other.id === splice.id) === at).map((splice) => ({ ...splice, state: "seen" as const }));
  const keptIds = new Set(kept.map((splice) => splice.id));

  return [...kept, ...live.flatMap((card) => (card.atStep === undefined || keptIds.has(card.id) ? [] : [{
    id: card.id, atStep: card.atStep, text: card.text, metadata: { ...card.metadata }, state: card.state,
  }]))];
}

/** Drawn between the parts it arrived between: the step before it, and the step that read it. */
function SplicedEvent({ splice }: { splice: AnswerSplice }) {
  const turn = classifyProgrammaticTurn({ metadata: splice.metadata });

  return turn === null ? null : (
    <div data-spliced-signal={splice.id}>
      <ProgrammaticTurnCard turn={turn} text={splice.text} state={splice.state} />
    </div>
  );
}

// Memoized: @ai-sdk's replaceMessage clones only the streaming message, so history keeps
// referential identity and skips re-rendering.
export const MessageView = memo(function MessageView({
  message, liveTail: tail = null, onFork, onFeedback, feedback, onRevert, takesChip,
  signalState, steers, splices, landed, onOpenChangeNote, answerSlates, onRetry, repeats,
}: {
  message: UIMessage;
  /** A turn nobody typed that came this many times in a row ({@link eventTurnKey}), drawn once. */
  repeats?: number;
  /** Resolved once by the thread owner (`threadLiveTail`), passed to the last row only; null means history. */
  liveTail?: LiveTail | null;
  signalState?: CardState;
  onFork?: (messageId: string) => void;
  onRevert?: (messageId: string) => void;
  /** Pass null to clear. Rejects on RPC failure. */
  onFeedback?: (messageId: string, feedback: 'positive' | 'negative' | null) => Promise<void>;
  feedback?: 'positive' | 'negative' | null;
  /** A slot rather than an import: TakesChip renders a node transcript, which renders MessageView. */
  takesChip?: ReactNode;
  steers?: readonly PlacedSteer[];
  /** Events spliced into this answer as it ran, live; once it is kept, the answer carries its own (`splicesSeenOn`). */
  splices?: readonly SignalCard[];
  /** Deliveries landed as rows while it ran (ADR C3), read from their rows: drawn once, with what it keeps. */
  landed?: readonly SeenSplice[];
  onOpenChangeNote?: (source: string, anchor: DiffAnchor | undefined) => void;
  /** The chat an answer's `<slate-ui>` blocks resolve in; absent, a transcript shows their source. */
  answerSlates?: AnswerChat | undefined;
  /** Re-runs this answer's turn: the newest answer's, when it failed. */
  onRetry?: (() => void) | undefined;
}) {
  const isUser = message.role === "user";
  const isLive = tail !== null;
  const { pictures: answerPictures, lightbox } = useAnswerPictures(message, tail);
  // The mid-stream last assistant message is not persisted yet, so it cannot be forked.
  const canFork = !isLive && onFork !== undefined && message.id !== "";
  const { set: callToggles, toggle: toggleCall } = useToggledSet();

  const callExpanded = (part: AnyToolPart) => callToggles.has(part.toolCallId);

  // Backend-enqueued turns are stored as `user` rows, their author stamped in their metadata.
  const programmatic = classifyProgrammaticTurn({ metadata: message.metadata });

  // A kept row with no live card is a turn that ran: its agent has seen it.
  if (programmatic) {
    return (
      <ProgrammaticTurnCard
        turn={programmatic} text={rowText(message)} state={signalState ?? "seen"} count={repeats} />
    );
  }

  if (message.role === "system") {
    return <ProgrammaticTurnCard turn={systemEventTurn("system", { metadata: null })}
      text={rowText(message)} state={signalState ?? "seen"} count={repeats} />;
  }

  const sentNotes = isUser ? changeNotesCard({ metadata: message.metadata }) : null;

  if (sentNotes !== null) {
    return (
      <FeedbackCard card={sentNotes} sentAt={messageTime(message) ?? Date.now()} now={Date.now()}
        {...(onOpenChangeNote !== undefined && { onOpen: (anchor: DiffAnchor | undefined) => onOpenChangeNote(sentNotes.source, anchor) })} />
    );
  }

  if (isUser) {
    const fileParts = message.parts.filter((p): p is FileUIPart => p.type === "file");

    return (
      <div className="flex flex-col items-end animate-fade-in group">
        <Bubble className={USER_BUBBLE_TEXT}>
          {fileParts.length > 0 && (
            <div className="flex flex-wrap gap-2 mb-2">
              {fileParts.map((p, i) => <FilePartView key={i} part={p} />)}
            </div>
          )}
          {rowText(message)}
          {canFork && (
            <Button variant="ghost" size="sm" icon={<GitBranchIcon size={14} />} className="absolute -left-8 top-2 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity" onClick={() => onFork(message.id)} title="Fork the workspace from here" aria-label="Fork the workspace from here" />
          )}
          {!isLive && onRevert && message.id && (
            <Button variant="ghost" size="sm" icon={<ClockCounterClockwiseIcon size={14} />} className="absolute -left-8 top-8 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity" onClick={() => onRevert(message.id)} data-revert-turn={message.id} title="Revert to before this turn" aria-label="Revert to before this turn" />
          )}
        </Bubble>
        {isSteeredMessage({ metadata: message.metadata }) && <SteeredMark state="landed" />}
        <MessageTimestamp at={messageTime(message)} />
      </div>
    );
  }

  const segments = segmentBySteers(message.parts, steers ?? [], answerSplices(message, splices, landed));
  // The fork button goes on the first segment that draws anything: a steer at step 0 leaves the first empty.
  const forkSegment = segments.findIndex((segment) => segment.parts.length > 0);

  const renderContentPart = (part: UIMessage["parts"][number], key: string | number) => {

    const isTailPart = (tail?.kind === "text" || tail?.kind === "reasoning") && tail.part === part;

    if (part.type === "file") {
      return <div key={key} className="my-2"><FilePartView part={part} /></div>;
    }

    if (part.type === "text") {
      const t = drawnText(part);

      if (t === null) return null;

      // `p-streaming` draws the caret inside the last markdown block; a sibling element would land on its own line.
      return (
        <Fragment key={key}>
          <div data-said {...(isTailPart ? { "data-live-indicator": "text" } : {})}
            data-streaming={isTailPart ? "" : undefined} className={`prose-chat p-text${isTailPart ? " p-streaming" : ""}`}>
            <AnswerText text={t} place={{ messageId: message.id, stored: tail === null, chat: answerSlates }} />
          </div>
          <PartPictures part={part} size="full" />
        </Fragment>
      );
    }

    return null;
  };

  // Thoughts in a row are one block, live while its newest part is the turn's tail.
  const renderThought = (parts: readonly ReasoningUIPart[]) => (
    <ReasoningBlock text={parts.flatMap((part) => drawnText(part) ?? []).join("\n\n")}
      live={tail?.kind === "reasoning" && parts.some((part) => part === tail.part)} />
  );

  const renderToolRow = (part: AnyToolPart) => (
    <ToolCallPart part={part}
      expanded={callExpanded(part)} onToggleExpand={() => toggleCall(part.toolCallId)} />
  );

  // A model's lines for this turn's phases, by each phase's first call, and for the whole turn.
  const written = writtenTitles({ metadata: message.metadata });
  // A settled answer's line without a model's line asks, once it is on screen, that its phases be named.
  const asksOnSeen = usePhaseLinesOnSeen(message.id, isLive);

  const renderBlock = (block: PartBlock, i: number, live: boolean) => {
    if (block.kind === "run") {
      const [first] = phaseCalls(block.steps);

      const line = first === undefined ? undefined : written.phases.get(first.toolCallId);

      return (
        <div key={first?.toolCallId ?? i} className={BLOCK_GAP.section}>
          <ToolRun steps={block.steps} live={live} written={line} onSeen={line === undefined && !live ? asksOnSeen : undefined}>
            {block.steps.map((step, j) => (step.kind === "tool"
              ? <div key={step.part.toolCallId} className={BLOCK_GAP.row}>{renderToolRow(step.part)}</div>
              : <div key={`thought-${String(j)}`} className={BLOCK_GAP.row}>{renderThought(step.parts)}</div>))}
          </ToolRun>
        </div>
      );
    }

    if (block.kind === "reasoning") return <div key={i} className={BLOCK_GAP.section}>{renderThought(block.parts)}</div>;

    const part = block.part;

    if (isToolUIPart(part)) {
      return <div key={part.toolCallId} className={BLOCK_GAP.row}>{renderToolRow(part)}</div>;
    }

    const content = renderContentPart(part, i);

    return content === null ? null : <div key={i} className={BLOCK_GAP.section}>{content}</div>;
  };

  return (
    <AnswerPicturesContext.Provider value={answerPictures}>
    <div className="group/msg space-y-1 animate-fade-in">
      {lightbox}
      {segments.map((segment, s) => (
        <Fragment key={s}>
          {segment.steer && <SteerBubble steer={segment.steer} onFork={onFork} />}
          {segment.signal && <SplicedEvent splice={segment.signal} />}
          {segment.parts.length > 0 && (
            <div className="group relative flex w-full flex-col">
              {s === forkSegment && canFork && (
                <Button variant="ghost" size="sm" icon={<GitBranchIcon size={14} />} className="absolute -right-8 top-2 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity" onClick={() => onFork(message.id)} title="Fork the workspace from here" aria-label="Fork the workspace from here" />
              )}
              {rollUpTurn(groupMessageParts(segment.parts), isLive && s === segments.length - 1).map((block, i, blocks) => {
                if (block.kind !== "turn") {
                  // Live while the turn runs and nothing but thinking follows it: words after it are the answer starting.
                  const live = isLive && s === segments.length - 1 && blocks.slice(i + 1).every((after) => after.kind === "reasoning");

                  return renderBlock(block, i, live);
                }

                const calls = block.blocks.flatMap((rolled) => {
                  if (rolled.kind === "run") return phaseCalls(rolled.steps);

                  return rolled.kind === "part" && isToolUIPart(rolled.part) ? [rolled.part] : [];
                });

                const done = !isLive || s < segments.length - 1;

                // Until the turn's own line lands, the model's line for the newest phase rolled up says where it got to.
                const newestWritten = block.blocks.reduce<string | null>((found, rolled) => {
                  const [first] = rolled.kind === "run" ? phaseCalls(rolled.steps) : [];

                  return (first === undefined ? undefined : written.phases.get(first.toolCallId)) ?? found;
                }, null);

                return (
                  <div key={`turn-${String(i)}`} className={BLOCK_GAP.section}>
                    <TurnRollup line={phaseTitle(calls)} phases={block.blocks.filter((rolled) => rolled.kind === "run").length}
                      written={(done ? written.turn : null) ?? newestWritten} onSeen={done && written.turn === null ? asksOnSeen : undefined}>
                      {block.blocks.map((rolled, j) => renderBlock(rolled, j, false))}
                    </TurnRollup>
                  </div>
                );
              })}
            </div>
          )}
        </Fragment>
      ))}
      {!isLive && endedMidWork({ metadata: message.metadata }) && <StoppedMidWorkRow />}
      <FailedTurnRow message={message} live={isLive} onRetry={onRetry} />
      {!isLive && <ChangedSlates message={message} />}
      {!isLive && (
        <div className="flex items-center gap-2">
          <MessageTimestamp at={messageTime(message)} />
          {takesChip}
          {message.id && onFeedback && (
            <MessageFeedback
              messageId={message.id}
              current={feedback ?? null}
              onFeedback={onFeedback}
            />
          )}
        </div>
      )}
    </div>
    </AnswerPicturesContext.Provider>
  );
});

function ChangedSlates({ message }: { message: UIMessage }) {
  return slatesChanged({ metadata: message.metadata }).map((id) => <SlateLink key={id} id={id} />);
}

function MessageFeedback({
  messageId, current, onFeedback,
}: {
  messageId: string;
  /** Server-confirmed state — the toggle only flips when the RPC succeeds. */
  current: 'positive' | 'negative' | null;
  onFeedback: (messageId: string, feedback: 'positive' | 'negative' | null) => Promise<void>;
}) {
  const { busy: running, error, run } = useLabelledStep();
  const busy = running !== null;

  const toggle = (next: 'positive' | 'negative'): void => run(next, async () => onFeedback(messageId, current === next ? null : next));

  return (
    <div className={`flex items-center gap-1 transition-opacity ${current === null ? 'opacity-0 group-hover/msg:opacity-100 focus-within:opacity-100' : ''}`} data-message-feedback>
      <IconControl place="inline" onClick={() => toggle('positive')} disabled={busy} aria-pressed={current === 'positive'}
        title="Mark this response helpful. Feeds evolution scoring." aria-label="Mark this response helpful">
        <ThumbsUpIcon size={14} weight={current === 'positive' ? 'fill' : 'regular'} />
      </IconControl>
      <IconControl place="inline" onClick={() => toggle('negative')} disabled={busy} aria-pressed={current === 'negative'}
        title="Mark this response poor. Feeds evolution scoring." aria-label="Mark this response poor">
        <ThumbsDownIcon size={14} weight={current === 'negative' ? 'fill' : 'regular'} />
      </IconControl>
      {error !== null && <span className="t-status p-danger" title={error}>Could not save. Try again.</span>}
    </div>
  );
}
