import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, View, type NativeScrollEvent } from 'react-native';
import { KeyboardStickyView, useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  detachPromise, useConversationUiState, usePendingAttachments, usePlanApprovedMode, useQueuedSends, useSteerActions,
  type AskedQuestions, type OwnerAsk, type SignalCard, type SubagentActivityEvent, type UIMessage,
} from 'kinu';
import { useHead } from '~/look/Ears';
import type { Worker } from '~/look/Face';
import { feel } from '~/look/feel';
import { IconButton } from '~/look/Press';
import { SPACE, usePalette } from '~/look/theme';
import { Wings } from '~/look/Wings';
import { takeCarried } from '~/session/carried';
import { Attention, type AttentionActs } from './Attention';
import { Above, Head, Say, Skeleton, Unwritten, type Chat } from './ChatBits';
import { Composer } from './Composer';
import { Held } from './Held';
import { OpenWorkspace } from './links';
import type { Row } from './rows';
import { RowView, type RowActs } from './RowView';
import { useChatRows, type ChatRead } from './use-chat-rows';

export interface ChatScreenProps {
  readonly workspace: string;
  /** Whose chat: the workspace's own, or an agent's by its path. */
  readonly agent?: string;
  readonly title: string;
  readonly chat: Chat;
  /** The agents at work beside this chat. */
  readonly workers: readonly Worker[];
  /** What goes on beside the words, a thumb away: tasks, changes, agents that are done. */
  readonly beside?: ReactNode;
  readonly onAgents: () => void;
  readonly onMore: () => void;
  readonly asks: readonly OwnerAsk[];
  readonly acts: AttentionActs;
  readonly asked: readonly AskedQuestions[];
  readonly signals?: readonly SignalCard[];
  readonly subagents?: readonly SubagentActivityEvent[];
  readonly ratings?: Readonly<Record<string, 'positive' | 'negative'>>;
  readonly rate?: (message: string, rating: 'positive' | 'negative' | null) => Promise<void>;
  readonly names: readonly string[];
  /** An agent one watches and does not write to. */
  readonly views?: boolean;
  /** How full its context is, 0 to 1. */
  readonly fill?: number | null;
}

/** The hand feels a turn end, and every few words of one it reads along with. */
function useFelt(live: boolean, reading: UIMessage | undefined): void {
  const was = useRef(live);
  const said = reading?.role === 'assistant' ? Math.floor(reading.parts.reduce((sum, part) => sum + (part.type === 'text' ? part.text.length : 0), 0) / 28) : 0;

  useEffect(() => {
    if (was.current && !live) feel.done();
    was.current = live;
  }, [live]);

  useEffect(() => { if (said > 0) feel.soft(); }, [said]);
}

const AWAY = 420;

function isAway({ contentOffset, contentSize, layoutMeasurement }: NativeScrollEvent): boolean {
  return contentSize.height - contentOffset.y - layoutMeasurement.height > AWAY;
}

function Rows({ ref, read, acts, open, ratings, dock, onAway }: {
  ref: React.Ref<FlashListRef<Row>>; read: ChatRead; acts: RowActs; open: ReadonlySet<string>; ratings: ChatScreenProps['ratings']; dock: number; onAway: (away: boolean) => void;
}) {
  const palette = usePalette();
  const { height: head } = useHead();
  const { rows, detail, history } = read;

  return (
    <FlashList ref={ref} data={rows} keyExtractor={({ key }) => key} getItemType={({ kind }) => kind} extraData={[open, ratings, detail]}
      renderItem={({ item }) => <RowView row={item} open={open} acts={acts} rating={item.kind === 'foot' ? ratings?.[item.message.id] ?? null : null} everything={detail === 'everything'} />}
      maintainVisibleContentPosition={{ startRenderingFromBottom: true, autoscrollToBottomThreshold: 0.15, animateAutoScrollToBottom: false }}
      onStartReached={() => { history.loadMore(true); }} onStartReachedThreshold={1.5} keyboardDismissMode="interactive" keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator
      onScroll={({ nativeEvent }) => { onAway(isAway(nativeEvent)); }} scrollEventThrottle={64}
      scrollIndicatorInsets={{ top: head, bottom: dock }} contentContainerStyle={{ paddingTop: head + 20, paddingBottom: dock + 14, paddingHorizontal: SPACE.edge }}
      ListHeaderComponent={history.loading ? <ActivityIndicator color={palette.text3} style={{ padding: 14 }} /> : null} />
  );
}

