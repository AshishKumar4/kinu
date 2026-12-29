/**
 * A conversation as the list draws it: one row for each thing a person can read or open, oldest first. A long answer is
 * many rows, so the list lays out only what is on screen, and a streamed word changes only the row it lands in.
 */
import {
  classifyProgrammaticTurn, countOf, drawnText, endedMidWork, eventSourceLabel, eventVariantLabel, getToolName, groupMessageParts, isSteeredMessage, isToolUIPart, keptAdvisorNote, MAIN_AGENT,
  parseDrainedEvents, phaseCalls, phaseTitle, messageTime, rollUpTurn, rowText, segmentBySteers, slatesChanged, slateUiSegments, splicesSeenOn, systemEventTurn, toolRunSummary, turnFailure,
  writtenTitles, ASK_OWNER_TOOL,
  messageSignalId, type AnyToolPart, type ClassifiedProgrammaticTurn, type FileUIPart, type InlineSteer, type PartBlock, type RunStep, type SignalCard, type SubagentActivityEvent, type Transcript, type UIMessage,
} from 'kinu';
import type { IconName } from '~/look/Icon';

export type Tone = 'accentFg' | 'success' | 'warning' | 'danger' | 'info' | 'text3';

export interface EventLine {
  readonly icon: IconName;
  readonly tone: Tone;
  readonly label: string;
  readonly source?: string;
  readonly body?: string;
  readonly waiting?: boolean;
  /** The agent whose chat it opens. */
  readonly agent?: string;
}

export type Row = { readonly key: string } & (
  | { readonly kind: 'user'; readonly message: UIMessage; readonly text: string; readonly files: readonly FileUIPart[]; readonly steered: boolean; readonly at: number | undefined }
  | { readonly kind: 'steer'; readonly steer: InlineSteer }
  | { readonly kind: 'event'; readonly event: EventLine; readonly count: number }
  | { readonly kind: 'said'; readonly text: string; readonly live: boolean }
  | { readonly kind: 'drawn'; readonly name: string; readonly html: string; readonly done: boolean; readonly message: string }
  | { readonly kind: 'file'; readonly file: FileUIPart }
  | { readonly kind: 'thought'; readonly text: string; readonly live: boolean }
  | { readonly kind: 'phase'; readonly steps: readonly RunStep[]; readonly title: string; readonly now: string; readonly calls: number; readonly failed: number; readonly live: boolean }
  | { readonly kind: 'earlier'; readonly blocks: readonly PartBlock[]; readonly title: string; readonly phases: number }
  | { readonly kind: 'call'; readonly part: AnyToolPart }
  | { readonly kind: 'asked'; readonly part: AnyToolPart }
  | { readonly kind: 'foot'; readonly message: UIMessage; readonly at: number | undefined; readonly slates: readonly string[]; readonly stopped: boolean; readonly failure: string | null; readonly newest: boolean }
  | { readonly kind: 'thinking' }
);

const DONE = { completed: { icon: 'done', tone: 'success', verb: 'completed' }, cancelled: { icon: 'stop', tone: 'text3', verb: 'was cancelled' } } as const;

const FAILED = { icon: 'failed', tone: 'danger', verb: 'failed' } as const;

function isEnd(status: string): status is keyof typeof DONE {
  return Object.hasOwn(DONE, status);
}

const ADVISOR_TONE = { nit: 'text3', concern: 'warning', blocker: 'danger' } as const satisfies Record<string, Tone>;

/** A turn nobody typed, in the words the web gives it. The workspace's own opening draws nothing. */
export function eventLines(turn: ClassifiedProgrammaticTurn, text: string, waiting: boolean): readonly EventLine[] {
  switch (turn.kind) {
    case 'workspace_created': return [];

    case 'background_job': {
      const end = isEnd(turn.status) ? DONE[turn.status] : FAILED;

      return [{ icon: end.icon, tone: end.tone, label: 'Background job', body: `${turn.jobKind === 'task' ? 'task' : `${turn.jobKind} task`} ${end.verb}`, waiting }];
    }

    case 'deferred_approval': {
      const said = { approved: 'approved', always: 'always allowed', denied: 'denied' }[turn.decision];

      return [{ icon: turn.decision === 'denied' ? 'stop' : 'done', tone: turn.decision === 'denied' ? 'text3' : 'success', label: `You ${said}`, body: countOf(turn.count, 'queued command'), waiting }];
    }

    case 'advisor': return [{ icon: 'warning', tone: ADVISOR_TONE[turn.severity], label: 'Advisor', body: turn.note ?? keptAdvisorNote(text, turn.severity) ?? undefined, waiting }];
    case 'delegated_task': return [{ icon: 'agents', tone: 'accentFg', label: 'Task', source: `from ${turn.from === MAIN_AGENT ? 'Main' : turn.from}`, body: text, waiting }];
    case 'system_event': return [{ icon: 'settings', tone: 'accentFg', label: turn.summary.label, source: turn.summary.about, body: [turn.summary.line, turn.summary.detail].filter(Boolean).join('\n\n'), waiting }];
    case 'owner_answer': return [{ icon: 'done', tone: 'success', label: 'You answered', body: text, waiting }];

    case 'event_drain': {
      const events = parseDrainedEvents(text);

      return events.length === 0 ? [{ icon: 'bell', tone: 'accentFg', label: 'Events', waiting }] : events.map((event) => ({
        icon: event.variant === 'email' ? 'mail' : 'bell', tone: waiting ? 'warning' : 'success', label: eventVariantLabel(event.variant), source: eventSourceLabel(event.source), body: event.brief, waiting,
      }));
    }
  }
}

