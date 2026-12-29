import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { KeyboardStickyView, useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller';
import Animated, { FadeIn, useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { detachPromise, isPlaceholderMission, liveTailRow, threadLiveTail, turnFailureFacts, useChatThread, useConversationUiState, usePendingAttachments, usePlanApprovedMode, useQueuedSends, useSteerActions,
  type AskedQuestions, type OwnerAsk, type SignalCard, type SubagentActivityEvent, type UIMessage, type useChatOwner, } from 'kinu';
import { feel } from '~/look/feel';
import { Bar } from '~/look/Bar';
import { Ears, useHead } from '~/look/Ears';
import type { Worker } from '~/look/Face';
import { useBreath } from '~/look/motion';
import { Button, IconButton, Press } from '~/look/Press';
import { detailSetting } from '~/look/settings';
import { Text } from '~/look/Text';
import { hueOf, SPACE, usePalette } from '~/look/theme';
import { Wings } from '~/look/Wings';
import { takeCarried } from '~/session/carried';
import { Attention, type AttentionActs } from './Attention';
import { Composer } from './Composer';
import { Held } from './Held';
import { OpenWorkspace } from './links';
import { chatRows, type Row } from './rows';
import { RowView, type RowActs } from './RowView';

type Chat = ReturnType<typeof useChatOwner>['chat'];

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

/** How full the agent's context is, as a small arc beside its name. */
function Reach({ share }: { share: number }) {
  return (
    <View accessibilityLabel={`Context ${String(Math.round(share * 100))} percent full`} style={{ width: 27 }}><Bar share={share} thin /></View>
  );
}

/** One quiet line about the chat, above the box: what waits, what failed, what to do about it. */
function Say({ text, tone = 'text2', action, onAction }: { text: string; tone?: 'text2' | 'danger' | 'warning'; action?: string; onAction?: () => void }) {
  const palette = usePalette();

  return (
    <Animated.View entering={FadeIn.duration(160)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40, paddingLeft: 15, paddingRight: 6, borderRadius: 19, borderCurve: 'continuous', backgroundColor: palette.overlay, borderWidth: 0.67, borderColor: palette.border }}>
      <Text kind="quiet" ink={tone} numberOfLines={2} style={{ flex: 1, paddingVertical: 8 }}>{text}</Text>
      {action !== undefined && <Button look="quiet" label={action} onPress={onAction} style={{ height: 34, paddingHorizontal: 11 }} />}
    </Animated.View>
  );
}

function Skeleton() {
  const palette = usePalette();
  const breath = useBreath(true, 0.5);

  return (
    <Animated.View accessibilityLabel="Loading this chat" style={[{ gap: 22, paddingHorizontal: SPACE.edge }, breath]}>
      {([[true, '46%', 1], [false, '92%', 4], [true, '62%', 1], [false, '84%', 3]] as const).map(([mine, width, lines], at) => (
        <View key={at} style={{ alignItems: mine ? 'flex-end' : 'flex-start', gap: 8 }}>
          {Array.from({ length: lines }, (_, line) => <View key={line} style={{ width: line === lines - 1 && lines > 1 ? '58%' : width, height: mine ? 38 : 13, borderRadius: mine ? 19 : 6, backgroundColor: palette.fill }} />)}
        </View>
      ))}
    </Animated.View>
  );
}

export function ChatScreen(props: ChatScreenProps): ReactNode {
  const { workspace, agent, chat, workers, acts } = props;
  const working = workers.length;
  const rests = chat.connectionStatus === 'connected' ? 'ready' : 'saved copy';
  const palette = usePalette();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height: head } = useHead();
  const detail = detailSetting.useValue();
  const list = useRef<FlashListRef<Row>>(null);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [held, setHeld] = useState<UIMessage | null>(null);
  const [dock, setDock] = useState(96);
  const [away, setAway] = useState(false);
  const ui = useConversationUiState(`${workspace}/${agent ?? 'main'}`);
  const attachments = usePendingAttachments(workspace);
  const live = chat.liveness.kind === 'live';
  const breath = useBreath(live);

  usePlanApprovedMode(chat.activePlan, ui.setMode);

  const { thread, history } = useChatThread({
    rpc: chat.rpc, live: chat.messages, seeded: chat.transcriptSeeded, seedEdge: chat.seedEdge, amended: chat.amended, steerRuns: chat.steerRuns,
    total: chat.actorSnapshot?.messageCount, ...(agent !== undefined && { actor: chat.paneActorId }),
  });

  const newest = thread.entries.at(-1)?.message;
  const tail = threadLiveTail({ last: newest, liveness: chat.liveness });
  const liveRow = liveTailRow({ rows: thread.entries.map(({ message }) => message), liveness: chat.liveness, stored: chat.stored });

  const rows = useMemo(() => {
    const all = chatRows({
      thread, live: { row: liveRow, tail }, signals: props.signals ?? [], subagents: props.subagents ?? [], trailing: thread.trailing, thinking: tail?.kind === 'thinking', newestId: newest?.id,
    });

    return detail === 'answers' ? all.filter(({ kind }) => kind !== 'thought' && kind !== 'phase' && kind !== 'earlier' && kind !== 'call' && kind !== 'event') : all;
  }, [thread, liveRow, tail, props.signals, props.subagents, newest?.id, detail]);

  const { send, sendWords, stop, notice } = useSteerActions({
    sendChat: (text, files, mode = ui.mode) => {
      const landing = chat.sendChat(text, [...files], mode);

      if (landing !== null) list.current?.scrollToEnd({ animated: true });

      return landing;
    },
    abortChat: chat.abortChat, draft: ui.draft, setDraft: ui.updateDraft, attachments: { parts: attachments.parts, clear: attachments.clear }, steerRuns: chat.steerRuns,
  });

  const queued = useQueuedSends({ live, send: (words) => sendWords(words, []), draft: ui.draft, setDraft: ui.setDraft });

  const { add } = attachments;

  useEffect(() => { if (agent === undefined) add(takeCarried(workspace)); }, [add, agent, workspace]);

  const wasLive = useRef(live);

  useEffect(() => {
    if (wasLive.current && !live) feel.done();
    wasLive.current = live;
  }, [live]);

  // A tap in the hand with every few words, while one reads along at the end.
  const said = live && !away && newest?.role === 'assistant' ? Math.floor(newest.parts.reduce((sum, part) => sum + (part.type === 'text' ? part.text.length : 0), 0) / 28) : 0;

  useEffect(() => { if (said > 0) feel.soft(); }, [said]);

  const toggle = useCallback((key: string) => { feel.pick(); setOpen((was) => { const next = new Set(was);

 if (!next.delete(key)) next.add(key);

 return next; }); }, []);

  const { rate } = props;

  const rowActs = useMemo<RowActs>(() => ({
    workspace, toggle, hold: setHeld, asked: props.asked, retry: () => { chat.retryLastMessage(); }, rate: rate === undefined ? null : (message, rating) => { detachPromise(() => rate(message, rating)); },
  }), [workspace, toggle, props.asked, chat.retryLastMessage, rate]);

  const { progress, height: keyboard } = useReanimatedKeyboardAnimation();
  const lift = useAnimatedStyle(() => ({ transform: [{ translateY: keyboard.value + progress.value * insets.bottom }] }));
  const snapshot = chat.actorSnapshot;
  const failed = chat.chatError === null ? null : turnFailureFacts(chat.chatError.body);
  const model = snapshot?.model.model.split('/').at(-1) ?? '';

  const above = (
    <>
      {chat.terminalClose != null && <Say tone="danger" text="This chat cannot be reached from here any more." action="Leave" onAction={() => { router.back(); }} />}
      {chat.error !== null && <Say tone="warning" text={`${chat.error.title}. ${chat.error.detail}`} {...(chat.error.retry !== null && { action: chat.error.retry, onAction: chat.retryLoad })} />}
      {failed !== null && <Say tone="danger" text={failed.provider === null ? failed.words : `${failed.provider}: ${failed.words}`} action="Try again" onAction={() => { chat.clearChatError(); chat.retryLastMessage(); }} />}
      {chat.liveness.kind === 'stranded' && <Say tone="warning" text="The agent stopped partway through." action="Continue" onAction={() => { detachPromise(chat.recoverTurn); }} />}
      {chat.providerWait !== null && <Say text={`Waiting for ${chat.providerWait.provider}`} />}
      {attachments.refusal !== null && <Say tone="danger" text={attachments.refusal} />}
      {notice !== null && notice.tone !== 'progress' && notice.text !== undefined && <Say tone={notice.tone === 'danger' ? 'danger' : 'text2'} text={notice.text} />}
      {queued.notices.map((each) => <Say key={each.id} text={each.text ?? ''} action="Edit" onAction={queued.stopped} />)}
      {props.beside}
      <Attention asks={props.asks} acts={acts} />
    </>
  );

  return (
    <OpenWorkspace.Provider value={workspace}>
      <View style={{ flex: 1, backgroundColor: palette.bg }} testID="chat">
        <Animated.View style={[{ flex: 1 }, lift]}>
          {rows.length === 0 && !chat.transcriptSeeded && <View style={{ flex: 1, justifyContent: 'flex-end', paddingBottom: dock + 24 }}><Skeleton /></View>}
          {rows.length === 0 && chat.transcriptSeeded && (
<View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 34, gap: 8 }}>
                  <Text kind="title">{props.title}</Text>
                  <Text kind="body" ink="text2">{snapshot === null || isPlaceholderMission(snapshot.mission) ? 'Say what you want done.' : snapshot.mission.trim()}</Text>
                </View>
          )}
          {rows.length > 0 && (
<FlashList ref={list} data={rows} keyExtractor={({ key }) => key} getItemType={({ kind }) => kind} extraData={[open, props.ratings, detail]}
                  renderItem={({ item }) => <RowView row={item} open={open} acts={rowActs} rating={item.kind === 'foot' ? props.ratings?.[item.message.id] ?? null : null} everything={detail === 'everything'} />}
                  maintainVisibleContentPosition={{ startRenderingFromBottom: true, autoscrollToBottomThreshold: 0.15, animateAutoScrollToBottom: false }}
                  onStartReached={() => { history.loadMore(true); }} onStartReachedThreshold={1.5} keyboardDismissMode="interactive" keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator
                  onScroll={({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }) => { setAway(contentSize.height - contentOffset.y - layoutMeasurement.height > 420); }} scrollEventThrottle={64}
                  scrollIndicatorInsets={{ top: head, bottom: dock }} contentContainerStyle={{ paddingTop: head + 20, paddingBottom: dock + 14, paddingHorizontal: SPACE.edge }}
                  ListHeaderComponent={history.loading ? <ActivityIndicator color={palette.text3} style={{ padding: 14 }} /> : null} />
          )}
        </Animated.View>

        <Wings workers={workers} onOpen={props.onAgents} />
        <Ears glow={hueOf(palette, workspace)} wide={working > 0}
          left={(
            <>
              <IconButton name="back" label="Back" size={32} color={palette.text} style={{ marginLeft: -9 }} onPress={() => { router.back(); }} />
              <Press onPress={props.onMore} accessibilityLabel={`${props.title}, open its parts`} style={{ flexShrink: 1 }}>
                <Text kind="label" numberOfLines={1} maxFontSizeMultiplier={1.15} style={{ fontSize: 14.5 }}>{props.title}</Text>
                <Animated.View style={breath}><Text kind="meta" ink={live ? 'accentFg' : 'text3'} numberOfLines={1} maxFontSizeMultiplier={1.15} style={{ fontSize: 11.5, lineHeight: 14 }}>{live ? 'working' : rests}</Text></Animated.View>
              </Press>
            </>
          )}
          right={(
            <Press onPress={props.onMore} accessibilityLabel="Model and context" style={{ alignItems: 'flex-end', gap: 5, flexShrink: 1 }}>
              <Text kind="meta" ink="text2" numberOfLines={1} maxFontSizeMultiplier={1.15} style={{ fontSize: 12, fontWeight: '500' }}>{model}</Text>
              {props.fill != null && <Reach share={props.fill} />}
            </Press>
          )} />

        <KeyboardStickyView offset={{ closed: 0, opened: insets.bottom - 6 }} style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
          <View onLayout={({ nativeEvent }) => { setDock(nativeEvent.layout.height); }} style={{ paddingHorizontal: 10, paddingBottom: Math.max(insets.bottom - 6, 10), gap: 9 }}>
            {away && <IconButton name="down" label="To the newest" size={38} ground={palette.overlay} style={{ alignSelf: 'center', borderWidth: 0.67, borderColor: palette.border }} onPress={() => { list.current?.scrollToEnd({ animated: true }); }} />}
            {props.views === true
              ? <Say text={live ? 'You are watching this agent work.' : 'This agent is done. Its chat is kept.'} {...(live && { action: 'Stop', onAction: stop })} />
              : (
                <Composer draft={ui.draft} onDraft={ui.setDraft} plan={ui.mode === 'plan'} names={props.names} above={above} placeholder={live ? 'Add to this turn' : `Message ${props.title}`}
                  onSend={send} onStop={live ? () => { queued.stopped(); stop(); } : undefined} busy={attachments.uploading} attachments={attachments.items} onAttach={attachments.add} onDetach={attachments.remove} />
              )}
          </View>
        </KeyboardStickyView>
        <Held message={held} onClose={() => { setHeld(null); }} rpc={chat.rpc} own={agent === undefined} onDraft={ui.setDraft} onReverted={history.reset} />
      </View>
    </OpenWorkspace.Provider>
  );
}