/** What one writes with, and all that is said above it. */
function Dock({ list, chat, live, ui, ...props }: ChatScreenProps & { list: React.RefObject<FlashListRef<Row> | null>; live: boolean; ui: ReturnType<typeof useConversationUiState> }) {
  const { workspace, agent } = props;
  const attachments = usePendingAttachments(workspace);
  const { add } = attachments;

  usePlanApprovedMode(chat.activePlan, ui.setMode);
  useEffect(() => { if (agent === undefined) add(takeCarried(workspace)); }, [add, agent, workspace]);

  const { send, sendWords, stop, notice } = useSteerActions({
    sendChat: (text, files, mode = ui.mode) => {
      const landing = chat.sendChat(text, [...files], mode);

      if (landing !== null) list.current?.scrollToEnd({ animated: true });

      return landing;
    },
    abortChat: chat.abortChat, draft: ui.draft, setDraft: ui.updateDraft, attachments: { parts: attachments.parts, clear: attachments.clear }, steerRuns: chat.steerRuns,
  });

  const queued = useQueuedSends({ live, send: (words) => sendWords(words, []), draft: ui.draft, setDraft: ui.setDraft });

  if (props.views === true) return <Say text={live ? 'You are watching this agent work.' : 'This agent is done. Its chat is kept.'} {...(live && { action: 'Stop', onAction: stop })} />;

  return (
    <Composer draft={ui.draft} onDraft={ui.setDraft} plan={ui.mode === 'plan'} onPlan={(plan) => { ui.setMode(plan ? 'plan' : 'build'); }} names={props.names} placeholder={live ? 'Add to this turn' : invitation(props.title)}
      above={<Above chat={chat} refusal={attachments.refusal} notice={notice} queued={queued}>{props.beside}<Attention asks={props.asks} acts={props.acts} /></Above>}
      onSend={send} onStop={live ? () => { queued.stopped(); stop(); } : undefined} busy={attachments.uploading} attachments={attachments.items} onAttach={add} onDetach={attachments.remove} />
  );
}

/** The message box holds one line of it. */
const invitation = (title: string) => (title.length > 24 ? 'Message' : `Message ${title}`);

export function ChatScreen(props: ChatScreenProps): ReactNode {
  const { workspace, agent, chat, workers, rate, asked } = props;
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const list = useRef<FlashListRef<Row>>(null);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [held, setHeld] = useState<UIMessage | null>(null);
  const [dock, setDock] = useState(96);
  const [away, setAway] = useState(false);
  const live = chat.liveness.kind === 'live';
  const read = useChatRows(chat, { agent, signals: props.signals, subagents: props.subagents });
  const ui = useConversationUiState(`${workspace}/${agent ?? 'main'}`);

  useFelt(live, live && !away ? read.newest : undefined);

  const toggle = useCallback((key: string) => {
    feel.pick();
    setOpen((was) => {
      const next = new Set(was);

      if (!next.delete(key)) next.add(key);

      return next;
    });
  }, []);

  const acts = useMemo<RowActs>(() => ({
    workspace, toggle, hold: setHeld, asked, retry: () => { chat.retryLastMessage(); }, rate: rate === undefined ? null : (message, rating) => { detachPromise(() => rate(message, rating)); },
  }), [workspace, toggle, asked, chat.retryLastMessage, rate]);

  const { progress, height: keyboard } = useReanimatedKeyboardAnimation();
  const lift = useAnimatedStyle(() => ({ transform: [{ translateY: keyboard.value + progress.value * insets.bottom }] }));
  const none = read.rows.length === 0;

  return (
    <OpenWorkspace.Provider value={workspace}>
      <View style={{ flex: 1, backgroundColor: palette.bg }} testID="chat">
        <Animated.View style={[{ flex: 1 }, lift]}>
          {none && !chat.transcriptSeeded && <View style={{ flex: 1, justifyContent: 'flex-end', paddingBottom: dock + 24 }}><Skeleton /></View>}
          {none && chat.transcriptSeeded && <Unwritten chat={chat} title={props.title} />}
          {!none && <Rows ref={list} read={read} acts={acts} open={open} ratings={props.ratings} dock={dock} onAway={setAway} />}
        </Animated.View>
        <Wings workers={workers} onOpen={props.onAgents} />
        <Head workspace={workspace} title={props.title} chat={chat} wide={workers.length > 0} fill={props.fill} onMore={props.onMore} />
        <KeyboardStickyView offset={{ closed: 0, opened: insets.bottom - 6 }} style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
          <View onLayout={({ nativeEvent }) => { setDock(nativeEvent.layout.height); }} style={{ paddingHorizontal: 10, paddingBottom: Math.max(insets.bottom - 6, 10), gap: 9 }}>
            {away && <IconButton name="down" label="To the newest" size={38} ground={palette.overlay} style={{ alignSelf: 'center', borderWidth: 0.67, borderColor: palette.border }} onPress={() => { list.current?.scrollToEnd({ animated: true }); }} />}
            <Dock {...props} list={list} live={live} ui={ui} />
          </View>
        </KeyboardStickyView>
        <Held message={held} onClose={() => { setHeld(null); }} rpc={chat.rpc} own={agent === undefined} onDraft={ui.setDraft} onReverted={read.history.reset} />
      </View>
    </OpenWorkspace.Provider>
  );
}
