import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { memo, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import {
  callFailed, clockTime, describeToolCall, extractPreviewUrl, getToolName, partInput, partOutput, redactPayload, redactSecrets, serverUrl, summarizeToolCall, toolCallRunning, turnFailureFacts,
  type AnyToolPart, type AskedQuestions, type FileUIPart, type UIMessage, type JsonValue, type InlineSteer,
} from 'kinu';
import { Icon, type IconName } from '~/look/Icon';
import { useBreath } from '~/look/motion';
import { Button, IconButton, Press } from '~/look/Press';
import { Text } from '~/look/Text';
import { clear, usePalette, type Palette } from '~/look/theme';
import { Code, useCopied } from './Code';
import { useOpenLink } from './links';
import { Markdown } from './Markdown';
import { innerRows, type EventLine, type Row } from './rows';
import { Slate } from './Slate';

/** What a row can do; the same functions for as long as the chat is open, so a row draws again only when it changes. */
export interface RowActs {
  readonly workspace: string;
  readonly toggle: (key: string) => void;
  readonly hold: (message: UIMessage) => void;
  readonly rate: ((message: string, rating: 'positive' | 'negative' | null) => void) | null;
  readonly retry: () => void;
  readonly asked: readonly AskedQuestions[];
}

export interface RowProps {
  readonly row: Row;
  readonly open: ReadonlySet<string>;
  readonly acts: RowActs;
  readonly rating: 'positive' | 'negative' | null;
  readonly everything: boolean;
}

/** Each kind of work has its mark and its colour, in a line, in a phase and beside the island alike. */
type WorkMark = readonly [IconName, keyof Palette & ('warning' | 'info' | 'accentFg' | 'memory' | 'success' | 'web' | 'text3')];

const WORK: ReadonlyMap<string, WorkMark> = new Map<string, WorkMark>([
  ['shell', ['run', 'warning']], ['eval', ['program', 'warning']], ['file', ['files', 'info']], ['agents', ['agents', 'accentFg']], ['memory', ['memory', 'memory']],
  ['tasks', ['tasks', 'success']], ['web', ['web', 'web']], ['report', ['report', 'accentFg']],
]);

export function workOf(tool: string): WorkMark {
  return WORK.get(tool) ?? ['tool', 'text3'];
}

function UserRow({ row, acts }: { row: Extract<Row, { kind: 'user' }>; acts: RowActs }) {
  const palette = usePalette();

  return (
    <View style={{ alignItems: 'flex-end', paddingTop: 14, paddingBottom: 6, gap: 6 }}>
      {row.files.length > 0 && <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 7, maxWidth: '88%' }}>{row.files.map((file, at) => <SentFile key={at} file={file} />)}</View>}
      {row.text !== '' && (
        <Press onLongPress={() => { acts.hold(row.message); }} accessibilityHint="Hold for more" accessibilityLabel={`You: ${row.text}`}
          style={{ maxWidth: '88%', backgroundColor: palette.userBg, borderWidth: 0.67, borderColor: palette.userBorder, borderRadius: 21, borderBottomRightRadius: 7, borderCurve: 'continuous', paddingHorizontal: 15, paddingVertical: 9.5 }}>
          <Text kind="chat">{row.text}</Text>
        </Press>
      )}
      {row.steered && <Mark icon="reply" text="Read mid-turn" />}
    </View>
  );
}

function Mark({ icon, text }: { icon: IconName; text: string }) {
  const palette = usePalette();

  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 4 }}><Icon name={icon} size={10} color={palette.text3} /><Text kind="meta" ink="text3">{text}</Text></View>;
}

