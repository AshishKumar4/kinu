import { useRouter } from 'expo-router';
import { useCallback, type ReactNode } from 'react';
import { ScrollView } from 'react-native';
import { countOf, lastValue, PLANE, taskSettled, useAsyncResource, useReloadWhenMoved } from 'kinu';
import { Face } from '~/look/Face';
import { Icon } from '~/look/Icon';
import { Press } from '~/look/Press';
import { Text } from '~/look/Text';
import { clear, usePalette } from '~/look/theme';
import { useWorkspace } from './Workspace';

function Chip({ label, onPress, children }: { label: string; onPress: () => void; children: ReactNode }) {
  const palette = usePalette();

  return <Press onPress={onPress} accessibilityLabel={label} style={{ height: 36, paddingHorizontal: 13, borderRadius: 18, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: palette.overlay, borderWidth: 0.67, borderColor: clear(palette.text, 0.12) }}>{children}</Press>;
}

/** What goes on beside a workspace's chat: how far its tasks are, what it changed, which agents are done. */
export function Beside() {
  const palette = usePalette();
  const router = useRouter();
  const { rpc, name, readMoves, changesMoved, workspaceAgents } = useWorkspace();
  const work = useAsyncResource(useCallback(() => rpc('listWorkspaceWork', []), [rpc]));
  const changes = useAsyncResource(useCallback(() => rpc('getExecutorChangeCount', [PLANE]), [rpc]));

  useReloadWhenMoved(readMoves.listWorkspaceWork ?? 0, work.reload);
  useReloadWhenMoved(changesMoved, changes.reload);

  const read = lastValue(work.resource);
  const tasks = [...(read?.plans ?? []), ...(read?.tasks ?? [])].flatMap(({ tasks: trees }) => trees).flatMap((tree) => (tree.subtasks.length > 0 ? tree.subtasks : [tree]));
  const done = tasks.filter(({ status }) => taskSettled(status)).length;
  const now = tasks.find(({ status }) => status === 'active');
  const files = lastValue(changes.resource)?.files ?? 0;
  const ended = (workspaceAgents ?? []).filter(({ activity, category }) => activity === 'done' && category !== 'main');
  const open = (part: string) => () => { router.push(`/w/${encodeURIComponent(name)}/${part}`); };

  if (done === tasks.length && files === 0 && ended.length === 0) return null;

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ marginHorizontal: -10 }} contentContainerStyle={{ gap: 7, paddingHorizontal: 10 }}>
      {done < tasks.length && (
        <Chip label={`${String(done)} of ${String(tasks.length)} tasks done`} onPress={open('work')}>
          <Icon name="tasks" size={13} color={palette.warning} /><Text kind="label" tabular>{`${String(done)}/${String(tasks.length)}`}</Text>
          {now !== undefined && <Text kind="quiet" ink="text2" numberOfLines={1} style={{ maxWidth: 200 }}>{now.title}</Text>}
        </Chip>
      )}
      {files > 0 && <Chip label={`${countOf(files, 'file')} changed`} onPress={open('changes')}><Icon name="changes" size={13} color={palette.success} /><Text kind="label">{countOf(files, 'file')}</Text></Chip>}
      {ended.length > 0 && <Chip label={`${countOf(ended.length, 'agent')} done`} onPress={open('agents')}>{ended.slice(0, 3).map((agent) => <Face key={agent.key} agent={agent} size={22} />)}<Text kind="label" ink="text2">done</Text></Chip>}
    </ScrollView>
  );
}
