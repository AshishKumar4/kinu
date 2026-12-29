import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { detachPromise, taskSettled, taskTreePhase, timeAgo, useAsyncResource, useReloadWhenMoved, type AgentTaskTree, type ListedBackgroundJob, type TriggerView } from 'kinu';
import { Icon, type IconName } from '~/look/Icon';
import { Empty, Group, Item, Loaded, Page, Trouble } from '~/look/Page';
import { IconButton, useAct } from '~/look/Press';
import { Sheet, SheetRow } from '~/look/Sheet';
import { Text } from '~/look/Text';
import { usePalette } from '~/look/theme';
import { useWorkspace } from '~/workspace/Workspace';

const PLAN_SAYS = { pending: 'Waits on you', approved: 'Approved', changes_requested: 'Being revised', dismissed: 'Put aside', superseded: 'Replaced' } as const;

const JOB_ICON = { running: 'run', serving: 'run', completed: 'done', failed: 'failed', cancelled: 'stop' } as const satisfies Record<ListedBackgroundJob['status'], IconName>;

function Tasks({ trees }: { trees: readonly AgentTaskTree[] }) {
  const palette = usePalette();
  const mark = (settled: boolean, active: boolean) => (active ? <Icon name="activity" size={15} color={palette.accent} /> : <Icon name={settled ? 'done' : 'clock'} size={15} color={settled ? palette.success : palette.text3} />);

  return (
    <View style={{ paddingHorizontal: 15, paddingVertical: 11, gap: 11 }}>
      {trees.map((tree) => (
        <View key={tree.id} style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', gap: 10 }}><View style={{ paddingTop: 3 }}>{mark(taskSettled(tree.status), taskTreePhase(tree) === 'running')}</View><Text kind="body" ink={taskSettled(tree.status) ? 'text3' : 'text'} style={{ flex: 1 }}>{tree.title}</Text></View>
          {tree.subtasks.map((task) => <View key={task.id} style={{ flexDirection: 'row', gap: 10, paddingLeft: 25 }}><View style={{ paddingTop: 2 }}>{mark(taskSettled(task.status), task.status === 'active')}</View><Text kind="quiet" ink={taskSettled(task.status) ? 'text3' : 'text2'} style={{ flex: 1 }}>{task.title}</Text></View>)}
        </View>
      ))}
    </View>
  );
}

/** What a job has written so far. */
function written(job: ListedBackgroundJob): string {
  return (job.output?.chunks ?? []).map(({ text }) => text).join('');
}

function when(trigger: TriggerView): string {
  if (trigger.next_fire_at !== null) return `Next ${new Date(trigger.next_fire_at).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}`;

  return trigger.last_fire_at === null ? 'Has not run yet' : `Last ran ${timeAgo(trigger.last_fire_at)}`;
}

/** What is planned, what runs, and what this workspace does by itself. */
export default function Work() {
  const router = useRouter();
  const space = useWorkspace();
  const { rpc, name, backgroundJobs, refreshBackgroundJobs, readMoves } = space;
  const { resource, reload } = useAsyncResource(useCallback(() => rpc('listWorkspaceWork', []), [rpc]));
  const watches = useAsyncResource(useCallback(() => rpc('listTriggers', []), [rpc]));
  const { act, busy, problem } = useAct();
  const [job, setJob] = useState<ListedBackgroundJob | null>(null);
  const [watch, setWatch] = useState<TriggerView | null>(null);

  useReloadWhenMoved(readMoves.listWorkspaceWork ?? 0, reload);
  const running = backgroundJobs.filter(({ status }) => status === 'running' || status === 'serving');
  const ended = backgroundJobs.filter((each) => !running.includes(each)).slice(0, 8);
  const armed = watches.resource.status === 'ready' ? watches.resource.value.triggers.filter(({ state }) => state === 'active') : [];
  const row = (each: ListedBackgroundJob) => <Item key={each.id} icon={JOB_ICON[each.status]} title={each.label ?? each.kind} about={each.error ?? written(each).trim().split('\n').at(-1) ?? null} value={each.status === 'serving' ? 'on' : timeAgo(each.settledAt ?? each.createdAt)} onPress={() => { setJob(each); }} />;

  return (
    <Page title="Work" onRefresh={() => { reload(); watches.reload(); detachPromise(refreshBackgroundJobs); }}>
      {problem !== null && <Trouble words={problem} />}
      {running.length > 0 && <Group title="Running now">{running.map(row)}</Group>}
      <Loaded from={resource} retry={reload}>
        {({ plans, tasks }) => (
          <>
            {plans.length > 0 && (
              <Group title="Plans">
                {plans.map(({ owner, plan, tasks: steps }) => (
                  <View key={`${owner.name}-${plan.id}-${String(plan.revision)}`}>
                    <Item icon="plan" title={plan.content.replace(/^[\s#]+/u, '').split('\n')[0] ?? 'Plan'} about={`${owner.title}  ·  ${plan.status in PLAN_SAYS ? PLAN_SAYS[plan.status] : plan.status}`} onPress={() => { router.push({ pathname: '/w/[name]/plan', params: { name, owner: owner.name, id: plan.id, revision: String(plan.revision) } }); }} />
                    {steps.length > 0 && <Tasks trees={steps} />}
                  </View>
                ))}
              </Group>
            )}
            {tasks.map(({ owner, tasks: list }) => list.length > 0 && <Group key={owner.actorId} title={owner.title}><Tasks trees={list} /></Group>)}
            {plans.length === 0 && tasks.length === 0 && running.length === 0 && ended.length === 0 && armed.length === 0 && <Empty icon="tasks" words="Plans, tasks and scheduled work show here as agents make them." />}
          </>
        )}
      </Loaded>
      {armed.length > 0 && <Group title="By itself">{armed.map((each) => <Item key={each.id} icon="clock" title={typeof each.spec['label'] === 'string' && each.spec['label'] !== '' ? each.spec['label'] : each.kind} about={when(each)} trail={<IconButton name="more" label="What to do with it" size={34} onPress={() => { setWatch(each); }} />} />)}</Group>}
      {ended.length > 0 && <Group title="Finished">{ended.map(row)}</Group>}
      <Sheet open={job !== null} onClose={() => { setJob(null); }} title={job?.label ?? job?.kind}>
        <View style={{ paddingHorizontal: 20, gap: 12, paddingBottom: 8 }}>
          {job !== null && written(job) !== '' && <Text kind="mono" ink="text2" selectable>{written(job).slice(-4000)}</Text>}
          {job?.error != null && <Text kind="body" ink="danger" selectable>{job.error}</Text>}
          {job?.result != null && job.output === undefined && <Text kind="mono" ink="text2" selectable>{job.result.slice(0, 4000)}</Text>}
        </View>
        {(job?.status === 'running' || job?.status === 'serving') && <SheetRow icon="stop" label="Stop it" danger onPress={() => { act(async () => { if (!busy) await rpc('cancelBackgroundJob', [job.id]); setJob(null); await refreshBackgroundJobs(); }); }} />}
      </Sheet>
      <Sheet open={watch !== null} onClose={() => { setWatch(null); }} title="Stop doing this by itself?">
        <SheetRow icon="trash" label="Stop it for good" danger onPress={() => { act(async () => { if (watch !== null) await rpc('cancelTrigger', [watch.id, 'owner']); setWatch(null); watches.reload(); }); }} />
      </Sheet>
    </Page>
  );
}
