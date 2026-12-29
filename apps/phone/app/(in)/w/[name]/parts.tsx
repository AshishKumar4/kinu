import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { detachPromise, account, countOf, lastValue, useAsyncResource, type ReasoningEffort } from 'kinu';
import { Icon, type IconName } from '~/look/Icon';
import { Choices, Group, Item } from '~/look/Page';
import { Press } from '~/look/Press';
import { DETAILS, detailSetting } from '~/look/settings';
import { Text } from '~/look/Text';
import { WorkspaceTile } from '~/look/Tile';
import { SPACE, usePalette } from '~/look/theme';
import { useWorkspace } from '~/workspace/Workspace';

function Part({ icon, label, count, tint, href, urgent = false }: { icon: IconName; label: string; count?: string; tint: string; href: Href; urgent?: boolean }) {
  const palette = usePalette();
  const router = useRouter();

  return (
    <Press onPress={() => { router.dismiss(); router.push(href); }} accessibilityLabel={count === undefined ? label : `${label}, ${count}`} style={{ width: '31.6%', aspectRatio: 1.16, borderRadius: 20, borderCurve: 'continuous', padding: 13, justifyContent: 'space-between', backgroundColor: palette.fill }}>
      <Icon name={icon} size={20} color={tint} />
      <View><Text kind="label" numberOfLines={1} style={{ fontSize: 14 }}>{label}</Text><Text kind="meta" ink={urgent ? 'warning' : 'text3'} numberOfLines={1} tabular>{count ?? ' '}</Text></View>
    </Press>
  );
}

/** A count worth saying. */
function some(amount: number, what = ''): string | undefined {
  return amount > 0 ? `${String(amount)} ${what}`.trim() : undefined;
}

/** What a workspace holds, each with what is new in it. */
function Holds() {
  const palette = usePalette();
  const space = useWorkspace();
  const { rpc, name } = space;
  const changes = useAsyncResource(useCallback(() => rpc('getExecutorChangeCount', ['workspace']), [rpc]));
  const agents = (space.workspaceAgents ?? []).filter(({ category }) => category !== 'main');
  const busy = agents.filter(({ activity }) => activity === 'working').length;
  const jobs = space.backgroundJobs.filter(({ status }) => status === 'running').length;
  const machines = space.executors.filter(({ active }) => active).length;
  const changed = lastValue(changes.resource)?.files ?? 0;
  const at = (screen: string): Href => `/w/${encodeURIComponent(name)}/${screen}`;

  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 9, paddingHorizontal: SPACE.edge - 4 }}>
      <Part icon="agents" label="Agents" tint={palette.accent} href={at('agents')} count={busy > 0 ? `${String(busy)} working` : some(agents.length)} />
      <Part icon="folder" label="Files" tint={palette.info} href={at('files')} />
      <Part icon="app" label="Apps" tint={palette.web} href={at('apps')} count={some(space.slates.length)} />
      <Part icon="changes" label="Changes" tint={palette.success} href={at('changes')} count={changed > 0 ? countOf(changed, 'file') : undefined} />
      <Part icon="tasks" label="Work" tint={palette.warning} href={at('work')} urgent={space.pendingActions.length > 0} count={some(space.pendingActions.length, 'for you') ?? some(jobs, 'running')} />
      <Part icon="machine" label="Machines" tint={palette.type} href={at('machines')} count={some(machines, 'on')} />
      <Part icon="activity" label="Activity" tint={palette.keyword} href={at('activity')} />
      <Part icon="memory" label="Memory" tint={palette.memory} href={at('memory')} />
      <Part icon="settings" label="Settings" tint={palette.text2} href={at('settings')} />
    </View>
  );
}

const DETAIL_WORDS = { answers: 'Answers', steps: 'Steps', everything: 'Everything' } as const;

/** What a workspace holds, and how its agent works: from the name in its chat's head. */
export default function Parts() {
  const palette = usePalette();
  const router = useRouter();
  const { agent } = useLocalSearchParams<{ agent?: string }>();
  const space = useWorkspace();
  const { name } = space;
  const detail = detailSetting.useValue();
  const models = useAsyncResource(useCallback(() => account.listAvailableModels(), []));
  const spec = space.actorSnapshot?.model.model ?? '';
  const model = lastValue(models.resource)?.models.find((each) => each.spec === spec);
  const efforts: readonly ReasoningEffort[] = model?.reasoningEfforts ?? [];
  const [effort, setEffort] = useState(space.actorSnapshot?.reasoningEffort ?? null);

  return (
    <ScrollView style={{ backgroundColor: palette.overlay }} contentContainerStyle={{ paddingTop: 26, paddingBottom: 44, gap: 22 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 13, paddingHorizontal: SPACE.edge }}>
        <WorkspaceTile name={name} title={space.title} logo={space.logo} size={50} />
        <View style={{ flex: 1 }}><Text kind="title" numberOfLines={1}>{space.title}</Text><Text kind="quiet" ink="text2" numberOfLines={2}>{space.actorSnapshot?.mission.trim() ?? ''}</Text></View>
      </View>
      {agent === undefined && <Holds />}
      <Group title="How it answers">
        <Item icon="model" title={model?.label ?? spec.split('/').at(-1) ?? 'Model'} about={model?.providerLabel ?? null} onPress={() => { router.dismiss(); router.push({ pathname: '/w/[name]/model', params: { name, ...(agent !== undefined && { agent }) } }); }} />
      </Group>
      {efforts.length > 0 && agent === undefined && (
        <View style={{ gap: 8 }}>
          <Text kind="label" ink="text2" style={{ paddingHorizontal: SPACE.edge + 1 }}>How long it thinks</Text>
          <Choices value={effort ?? 'default'} onChange={(next) => { const chosen = efforts.find((each) => each === next) ?? null; setEffort(chosen); detachPromise(() => space.setReasoningEffort(chosen)); }}
            options={[{ value: 'default' as const, label: 'Default' }, ...efforts.map((value) => ({ value, label: value === 'xhigh' ? 'Very high' : value.charAt(0).toUpperCase() + value.slice(1) }))]} />
        </View>
      )}
      <View style={{ gap: 8 }}>
        <Text kind="label" ink="text2" style={{ paddingHorizontal: SPACE.edge + 1 }}>How much of the work this chat shows</Text>
        <Choices value={detail} onChange={detailSetting.set} options={DETAILS.map((value) => ({ value, label: DETAIL_WORDS[value] }))} />
      </View>
    </ScrollView>
  );
}

