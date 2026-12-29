import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { detachPromise, mail, timeAgo, useAsyncResource, useWorkspaceRoster, workspaceDisplayTitle, type MailMessageView } from 'kinu';
import { Markdown } from '~/chat/Markdown';
import { bytes } from '~/look/format';
import { Icon } from '~/look/Icon';
import { Loaded, Page, Trouble } from '~/look/Page';
import { Button, IconButton, useAct } from '~/look/Press';
import { Sheet, SheetRow } from '~/look/Sheet';
import { Text } from '~/look/Text';
import { SPACE, usePalette } from '~/look/theme';

const SAYS = { draft: 'Draft', queued: 'Sending', sent: null, failed: 'Not sent' } as const;

function Message({ message }: { message: MailMessageView }) {
  const palette = usePalette();
  const state = message.sendState === null ? null : SAYS[message.sendState];

  return (
    <View style={{ paddingHorizontal: SPACE.edge, gap: 9 }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
        <Text kind="row" numberOfLines={1} style={{ flex: 1 }}>{message.direction === 'out' ? 'You' : message.from.name ?? message.from.address}</Text>
        {state !== null && <Text kind="meta" ink={state === 'Not sent' ? 'danger' : 'warning'}>{state}</Text>}
        <Text kind="meta" ink="text3" tabular>{timeAgo(message.at)}</Text>
      </View>
      <Text kind="meta" ink="text3" numberOfLines={1}>{`to ${message.to.map(({ name, address }) => name ?? address).join(', ')}`}{message.writtenBy !== null && `  ·  written by ${message.writtenBy}`}</Text>
      {message.direction === 'in' && !message.verified && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Icon name="warning" size={12} color={palette.warning} /><Text kind="meta" ink="warning">Kinu could not confirm who sent this.</Text></View>}
      <Markdown text={message.text} />
      {message.attachments.map(({ id, filename, size }) => <View key={id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Icon name="attach" size={13} color={palette.text2} /><Text kind="quiet" numberOfLines={1} style={{ flex: 1 }}>{filename}</Text><Text kind="meta" ink="text3" tabular>{bytes(size)}</Text></View>)}
    </View>
  );
}

export default function Thread() {
  const { thread: id } = useLocalSearchParams<{ thread: string }>();
  const palette = usePalette();
  const router = useRouter();
  const { entries } = useWorkspaceRoster();
  const { resource, reload } = useAsyncResource(useCallback(() => mail.readMailThread(id), [id]));
  const [handing, setHanding] = useState(false);
  const { act, busy, problem } = useAct();
  const thread = resource.status === 'ready' ? resource.value.thread : null;
  const last = resource.status === 'ready' ? resource.value.messages.at(-1) : undefined;
  const unread = thread?.unread === true;

  useEffect(() => { if (unread) detachPromise(() => mail.updateMailThread(id, { read: true })); }, [id, unread]);

  const trash = () => { act(async () => { await mail.updateMailThread(id, { trashed: thread?.trashedAt == null }); router.back(); }); };

  return (
    <Page title={thread === null ? 'Mail' : thread.subject || 'No subject'} right={<IconButton name="trash" label={thread?.trashedAt == null ? 'Move to trash' : 'Take out of trash'} size={36} disabled={busy} onPress={trash} />}>
      {problem !== null && !handing && <Trouble words={problem} />}
      <Loaded from={resource} retry={reload}>{({ messages }) => messages.map((message, at) => <View key={message.id} style={{ gap: 24 }}>{at > 0 && <View style={{ height: 0.67, marginHorizontal: SPACE.edge, backgroundColor: palette.dash }} />}<Message message={message} /></View>)}</Loaded>
      {thread !== null && last !== undefined && (
        <View style={{ flexDirection: 'row', gap: 9, paddingHorizontal: SPACE.edge }}>
          <Button look="primary" size="large" label="Reply" icon="reply" style={{ flex: 1 }} onPress={() => { router.push({ pathname: '/mail/write', params: { thread: id, path: thread.path, reply: last.id, subject: thread.subject, to: (last.direction === 'in' ? [last.from] : last.to).map(({ address }) => address).join(', ') } }); }} />
          <Button size="large" label="Hand over" icon="agents" style={{ flex: 1 }} onPress={() => { setHanding(true); }} />
        </View>
      )}
      <Sheet open={handing} onClose={() => { setHanding(false); }} title="Who should take it?">
        {problem !== null && <Text kind="quiet" ink="danger" style={{ paddingHorizontal: 20 }}>{problem}</Text>}
        {entries.map((entry) => <SheetRow key={entry.name} icon="agents" label={workspaceDisplayTitle(entry)} onPress={() => { act(async () => { await mail.handMailThread({ workspace: entry.name, title: workspaceDisplayTitle(entry) }, id); setHanding(false); router.push({ pathname: '/w/[name]', params: { name: entry.name } }); }); }} />)}
      </Sheet>
    </Page>
  );
}
