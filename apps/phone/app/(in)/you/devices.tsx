import { useCallback, useState } from 'react';
import { Share, View } from 'react-native';
import { detachPromise, account, timeAgo, useAsyncResource } from 'kinu';
import { Code } from '~/chat/Code';
import { Field } from '~/look/Field';
import { Empty, Group, Item, Loaded, Page, Toggle } from '~/look/Page';
import { Button, IconButton, useAct } from '~/look/Press';
import { Sheet } from '~/look/Sheet';
import { Text } from '~/look/Text';
import { usePalette } from '~/look/theme';

type Device = Awaited<ReturnType<typeof account.listDevices>>[number];

function seen({ connected, lastSeenAt }: Device): string {
  if (connected) return 'on';

  return lastSeenAt === null ? 'never on' : timeAgo(lastSeenAt);
}

export default function Devices() {
  const palette = usePalette();
  const { resource, reload } = useAsyncResource(useCallback(() => account.listDevices(), []));
  const [open, setOpen] = useState<Device | null>(null);
  const [name, setName] = useState('');
  const [command, setCommand] = useState<string | null>(null);
  const { act, busy, problem } = useAct();

  const change = <T,>(work: () => Promise<T>) => { act(async () => { await work(); setOpen(null); reload(); }); };

  return (
    <Page title="Devices" about="Agents can work on your own computers, as far as you let them." onRefresh={reload} right={<IconButton name="plus" label="Connect a computer" size={36} disabled={busy} onPress={() => { act(async () => { setCommand((await account.registerDevice()).installCommand); }); }} />}>
      <Loaded from={resource} retry={reload}>
        {(devices) => {
          const live = devices.filter(({ revokedAt }) => revokedAt === null);

          return live.length === 0 ? <Empty icon="machine" words="Connect a computer with one command, and your agents can use its files and tools." /> : (
            <Group>{live.map((device) => <Item key={device.id} icon="machine" iconColor={device.connected ? palette.success : palette.text3} title={device.label} about={[device.hostname, device.os].filter(Boolean).join(', ')} value={seen(device)} onPress={() => { setOpen(device); setName(device.label); }} />)}</Group>
          );
        }}
      </Loaded>
      <Sheet open={open !== null} onClose={() => { setOpen(null); }} title={open?.label}>
        {open !== null && (
          <View style={{ paddingBottom: 14, gap: 16 }}>
            <Toggle title="Whole computer" about="Off, commands run in a sandbox. On, they run as you, with everything you can reach." on={open.sandbox.tier === 'raw'} busy={busy} onChange={(on) => { change(() => account.setDeviceSandboxTier(open.id, on ? 'raw' : 'sandboxed')); }} />
            <View style={{ paddingHorizontal: 20, gap: 12 }}>
              <Field label="Name" value={name} onChangeText={setName} autoCorrect={false} />
              {name.trim() !== '' && name !== open.label && <Button look="primary" label="Rename" busy={busy} onPress={() => { change(() => account.renameDevice(open.id, name.trim())); }} />}
              {problem !== null && <Text kind="quiet" ink="danger">{problem}</Text>}
              <Button look="danger" size="large" label="Disconnect it" busy={busy} onPress={() => { change(() => account.revokeDevice(open.id)); }} />
            </View>
          </View>
        )}
      </Sheet>
      <Sheet open={command !== null} onClose={() => { setCommand(null); reload(); }} title="Connect a computer">
        <View style={{ paddingHorizontal: 20, paddingBottom: 14, gap: 14 }}>
          <Text kind="body" ink="text2">Run this in a terminal on that computer. It works once.</Text>
          {command !== null && <Code code={command} language="sh" />}
          <Button look="primary" size="large" label="Send it there" icon="share" onPress={() => { if (command !== null) detachPromise(() => Share.share({ message: command })); }} />
        </View>
      </Sheet>
    </Page>
  );
}