function subagentLine(event: SubagentActivityEvent): EventLine {
  const detail = event.task === undefined || event.task === '' ? event.content : event.task;

  if (event.kind === 'task') return { icon: 'agents', tone: 'accentFg', label: event.subagent, source: 'assigned', body: detail, agent: event.subagent };
  const told = { label: event.subagent, body: detail, agent: event.subagent };

  if (event.status === 'failed' || event.status === 'error') return { ...told, icon: 'failed', tone: 'danger', source: 'hit an error' };

  if (event.status === 'completed') return { ...told, icon: 'done', tone: 'success', source: 'reported done' };

  return { ...told, icon: 'clock', tone: 'text3', source: 'reported progress' };
}

function callsOf(block: PartBlock): readonly AnyToolPart[] {
  if (block.kind === 'run') return phaseCalls(block.steps);

  return block.kind === 'part' && isToolUIPart(block.part) ? [block.part] : [];
}

/** The same event in a row is one line that counts them. */
function pushEvents(rows: Row[], key: string, lines: readonly EventLine[]): void {
  for (const [at, event] of lines.entries()) {
    const last = rows.at(-1);

    if (last?.kind === 'event' && JSON.stringify(last.event) === JSON.stringify(event)) rows[rows.length - 1] = { ...last, count: last.count + 1 };
    else rows.push({ key: `${key}:e${String(at)}`, kind: 'event', event, count: 1 });
  }
}

interface Live { readonly row: string | null; readonly tail: { readonly kind: string; readonly part?: unknown } | null }

function blockRow(key: string, block: PartBlock, { live, tail, titles, message }: { live: boolean; tail: Live['tail']; titles: ReturnType<typeof writtenTitles>; message: UIMessage }): Row[] {
  if (block.kind === 'reasoning') {
    const text = block.parts.flatMap((part) => drawnText(part) ?? []).join('\n\n');

    return text === '' ? [] : [{ key, kind: 'thought', text, live: tail?.kind === 'reasoning' && block.parts.some((part) => part === tail.part) }];
  }

  if (block.kind === 'run') {
    const summary = toolRunSummary(block.steps);
    const [first] = phaseCalls(block.steps);

    return [{
      key, kind: 'phase', steps: block.steps, live, calls: summary.calls, failed: summary.failed, now: live ? summary.now : '',
      title: (first === undefined ? undefined : titles.phases.get(first.toolCallId)) ?? summary.title,
    }];
  }

  const { part } = block;

  if (isToolUIPart(part)) return [{ key, kind: getToolName(part) === ASK_OWNER_TOOL && part.state !== 'output-error' ? 'asked' : 'call', part }];

  if (part.type === 'file') return [{ key, kind: 'file', file: part }];

  if (part.type !== 'text') return [];
  const text = drawnText(part);

  if (text === null) return [];
  const streaming = tail?.kind === 'text' && tail.part === part;

  return slateUiSegments(text).flatMap((segment, at, all): Row[] => {
    if (segment.kind !== 'text') return [{ key: `${key}:${String(at)}`, kind: 'drawn', name: segment.name, html: segment.html, done: segment.kind === 'slate', message: message.id }];

    return segment.text.trim() === '' ? [] : [{ key: `${key}:${String(at)}`, kind: 'said', text: segment.text, live: streaming && at === all.length - 1 }];
  });
}

type Entry = Transcript['entries'][number];

