import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { mail, timeAgo, useAsyncResource, type MailThreadSummary, type MailView } from 'kinu';
import { Field, Search } from '~/look/Field';
import { Icon } from '~/look/Icon';
import { Choices, Empty, Loaded, Page } from '~/look/Page';
import { Button, IconButton, Press, useAct } from '~/look/Press';
import { Text } from '~/look/Text';
import { clear, hueOf, SPACE, usePalette } from '~/look/theme';

const VIEWS = [['all', 'Inbox'], ['important', 'Important'], ['sent', 'Sent'], ['drafts', 'Drafts'], ['trash', 'Trash']] as const satisfies readonly (readonly [MailView, string])[];

function Thread({ thread, onOpen }: { thread: MailThreadSummary; onOpen: () => void }) {
  const palette = usePalette();
  const who = thread.from.map(({ name, address }) => name ?? address.split('@')[0] ?? address).join(', ');
  const hue = hueOf(palette, thread.sender.address);

  return (
    <Press look="row" onPress={onOpen} accessibilityLabel={`${thread.unread ? 'Unread. ' : ''}${who}. ${thread.subject}`} style={{ flexDirection: 'row', gap: 13, paddingHorizontal: SPACE.edge, paddingVertical: 11 }}>
      <View style={{ width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: clear(hue, 0.17) }}><Text allowFontScaling={false} style={{ color: hue, fontSize: 17, fontWeight: '700' }}>{(who.charAt(0) || '?').toUpperCase()}</Text></View>
      <View style={{ flex: 1, gap: 1.5 }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
          <Text kind="row" numberOfLines={1} style={{ flex: 1, fontWeight: thread.unread ? '700' : '500' }}>{who}{thread.count > 1 && <Text kind="meta" ink="text3">{`  ${String(thread.count)}`}</Text>}</Text>
          <Text kind="meta" ink={thread.unread ? 'accentFg' : 'text3'} tabular>{timeAgo(thread.at)}</Text>
        </View>
        <Text kind="body" numberOfLines={1} ink={thread.unread ? 'text' : 'text2'}>{thread.subject === '' ? 'No subject' : thread.subject}</Text>
        <Text kind="quiet" ink="text3" numberOfLines={1}>{thread.snippet}</Text>
      </View>
      {thread.unread && <View style={{ width: 8, height: 8, borderRadius: 4, marginTop: 7, backgroundColor: palette.accent }} />}
      {thread.attachments && !thread.unread && <Icon name="attach" size={13} color={palette.text3} />}
    </Press>
  );
}

/** An account without an address chooses one here. */
function Choose({ domain, onMade }: { domain: string; onMade: () => void }) {
  const [name, setName] = useState('');
  const { act, busy, problem } = useAct();

  return (
    <View style={{ paddingHorizontal: SPACE.edge, gap: 14 }}>
      <Text kind="chat" ink="text2">Your agents can have mail of their own. Choose the name in your address.</Text>
      <Field label="Name in your address" value={name} onChangeText={setName} placeholder="yourname" autoCapitalize="none" autoCorrect={false} returnKeyType="done" />
      <Text kind="quiet" ink="text3">{`${name === '' ? 'yourname' : name.trim().toLowerCase()}@${domain}`}</Text>
      {problem !== null && <Text kind="quiet" ink="danger">{problem}</Text>}
      <Button look="primary" size="large" label="Use this address" busy={busy} disabled={name.trim() === ''}
        onPress={() => {
          act(async () => {
            const { available, refusal } = await mail.checkMailUsername(name.trim());

            if (!available) throw new Error(refusal === 'taken' ? 'Somebody already has that name.' : 'That name cannot be used.');
            await mail.createMailAddress(name.trim());
            onMade();
          });
        }} />
    </View>
  );
}

export default function Mail() {
  const router = useRouter();
  const [view, setView] = useState<MailView>('all');
  const [find, setFind] = useState('');
  const boxes = useAsyncResource(useCallback(() => mail.readMailBoxes(), []));
  const { resource, reload } = useAsyncResource(useCallback(() => mail.listMailThreads({ view, limit: 60, ...(find.trim() !== '' && { query: find.trim() }) }), [view, find]));
  const box = boxes.resource.status === 'ready' ? boxes.resource.value : null;
  const without = box !== null && box.address === null;

  return (
    <Page title="Mail" back={false} about={box?.address ?? undefined} onRefresh={() => { boxes.reload(); reload(); }} right={without ? null : <IconButton name="write" label="Write a mail" size={36} onPress={() => { router.push('/mail/write'); }} />}>
      {box !== null && !box.enabled && <Empty icon="mail" words="Mail is not set up on this Kinu." />}
      {without && box.enabled && box.canCreate && box.domain !== null && <Choose domain={box.domain} onMade={boxes.reload} />}
      {without && box.enabled && (!box.canCreate || box.domain === null) && <Empty icon="mail" words="This account has no address yet." />}
      {box !== null && box.enabled && !without && (
        <>
          <Search label="Search mail" value={find} onChange={setFind} />
          <Choices value={view} onChange={setView} options={VIEWS.map(([value, label]) => ({ value, label, ...(value === 'all' && resource.status === 'ready' && { count: resource.value.unread }) }))} />
          <Loaded from={resource} retry={reload}>
            {({ threads }) => (threads.length === 0 ? <Empty icon="mail" words={find === '' ? 'Nothing here.' : 'No mail by those words.'} /> : <View>{threads.map((thread) => <Thread key={thread.id} thread={thread} onOpen={() => { router.push({ pathname: '/mail/[thread]', params: { thread: thread.id } }); }} />)}</View>)}
          </Loaded>
        </>
      )}
      {boxes.resource.status !== 'ready' && <Loaded from={boxes.resource} retry={boxes.reload}>{() => null}</Loaded>}
    </Page>
  );
}
