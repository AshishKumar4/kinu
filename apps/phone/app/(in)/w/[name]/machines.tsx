import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { lastValue, serverUrl, useAsyncResource, workspaceRoute, type ExecutorInfo } from 'kinu';
import { bytes } from '~/look/format';
import { Choices, Group, Item, Page, Trouble } from '~/look/Page';
import { Button, useAct } from '~/look/Press';
import { Sheet } from '~/look/Sheet';
import { Text } from '~/look/Text';
import { SPACE, usePalette } from '~/look/theme';
import { useWorkspace } from '~/workspace/Workspace';

const KIND: ReadonlyMap<string, string> = new Map([['workspace', 'Workspace'], ['computer', 'Cloud computer']]);

function stateOf({ active, available }: ExecutorInfo): string {
  if (active) return 'on';

  return available ? 'ready' : 'off';
}

function titleOf(machine: ExecutorInfo): string {
  return machine.label ?? KIND.get(machine.name) ?? machine.name;
}

export default function Machines() {
  const palette = usePalette();
  const router = useRouter();
  const { rpc, name, executors } = useWorkspace();
  const size = useAsyncResource(useCallback(() => rpc('getComputerSize', []), [rpc]));
  const sessions = useAsyncResource(useCallback(() => rpc('listComputerSessions', []), [rpc]));
  const [shown, setShown] = useState<ExecutorInfo | null>(null);
  const { act, busy, problem } = useAct();
  const chosen = lastValue(size.resource);

  return (
    <Page title="Machines" about="Where this workspace does its work." onRefresh={() => { size.reload(); sessions.reload(); }}>
      {problem !== null && <Trouble words={problem} />}
      <Group>
        {executors.map((machine) => (
          <Item key={machine.name} icon={machine.kind === 'workspace' ? 'folder' : 'machine'} iconColor={machine.active ? palette.success : palette.text3} title={titleOf(machine)}
            about={machine.available ? null : machine.reason ?? null} value={stateOf(machine)} onPress={() => { setShown(machine); }} />
        ))}
      </Group>
      {chosen !== null && (
        <View style={{ gap: 8 }}>
          <Text kind="label" ink="text2" style={{ paddingHorizontal: SPACE.edge + 1 }}>Size of its cloud computer</Text>
          <Choices value={chosen.chosen ?? 'account'} onChange={(next) => { act(async () => { await rpc('resizeComputer', [next === 'account' ? null : next]); size.reload(); }); }}
            options={[{ value: 'account' as const, label: 'As my account' }, { value: 'small' as const, label: 'Small' }, { value: 'medium' as const, label: 'Medium' }, { value: 'large' as const, label: 'Large' }]} />
          {chosen.startRefused !== null && <Text kind="quiet" ink="warning" style={{ paddingHorizontal: SPACE.edge + 1 }}>{chosen.startRefused}</Text>}
          {chosen.stalled !== null && <Button label="Stop the stuck computer" look="danger" busy={busy} onPress={() => { act(async () => { await rpc('stopStalledComputer', []); size.reload(); }); }} style={{ alignSelf: 'flex-start', marginHorizontal: SPACE.edge - 4 }} />}
        </View>
      )}
      {(lastValue(sessions.resource) ?? []).length > 0 && (
        <Group title="Terminals open on it">
          {(lastValue(sessions.resource) ?? []).map((session) => <Item key={session.id} icon="run" title={session.name} about={session.running ?? session.last?.command ?? null} value={session.needsInput ? 'asks' : session.running && 'running'} />)}
        </Group>
      )}
      <Group note="On Kinu's own page, inside this app."><Item icon="link" title="Its screen and terminals" onPress={() => { router.push({ pathname: '/shared', params: { url: serverUrl(workspaceRoute(name)), title: 'Machines' } }); }} /></Group>
      <Sheet open={shown !== null} onClose={() => { setShown(null); }} title={shown === null ? undefined : titleOf(shown)}>
        {shown !== null && (
          <View style={{ paddingHorizontal: 20, paddingBottom: 14, gap: 10 }}>
            <Text kind="body" ink="text2">{shown.reason ?? (shown.active ? 'It is on.' : 'It starts when an agent needs it.')}</Text>
            {shown.resourceLimits?.memBytes !== undefined && <Text kind="quiet" ink="text3" tabular>{`${bytes(shown.resourceLimits.memBytes)} of memory`}</Text>}
            {(shown.mounts ?? []).map((mount) => <Text key={mount} kind="mono" ink="text3">{mount}</Text>)}
          </View>
        )}
      </Sheet>
    </Page>
  );
}
