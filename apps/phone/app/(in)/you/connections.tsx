import * as WebBrowser from 'expo-web-browser';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { account, countOf, useAsyncResource } from 'kinu';
import { Field } from '~/look/Field';
import { Empty, Group, Item, Loaded, Page } from '~/look/Page';
import { Button, IconButton, useAct } from '~/look/Press';
import { Sheet } from '~/look/Sheet';
import { Text } from '~/look/Text';
import { usePalette } from '~/look/theme';

const SAYS = { connected: 'Connected', failed: 'Not reachable', needs_sign_in: 'Needs you to sign in' } as const;

export default function Connections() {
  const palette = usePalette();
  const { resource, reload } = useAsyncResource(useCallback(() => account.listMcpServers(), []));
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const { act, busy, problem } = useAct();
  const server = resource.status === 'ready' ? resource.value.find(({ id }) => id === open) : undefined;

  const signIn = async (id: string) => {
    const { authUrl } = await account.beginMcpConnect(id, `phone-${String(Date.now())}`);

    await WebBrowser.openBrowserAsync(authUrl);
    reload();
  };

  return (
    <Page title="Connections" about="Services your agents can use for you." onRefresh={reload} right={<IconButton name="plus" label="Add a connection" size={36} onPress={() => { setAdding(true); }} />}>
      <Loaded from={resource} retry={reload}>
        {(servers) => (servers.length === 0
          ? <Empty icon="plugins" words="Add a service by its MCP address, and every workspace can use its tools." />
          : <Group>{servers.map((each) => <Item key={each.id} icon="plugins" iconColor={each.status === 'connected' ? palette.success : palette.warning} title={each.name} about={each.status === 'connected' ? countOf(each.toolsCount, 'tool') : each.error ?? SAYS[each.status]} onPress={() => { setOpen(each.id); }} />)}</Group>)}
      </Loaded>
      <Sheet open={adding} onClose={() => { setAdding(false); }} title="Add a connection">
        <View style={{ paddingHorizontal: 20, paddingBottom: 14, gap: 12 }}>
          <Field label="Name" value={name} onChangeText={setName} placeholder="Name" autoFocus />
          <Field label="Its MCP address" value={address} onChangeText={setAddress} placeholder="https://…/mcp" autoCapitalize="none" autoCorrect={false} keyboardType="url" />
          {problem !== null && <Text kind="quiet" ink="danger">{problem}</Text>}
          <Button look="primary" size="large" label="Connect" busy={busy} disabled={name.trim() === '' || address.trim() === ''} onPress={() => { act(async () => { const made = await account.addMcpServer({ name: name.trim(), serverUrl: address.trim() }); setAdding(false); setName(''); setAddress(''); reload();

 if (made.signIn) await signIn(made.id); }); }} />
        </View>
      </Sheet>
      <Sheet open={server !== undefined} onClose={() => { setOpen(null); }} title={server?.name}>
        {server !== undefined && (
          <View style={{ paddingHorizontal: 20, paddingBottom: 14, gap: 12 }}>
            <Text kind="quiet" ink="text3" selectable>{server.serverUrl}</Text>
            <Text kind="body" ink={server.status === 'connected' ? 'text2' : 'warning'}>{server.error ?? SAYS[server.status]}</Text>
            {problem !== null && <Text kind="quiet" ink="danger">{problem}</Text>}
            {server.signIn && server.status !== 'connected' && <Button look="primary" size="large" label="Sign in" busy={busy} onPress={() => { act(() => signIn(server.id)); }} />}
            <Button look="danger" label="Remove it" disabled={busy} onPress={() => { act(async () => { await account.removeMcpServer(server.id); setOpen(null); reload(); }); }} />
          </View>
        )}
      </Sheet>
    </Page>
  );
}