/** The rows of one answer, as its parts, the steers it read and the signals it saw come in it. */
function answerRows(rows: Row[], { message, steers, landed = [] }: Pick<Entry, 'message' | 'steers' | 'landed'>, live: Live, newestId: string | undefined): void {
  const at = messageTime(message);
  const isLive = live.row === message.id;
  const tail = isLive ? live.tail : null;
  const titles = writtenTitles({ metadata: message.metadata });

  const splices = [...splicesSeenOn({ metadata: message.metadata }), ...landed].filter((splice, index, all) => all.findIndex(({ id }) => id === splice.id) === index);
  const segments = segmentBySteers(message.parts, steers, splices);

  for (const [s, segment] of segments.entries()) {
    const last = isLive && s === segments.length - 1;

    if (segment.steer !== null) rows.push({ key: `${message.id}:s${segment.steer.id}`, kind: 'steer', steer: segment.steer });

    if (segment.signal !== null) {
      const event = classifyProgrammaticTurn({ metadata: segment.signal.metadata });

      if (event !== null) pushEvents(rows, `${message.id}:x${segment.signal.id}`, eventLines(event, segment.signal.text, false));
    }

    for (const [b, block] of rollUpTurn(groupMessageParts(segment.parts), last).entries()) {
      const key = `${message.id}:${String(s)}:${String(b)}`;

      if (block.kind === 'turn') {
        const calls = block.blocks.flatMap(callsOf);

        rows.push({ key, kind: 'earlier', blocks: block.blocks, title: titles.turn ?? phaseTitle(calls), phases: block.blocks.filter(({ kind }) => kind === 'run').length });
      } else {
        rows.push(...blockRow(key, block, { live: last && block.kind === 'run', tail, titles, message }));
      }
    }
  }

  if (!isLive) {
    rows.push({
      key: `${message.id}:foot`, kind: 'foot', message, at, slates: slatesChanged({ metadata: message.metadata }), stopped: endedMidWork({ metadata: message.metadata }),
      failure: turnFailure({ metadata: message.metadata }), newest: message.id === newestId,
    });
  }
}

export function chatRows({ thread, live, signals, subagents, trailing, thinking, newestId }: {
  readonly thread: Transcript;
  readonly live: Live;
  readonly signals: readonly SignalCard[];
  readonly subagents: readonly SubagentActivityEvent[];
  readonly trailing: readonly InlineSteer[];
  readonly thinking: boolean;
  readonly newestId: string | undefined;
}): readonly Row[] {
  const rows: Row[] = [];
  const drawn = new Set(thread.entries.flatMap(({ message, landed = [] }) => [...splicesSeenOn({ metadata: message.metadata }), ...landed].map(({ id }) => id)));
  const states = new Map(signals.map((card) => [card.id, card.state]));

  const loose = [
    ...signals.filter((card) => !drawn.has(card.id) && !thread.entries.some(({ message }) => messageSignalId({ metadata: message.metadata }) === card.id)).flatMap((card) => {
      const turn = classifyProgrammaticTurn({ metadata: card.metadata });

      return turn === null ? [] : [{ at: card.at, key: card.id, lines: eventLines(turn, card.text, card.state !== 'seen') }];
    }),
    ...subagents.map((event) => ({ at: event.timestamp, key: event.id, lines: [subagentLine(event)] })),
  ].sort((a, b) => a.at - b.at);

  for (const { message, steers, landed = [] } of thread.entries) {
    const at = messageTime(message);

    while (at !== undefined && loose[0] !== undefined && loose[0].at < at) {
      const event = loose.shift();

      if (event !== undefined) pushEvents(rows, event.key, event.lines);
    }

    const turn = classifyProgrammaticTurn({ metadata: message.metadata }) ?? (message.role === 'system' ? systemEventTurn('system', { metadata: null }) : null);

    if (turn !== null) {
      pushEvents(rows, message.id, eventLines(turn, rowText(message), (states.get(message.id) ?? 'seen') !== 'seen'));
      continue;
    }

    if (message.role === 'user') {
      rows.push({
        key: message.id, kind: 'user', message, text: rowText(message), steered: isSteeredMessage({ metadata: message.metadata }), at,
        files: message.parts.filter((part): part is FileUIPart => part.type === 'file'),
      });
      continue;
    }

    answerRows(rows, { message, steers, landed }, live, newestId);
  }

  for (const event of loose) pushEvents(rows, event.key, event.lines);

  if (thinking) rows.push({ key: 'thinking', kind: 'thinking' });

  for (const steer of trailing) rows.push({ key: `steer:${steer.id}`, kind: 'steer', steer });

  return rows;
}

/** The rows inside a rolled-up stretch or a phase, once it is opened. */
export function innerRows(key: string, blocks: readonly PartBlock[], message: UIMessage): readonly Row[] {
  const titles = writtenTitles({ metadata: message.metadata });

  return blocks.flatMap((block, at) => blockRow(`${key}/${String(at)}`, block, { live: false, tail: null, titles, message }));
}