export function SentFile({ file }: { file: FileUIPart }) {
  const palette = usePalette();
  const open = useOpenLink();
  const name = file.filename ?? 'file';

  if (file.mediaType.startsWith('image/')) {
    return <Press onPress={() => { open(serverUrl(file.url)); }} accessibilityLabel={name}><Image source={{ uri: serverUrl(file.url) }} contentFit="cover" transition={120} style={{ width: 168, height: 168, borderRadius: 17, backgroundColor: palette.fill }} /></Press>;
  }

  return (
    <Press onPress={() => { open(serverUrl(file.url)); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 9, maxWidth: 260, height: 46, paddingHorizontal: 13, borderRadius: 14, borderCurve: 'continuous', backgroundColor: palette.surface, borderWidth: 0.67, borderColor: palette.border }}>
      <Icon name="file" size={16} color={palette.info} /><Text kind="quiet" numberOfLines={1} style={{ flexShrink: 1, fontWeight: '500' }}>{name}</Text>
    </Press>
  );
}

/** One quiet line of work: its mark, what it was, and a chevron when there is more. */
function WorkLine({ icon, ink, title, note, live = false, failed = false, open, onPress, indent = 0 }: {
  icon: IconName; ink: 'warning' | 'info' | 'accentFg' | 'memory' | 'success' | 'web' | 'text3' | 'danger'; title: string; note?: string; live?: boolean; failed?: boolean; open?: boolean; onPress?: () => void; indent?: number;
}) {
  const palette = usePalette();
  const breath = useBreath(live);

  return (
    <Press look="row" onPress={onPress} disabled={onPress === undefined} accessibilityState={{ expanded: open === true }} accessibilityLabel={[title, note].filter(Boolean).join(', ')} hitSlop={{ top: 3, bottom: 3 }}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 31, marginLeft: indent, marginHorizontal: -8, paddingHorizontal: 8, borderRadius: 9, opacity: 1 }}>
      <Animated.View style={breath}><Icon name={failed ? 'failed' : icon} size={14} color={palette[failed ? 'danger' : ink]} /></Animated.View>
      <Text kind="quiet" ink={live ? 'text' : 'text2'} numberOfLines={1} style={{ flexShrink: 1, fontWeight: live ? '500' : '400' }}>{title}</Text>
      {note !== undefined && note !== '' && <Text kind="meta" ink={failed ? 'danger' : 'text3'} numberOfLines={1} tabular style={{ flexShrink: 2 }}>{note}</Text>}
      {onPress !== undefined && <Icon name={open === true ? 'down' : 'next'} size={9} color={palette.text3} weight="bold" />}
    </Press>
  );
}

function shown(value: JsonValue): string {
  return typeof value === 'string' ? value : JSON.stringify(value, null, 2) ?? '';
}

function CallDetail({ part }: { part: AnyToolPart }) {
  const tool = getToolName(part);
  const input = partInput(part);
  const output = partOutput(part);
  const source = input?.[tool === 'eval' ? 'code' : 'command'];
  const printed = output === undefined || output === null ? '' : shown(redactPayload(output));

  return (
    <View style={{ gap: 8, paddingBottom: 8, paddingLeft: 26 }}>
      {typeof source === 'string'
        ? <Code code={redactSecrets(source)} language={tool === 'eval' ? 'js' : 'sh'} head={false} />
        : input !== undefined && Object.keys(input).length > 0 && <Code code={shown(redactPayload(input))} language="json" head={false} wrap />}
      {part.state === 'output-error' && <Text kind="mono" ink="danger" selectable>{redactSecrets(part.errorText)}</Text>}
      {printed.trim() !== '' && <Code code={printed.length > 12_000 ? `${printed.slice(0, 12_000)}\n…` : printed} language={typeof output === 'string' ? 'text' : 'json'} head={false} wrap />}
    </View>
  );
}

function CallRow({ part, row, props }: { part: AnyToolPart; row: string; props: RowProps }) {
  const tool = getToolName(part);
  const [icon, ink] = workOf(tool);
  const input = partInput(part);
  const open = props.open.has(row) !== props.everything;
  const described = describeToolCall(tool, input);
  const summary = summarizeToolCall(tool, input);
  const preview = extractPreviewUrl(partOutput(part));
  const link = useOpenLink();

  return (
    <View>
      <WorkLine icon={icon} ink={ink} title={described || summary || tool} note={described ? summary : undefined} live={toolCallRunning(part)} failed={callFailed(part)} open={open} onPress={() => { props.acts.toggle(row); }} />
      {open && <CallDetail part={part} />}
      {preview && <Button icon="link" label="Open the site" onPress={() => { link(preview); }} style={{ alignSelf: 'flex-start', marginVertical: 6 }} />}
    </View>
  );
}

