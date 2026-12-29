import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { account, lastValue, useAsyncResource, useWorkspaceRoster, type ShellApprovalMode } from 'kinu';
import { Field } from '~/look/Field';
import { Group, Item, Page, Toggle, Trouble } from '~/look/Page';
import { Button, useAct } from '~/look/Press';
import { Sheet } from '~/look/Sheet';
import { Text } from '~/look/Text';
import { SPACE } from '~/look/theme';
import { useWorkspace } from '~/workspace/Workspace';

const APPROVAL = [
  ['strict', 'Ask me first', 'It asks before a command that could do harm.'],
  ['allow_all', 'Never ask', 'Every command runs.'],
  ['deny_all', 'Refuse them', 'A command that would ask is refused.'],
] as const satisfies readonly (readonly [ShellApprovalMode, string, string])[];

export default function Settings() {
  const router = useRouter();
  const roster = useWorkspaceRoster();
  const { rpc, name, title, status, clearConversation, retryLoad } = useWorkspace();
  const approval = useAsyncResource(useCallback(async () => (await rpc('getShellApprovalMode', [])).mode, [rpc]));
  const learning = useAsyncResource(useCallback(() => rpc('getEvolutionConfig', []), [rpc]));
  const [named, setNamed] = useState<string | null>(null);
  const [soul, setSoul] = useState<string | null>(null);
  const [asking, setAsking] = useState<'clear' | 'remove' | null>(null);
  const { act, busy, problem } = useAct();
  const mode = lastValue(approval.resource);
  const learns = lastValue(learning.resource);

  const remove = () => {
    act(async () => {
      router.dismissTo('/');
      await account.removeWorkspace(name);
      roster.remove(name);
    });
  };

  return (
    <Page title="Settings" about={title}>
      {problem !== null && asking === null && <Trouble words={problem} />}
      <View style={{ paddingHorizontal: SPACE.edge - 4, gap: 8 }}>
        <Text kind="label" ink="text2" style={{ paddingHorizontal: 5 }}>Name</Text>
        <Field label="Name" value={named ?? title} onChangeText={setNamed} returnKeyType="done" />
        {named !== null && named.trim() !== '' && named !== title && <Button look="primary" label="Rename" busy={busy} onPress={() => { act(async () => { await rpc('setDisplayName', [named.trim()]); roster.refresh(); setNamed(null); }); }} style={{ alignSelf: 'flex-start' }} />}
      </View>
      <View style={{ paddingHorizontal: SPACE.edge - 4, gap: 8 }}>
        <Text kind="label" ink="text2" style={{ paddingHorizontal: 5 }}>Who it is and what it is for</Text>
        <Field label="Who it is and what it is for" kind="body" value={soul ?? status?.soul ?? ''} onChangeText={setSoul} multiline scrollEnabled={false} placeholder="What is this agent for?" style={{ minHeight: 110 }} />
        {soul !== null && soul !== status?.soul && <Button look="primary" label="Save" busy={busy} onPress={() => { act(async () => { await rpc('setSoul', [soul]); setSoul(null); retryLoad(); }); }} style={{ alignSelf: 'flex-start' }} />}
      </View>
      <Group title="Commands that could do harm">
        {APPROVAL.map(([value, label, about]) => <Item key={value} title={label} about={about} chosen={mode === value} onPress={() => { act(async () => { await rpc('setShellApprovalMode', [value]); approval.set(value); }); }} />)}
      </Group>
      {learns !== null && (
        <Group title="Getting better">
          <Toggle title="Learn from its work" about="It keeps what worked, for next time." on={learns.learning} busy={busy} onChange={(on) => { act(async () => { learning.set(await rpc('setEvolutionConfig', [{ learning: on }])); }); }} />
          <Toggle title="Make its own tools" about="It writes tools for work it repeats." on={learns.crafting} busy={busy} onChange={(on) => { act(async () => { learning.set(await rpc('setEvolutionConfig', [{ crafting: on }])); }); }} />
          <Toggle title="Second opinion" about="Another model reads along and speaks up when something looks wrong." on={learns.advisorEnabled} busy={busy} onChange={(on) => { act(async () => { learning.set(await rpc('setEvolutionConfig', [{ advisorEnabled: on }])); }); }} />
        </Group>
      )}
      <Group>
        <Item icon="retry" title="Clear this chat" danger onPress={() => { setAsking('clear'); }} />
        <Item icon="trash" title="Delete this workspace" danger onPress={() => { setAsking('remove'); }} />
      </Group>
      <Sheet open={asking !== null} onClose={() => { setAsking(null); }} title={asking === 'remove' ? `Delete ${title}?` : 'Clear this chat?'}>
        <View style={{ paddingHorizontal: 20, paddingBottom: 14, gap: 16 }}>
          <Text kind="body" ink="text2">{asking === 'remove' ? 'Its chats, files, apps and memory go with it. Nobody can bring them back.' : 'Every message in the main chat goes. Files, memory and other agents stay.'}</Text>
          {problem !== null && <Text kind="quiet" ink="danger">{problem}</Text>}
          <Button look="danger" size="large" label={asking === 'remove' ? 'Delete it for good' : 'Clear it'} busy={busy} onPress={() => { if (asking === 'remove') remove(); else act(async () => { await clearConversation(); setAsking(null); }); }} />
        </View>
      </Sheet>
    </Page>
  );
}
