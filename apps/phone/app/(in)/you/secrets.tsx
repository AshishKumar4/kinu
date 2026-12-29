import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { account, countOf, timeAgo, useAsyncResource, useWorkspaceRoster, workspaceDisplayTitle } from 'kinu';
import { Field } from '~/look/Field';
import { Empty, Group, Item, Loaded, Page, Toggle } from '~/look/Page';
import { Button, IconButton, useAct } from '~/look/Press';
import { Sheet } from '~/look/Sheet';
import { Text } from '~/look/Text';

/** Keys agents may use at the places they are meant for. Their values are written once and never shown again. */
export default function Secrets() {
  const { entries } = useWorkspaceRoster();
  const { resource, reload } = useAsyncResource(useCallback(() => account.listSecrets(), []));
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [value, setValue] = useState('');
  const [host, setHost] = useState('');
  const { act, busy, problem } = useAct();
  const secret = resource.status === 'ready' ? resource.value.find((each) => each.name === open) : undefined;

  return (
    <Page title="Secrets" about="Agents use them. Nobody can read them back." onRefresh={reload} right={<IconButton name="plus" label="Add a secret" size={36} onPress={() => { setAdding(true); }} />}>
      <Loaded from={resource} retry={reload}>
        {(secrets) => (secrets.length === 0
          ? <Empty icon="key" words="Add a key once, and choose which workspaces may use it." />
          : <Group>{secrets.map((each) => <Item key={each.name} icon="key" title={each.name} about={each.grants.length === 0 ? 'No workspace uses it' : `For ${each.grants.map(({ title }) => title).join(', ')}`} value={timeAgo(each.updatedAt)} onPress={() => { setOpen(each.name); }} />)}</Group>)}
      </Loaded>
      <Sheet open={adding} onClose={() => { setAdding(false); }} title="Add a secret">
        <View style={{ paddingHorizontal: 20, paddingBottom: 14, gap: 12 }}>
          <Field label="Name" value={name} onChangeText={setName} placeholder="STRIPE_KEY" autoCapitalize="characters" autoCorrect={false} autoFocus />
          <Field label="Value" value={value} onChangeText={setValue} placeholder="Value" secureTextEntry autoCapitalize="none" autoCorrect={false} />
          <Field label="The only site it may be sent to" value={host} onChangeText={setHost} placeholder="api.stripe.com" autoCapitalize="none" autoCorrect={false} keyboardType="url" />
          {problem !== null && <Text kind="quiet" ink="danger">{problem}</Text>}
          <Button look="primary" size="large" label="Keep it" busy={busy} disabled={name.trim() === '' || value === '' || host.trim() === ''} onPress={() => { act(async () => { await account.putSecrets([{ name: name.trim(), value, hosts: [host.trim()], position: { kind: 'authorization' } }], []); setAdding(false); setOpen(name.trim()); setName(''); setValue(''); setHost(''); reload(); }); }} />
        </View>
      </Sheet>
      <Sheet open={secret !== undefined && !adding} onClose={() => { setOpen(null); }} title={secret?.name}>
        {secret !== undefined && (
          <View style={{ paddingBottom: 14, gap: 12 }}>
            <Text kind="quiet" ink="text3" style={{ paddingHorizontal: 20 }}>{secret.hosts.length === 0 ? 'It is sent nowhere until you name a place for it on the website.' : `Sent only to ${secret.hosts.join(', ')}. ${countOf(secret.grants.length, 'workspace')} may use it.`}</Text>
            {entries.map((entry) => {
              const granted = secret.grants.some(({ workspace }) => workspace === entry.name);

              return <Toggle key={entry.name} title={workspaceDisplayTitle(entry)} on={granted} busy={busy} onChange={(on) => { act(async () => { await (on ? account.grantSecret(secret.name, entry.name, false) : account.revokeSecretGrant(secret.name, entry.name)); reload(); }); }} />;
            })}
            {problem !== null && <Text kind="quiet" ink="danger" style={{ paddingHorizontal: 20 }}>{problem}</Text>}
            <Button look="danger" label="Delete it" disabled={busy} style={{ marginHorizontal: 20 }} onPress={() => { act(async () => { await account.deleteSecret(secret.name); setOpen(null); reload(); }); }} />
          </View>
        )}
      </Sheet>
    </Page>
  );
}