function ThoughtRow({ row, props }: { row: Extract<Row, { kind: 'thought' }>; props: RowProps }) {
  const palette = usePalette();
  const open = props.open.has(row.key) !== props.everything;
  const words = row.text.replace(/\*\*(.+?)\*\*/gu, '$1').trim();

  return (
    <Press onPress={() => { props.acts.toggle(row.key); }} accessibilityLabel={`Thought: ${words}`} style={{ borderLeftWidth: 1.5, borderColor: row.live ? palette.accent : palette.border, paddingLeft: 11, marginVertical: 5 }}>
      <Text kind="quiet" ink="text3" selectable={open} {...(!open && { numberOfLines: row.live ? 4 : 2 })} ellipsizeMode={row.live && !open ? 'head' : 'tail'} style={{ fontStyle: 'italic', lineHeight: 20 }}>{words}</Text>
    </Press>
  );
}

function EventRowView({ event, count, props, row }: { event: EventLine; count: number; props: RowProps; row: string }) {
  const palette = usePalette();
  const router = useRouter();
  const open = props.open.has(row);
  const long = (event.body?.length ?? 0) > 60;

  return (
    <Press onPress={() => { if (event.agent !== undefined && !long) router.push({ pathname: '/w/[name]/agent/[...path]', params: { name: props.acts.workspace, path: [event.agent] } }); else props.acts.toggle(row); }}
      style={{ marginVertical: 5, paddingVertical: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
        <Icon name={event.icon} size={14} color={palette[event.tone]} />
        <Text kind="quiet" numberOfLines={1} style={{ flex: 1 }}><Text kind="quiet" style={{ fontWeight: '600' }}>{event.label}</Text>{event.source !== undefined && <Text kind="quiet" ink="text3">{`  ${event.source}`}</Text>}{!open && event.body !== undefined && <Text kind="quiet" ink="text2">{`  ${event.body}`}</Text>}</Text>
        {count > 1 && <Text kind="meta" ink="text3" tabular>×{count}</Text>}
        {event.waiting === true && <Icon name="clock" size={11} color={palette.warning} />}
      </View>
      {open && event.body !== undefined && <Text kind="quiet" ink="text2" selectable style={{ marginTop: 7, marginLeft: 23 }}>{event.body}</Text>}
      {open && event.agent !== undefined && <Button label={`Open ${event.label}`} style={{ alignSelf: 'flex-start', marginTop: 9 }} onPress={() => { router.push({ pathname: '/w/[name]/agent/[...path]', params: { name: props.acts.workspace, path: [event.agent ?? ''] } }); }} />}
    </Press>
  );
}

function AskedRow({ part, asked }: { part: AnyToolPart; asked: readonly AskedQuestions[] }) {
  const palette = usePalette();
  const record = asked.find(({ callId }) => callId === part.toolCallId);

  if (record === undefined) return <WorkLine icon="question" ink="accentFg" title="Asked you a question" />;

  return (
    <View style={{ marginVertical: 8, padding: 14, gap: 11, borderRadius: 17, borderCurve: 'continuous', backgroundColor: palette.surface, borderWidth: 0.67, borderColor: palette.border }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}><Icon name="question" size={13} color={palette.accentFg} /><Text kind="label" ink="text2">{record.status === 'open' ? 'Asked you, waiting for your answer' : 'Asked you'}</Text></View>
      {record.questions.map((question) => {
        const answer = record.answers?.find(({ id }) => id === question.id);

        return (
          <View key={question.id} style={{ gap: 3 }}>
            <Text kind="quiet" ink="text2">{question.question}</Text>
            {answer !== undefined && <Text kind="row">{[...answer.selected, ...(answer.other === undefined ? [] : [answer.other])].join(', ')}</Text>}
            {answer?.note !== undefined && <Text kind="quiet" ink="text3">{answer.note}</Text>}
          </View>
        );
      })}
    </View>
  );
}

function Failure({ body, newest, onRetry }: { body: string; newest: boolean; onRetry: () => void }) {
  const palette = usePalette();
  const [open, setOpen] = useState(false);
  const { provider, words, raw } = turnFailureFacts(body);

  return (
    <View style={{ marginVertical: 8, padding: 14, gap: 10, borderRadius: 17, borderCurve: 'continuous', backgroundColor: palette.dangerTint }}>
      <View style={{ flexDirection: 'row', gap: 9 }}>
        <Icon name="failed" size={15} color={palette.danger} />
        <View style={{ flex: 1, gap: 3 }}><Text kind="row">{provider === null ? 'This turn stopped' : `${provider} refused`}</Text><Text kind="quiet" ink="text2" selectable>{words}</Text></View>
      </View>
      {open && <Text kind="mono" ink="text2" selectable>{raw}</Text>}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {newest && <Button look="primary" icon="retry" label="Try again" onPress={onRetry} />}
        <Button look="quiet" label={open ? 'Hide details' : 'Details'} onPress={() => { setOpen(!open); }} />
      </View>
    </View>
  );
}

function Foot({ row, props }: { row: Extract<Row, { kind: 'foot' }>; props: RowProps }) {
  const palette = usePalette();
  const router = useRouter();
  const { acts, rating } = props;
  const said = row.message.parts.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('\n\n');
  const { copied, copy } = useCopied(said);
  const { rate } = acts;

  return (
    <View style={{ paddingBottom: 12 }}>
      {row.slates.map((slate) => (
        <Press key={slate} onPress={() => { router.push({ pathname: '/w/[name]/app/[slate]', params: { name: acts.workspace, slate } }); }}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 11, height: 54, paddingHorizontal: 14, marginTop: 8, borderRadius: 16, borderCurve: 'continuous', backgroundColor: palette.surface, borderWidth: 0.67, borderColor: palette.border }}>
          <Icon name="app" size={18} color={palette.accent} /><Text kind="row" numberOfLines={1} style={{ flex: 1 }}>{slate}</Text><Icon name="next" size={11} color={palette.text3} />
        </Press>
      ))}
      {row.stopped && <Mark icon="stop" text="Stopped before the work was finished" />}
      {row.failure !== null && <Failure body={row.failure} newest={row.newest} onRetry={acts.retry} />}
      {said !== '' && (
        <View style={{ flexDirection: 'row', alignItems: 'center', marginLeft: -8, height: 34 }}>
          <IconButton name={copied ? 'check' : 'copy'} label="Copy the answer" size={32} color={copied ? palette.success : palette.text3} onPress={copy} />
          {rate !== null && <IconButton name={rating === 'positive' ? 'upFilled' : 'up'} label="Helpful" size={32} color={rating === 'positive' ? palette.accent : palette.text3} onPress={() => { rate(row.message.id, rating === 'positive' ? null : 'positive'); }} />}
          {rate !== null && <IconButton name={rating === 'negative' ? 'poorFilled' : 'poor'} label="Poor" size={32} color={rating === 'negative' ? palette.accent : palette.text3} onPress={() => { rate(row.message.id, rating === 'negative' ? null : 'negative'); }} />}
          <IconButton name="more" label="More" size={32} color={palette.text3} onPress={() => { acts.hold(row.message); }} />
          {row.at !== undefined && <Text kind="meta" ink="text3" tabular style={{ marginLeft: 'auto' }}>{clockTime(new Date(row.at))}</Text>}
        </View>
      )}
    </View>
  );
}

