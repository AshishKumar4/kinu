import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { detachPromise, isPlaceholderMission, turnFailureFacts, type useChatOwner, type usePendingAttachments, type useQueuedSends, type useSteerActions } from 'kinu';
import { Bar } from '~/look/Bar';
import { Ears } from '~/look/Ears';
import { useBreath } from '~/look/motion';
import { Button, IconButton, Press } from '~/look/Press';
import { Text } from '~/look/Text';
import { hueOf, SPACE, usePalette } from '~/look/theme';

export type Chat = ReturnType<typeof useChatOwner>['chat'];

/** How full the agent's context is, as a small arc beside its name. */
function Reach({ share }: { share: number }) {
  return (
    <View accessibilityLabel={`Context ${String(Math.round(share * 100))} percent full`} style={{ width: 27 }}><Bar share={share} thin /></View>
  );
}

/** One quiet line about the chat, above the box: what waits, what failed, what to do about it. */
export function Say({ text, tone = 'text2', action, onAction }: { text: string; tone?: 'text2' | 'danger' | 'warning'; action?: string; onAction?: () => void }) {
  const palette = usePalette();

  return (
    <Animated.View entering={FadeIn.duration(160)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40, paddingLeft: 15, paddingRight: 6, borderRadius: 19, borderCurve: 'continuous', backgroundColor: palette.overlay, borderWidth: 0.67, borderColor: palette.border }}>
      <Text kind="quiet" ink={tone} numberOfLines={2} style={{ flex: 1, paddingVertical: 8 }}>{text}</Text>
      {action !== undefined && <Button look="quiet" label={action} onPress={onAction} style={{ height: 34, paddingHorizontal: 11 }} />}
    </Animated.View>
  );
}

export function Skeleton() {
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

/** A chat nobody has written in yet: whose it is, and what it is for. */
export function Unwritten({ chat, title }: { chat: Chat; title: string }) {
  const mission = chat.actorSnapshot?.mission.trim() ?? '';

  return (
    <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 34, gap: 8 }}>
      <Text kind="title">{title}</Text>
      <Text kind="body" ink="text2">{mission === '' || isPlaceholderMission(mission) ? 'Say what you want done.' : mission}</Text>
    </View>
  );
}

/** The chat's head, beside the island: whose it is and what it does now, the model it asks, how full its mind is. */
export function Head({ workspace, title, chat, wide, fill, onMore }: { workspace: string; title: string; chat: Chat; wide: boolean; fill?: number | null; onMore: () => void }) {
  const palette = usePalette();
  const router = useRouter();
  const live = chat.liveness.kind === 'live';
  const breath = useBreath(live);
  const rests = chat.connectionStatus === 'connected' ? 'ready' : 'saved copy';

  return (
    <Ears glow={hueOf(palette, workspace)} wide={wide}
      left={(
        <>
          <IconButton name="back" label="Back" size={32} color={palette.text} style={{ marginLeft: -9 }} onPress={() => { router.back(); }} />
          <Press onPress={onMore} accessibilityLabel={`${title}, open its parts`} style={{ flexShrink: 1 }}>
            <Text kind="label" numberOfLines={1} maxFontSizeMultiplier={1.15} style={{ fontSize: 14.5 }}>{title}</Text>
            <Animated.View style={breath}><Text kind="meta" ink={live ? 'accentFg' : 'text3'} numberOfLines={1} maxFontSizeMultiplier={1.15} style={{ fontSize: 11.5, lineHeight: 14 }}>{live ? 'working' : rests}</Text></Animated.View>
          </Press>
        </>
      )}
      right={(
        <Press onPress={onMore} accessibilityLabel="Model and context" style={{ alignItems: 'flex-end', gap: 5, flexShrink: 1 }}>
          <Text kind="meta" ink="text2" numberOfLines={1} maxFontSizeMultiplier={1.15} style={{ fontSize: 12, fontWeight: '500' }}>{chat.actorSnapshot?.model.model.split('/').at(-1) ?? ''}</Text>
          {fill != null && <Reach share={fill} />}
        </Press>
      )} />
  );
}

/** What the chat itself has to say: it cannot be reached, a turn failed, or it waits on somebody. */
function ChatSays({ chat }: { chat: Chat }) {
  const router = useRouter();
  const failed = chat.chatError === null ? null : turnFailureFacts(chat.chatError.body);

  return (
    <>
      {chat.terminalClose != null && <Say tone="danger" text="This chat cannot be reached from here any more." action="Leave" onAction={() => { router.back(); }} />}
      {chat.error !== null && <Say tone="warning" text={`${chat.error.title}. ${chat.error.detail}`} {...(chat.error.retry !== null && { action: chat.error.retry, onAction: chat.retryLoad })} />}
      {failed !== null && <Say tone="danger" text={failed.provider === null ? failed.words : `${failed.provider}: ${failed.words}`} action="Try again" onAction={() => { chat.clearChatError(); chat.retryLastMessage(); }} />}
      {chat.liveness.kind === 'stranded' && <Say tone="warning" text="The agent stopped partway through." action="Continue" onAction={() => { detachPromise(chat.recoverTurn); }} />}
      {chat.providerWait !== null && <Say text={`Waiting for ${chat.providerWait.provider}`} />}
    </>
  );
}

/** Everything said above the message box, the newest nearest it. */
export function Above({ chat, refusal, notice, queued, children }: {
  chat: Chat; refusal: ReturnType<typeof usePendingAttachments>['refusal']; notice: ReturnType<typeof useSteerActions>['notice']; queued: ReturnType<typeof useQueuedSends>; children: ReactNode;
}) {
  return (
    <>
      <ChatSays chat={chat} />
      {refusal !== null && <Say tone="danger" text={refusal} />}
      {notice !== null && notice.tone !== 'progress' && notice.text !== undefined && <Say tone={notice.tone === 'danger' ? 'danger' : 'text2'} text={notice.text} />}
      {queued.notices.map((each) => <Say key={each.id} text={each.text ?? ''} action="Edit" onAction={queued.stopped} />)}
      {children}
    </>
  );
}