function SteerRow({ steer }: { steer: InlineSteer }) {
  const palette = usePalette();
  const queued = steer.state === 'queued';

  return (
    <View style={{ alignItems: 'flex-end', paddingVertical: 8, gap: 5 }}>
      <View style={{ maxWidth: '88%', backgroundColor: clear(palette.userBg, 0.75), borderWidth: 0.67, borderColor: palette.userBorder, borderStyle: queued ? 'dashed' : 'solid', borderRadius: 21, borderBottomRightRadius: 7, borderCurve: 'continuous', paddingHorizontal: 15, paddingVertical: 9.5 }}>
        <Text kind="chat">{steer.text}</Text>
      </View>
      <Mark icon={queued ? 'clock' : 'reply'} text={queued ? 'The agent reads it at its next step' : 'Read mid-turn'} />
    </View>
  );
}

/** A stretch of work under one line, open to its steps. */
function PhaseRow({ row, props, open }: { row: Extract<Row, { kind: 'phase' }>; props: RowProps; open: boolean }) {
  const palette = usePalette();
  const first = row.steps.find((step) => step.kind === 'tool');
  const [icon, ink] = workOf(first === undefined ? '' : getToolName(first.part));
  const inside = { ...props, everything: false };

  return (
    <View style={{ paddingVertical: 2 }}>
      <WorkLine icon={icon} ink={ink} title={row.live && row.now !== '' ? row.now : row.title} note={row.failed > 0 ? `${String(row.failed)} failed` : String(row.calls)} live={row.live} open={open} onPress={() => { props.acts.toggle(row.key); }} />
      {open && (
        <View style={{ marginLeft: 7, paddingLeft: 13, borderLeftWidth: 0.67, borderColor: palette.border }}>
          {row.steps.map((step, at) => (step.kind === 'tool'
            ? <CallRow key={step.part.toolCallId} part={step.part} row={`${row.key}/${step.part.toolCallId}`} props={inside} />
            : <ThoughtRow key={at} row={{ key: `${row.key}/t${String(at)}`, kind: 'thought', live: false, text: step.parts.map(({ text }) => text).join('\n\n') }} props={inside} />))}
        </View>
      )}
    </View>
  );
}

const GAP: Partial<Record<Row['kind'], number>> = { said: 7, drawn: 9, file: 7 };

/** Each row of a chat. A phase and an earlier stretch open to the rows inside them. */
export const RowView = memo(function RowView(props: RowProps): ReactNode {
  const { row, open, acts, everything } = props;
  const palette = usePalette();
  const breath = useBreath(row.kind === 'thinking');
  const isOpen = open.has(row.key) !== (everything && row.kind !== 'earlier');

  switch (row.kind) {
    case 'user': return <UserRow row={row} acts={acts} />;
    case 'said': return <View style={{ paddingVertical: GAP.said }}><Markdown text={row.text} /></View>;
    case 'drawn': return <View style={{ paddingVertical: GAP.drawn }}><Slate workspace={acts.workspace} name={row.name} html={row.html} done={row.done} message={row.message} /></View>;
    case 'file': return <View style={{ paddingVertical: GAP.file }}><SentFile file={row.file} /></View>;
    case 'thought': return <ThoughtRow row={row} props={props} />;
    case 'event': return <EventRowView event={row.event} count={row.count} props={props} row={row.key} />;
    case 'asked': return <AskedRow part={row.part} asked={acts.asked} />;
    case 'call': return <CallRow part={row.part} row={row.key} props={props} />;
    case 'foot': return <Foot row={row} props={props} />;

    case 'steer': return <SteerRow steer={row.steer} />;
    case 'thinking': return <Animated.View style={[{ paddingVertical: 9 }, breath]}><Text kind="quiet" ink="text3" style={{ fontStyle: 'italic' }}>Thinking…</Text></Animated.View>;

    case 'phase': return <PhaseRow row={row} props={props} open={isOpen} />;

    case 'earlier': return (
      <View style={{ paddingVertical: 2 }}>
        <WorkLine icon="done" ink="success" title={row.title} note={row.phases > 1 ? `${String(row.phases)} steps` : undefined} open={isOpen} onPress={() => { acts.toggle(row.key); }} />
        {isOpen && (
          <View style={{ marginLeft: 7, paddingLeft: 13, borderLeftWidth: 0.67, borderColor: palette.border }}>
            {innerRows(row.key, row.blocks, { id: row.key, role: 'assistant', parts: [] }).map((inner) => <RowView key={inner.key} {...props} everything={false} row={inner} />)}
          </View>
        )}
      </View>
    );
  }
});
