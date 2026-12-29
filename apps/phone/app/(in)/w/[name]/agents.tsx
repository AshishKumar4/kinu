import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { fmtUsd, timeAgo, type PanelAgent } from 'kinu';
import { count, span } from '~/look/format';
import { Face } from '~/look/Face';
import { Empty, Group, Page } from '~/look/Page';
import { IconButton, Press, useAct } from '~/look/Press';
import { Text } from '~/look/Text';
import { useWorkspace } from '~/workspace/Workspace';

const SAYS = { working: 'working', waiting: 'waiting', idle: 'ready', done: 'done', stopped: 'stopped', failed: 'failed', dismissed: 'dismissed' } as const satisfies Record<PanelAgent['activity'], string>;

const INK = { working: 'accentFg', waiting: 'warning', idle: 'text3', done: 'text3', stopped: 'text3', failed: 'danger', dismissed: 'text3' } as const satisfies Record<PanelAgent['activity'], string>;

function AgentRow({ agent, depth, onOpen }: { agent: PanelAgent; depth: number; onOpen: () => void }) {
  const { figures, activity } = agent;
  const cost = [figures.usd === undefined ? null : fmtUsd(figures.usd), figures.tokens === undefined ? null : `${count(figures.tokens)} tokens`, figures.activeMs > 0 ? span(figures.activeMs) : null].filter(Boolean).join('  ·  ');

  return (
    <Press look="row" onPress={onOpen} testID={`agent-${agent.label}`} accessibilityLabel={`${agent.label}, ${SAYS[activity]}`} style={{ flexDirection: 'row', gap: 13, padding: 14, paddingLeft: 14 + depth * 20 }}>
      <Face agent={agent} />
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
          <Text kind="row" numberOfLines={1} style={{ flexShrink: 1 }}>{agent.label}</Text>
          <Text kind="meta" ink={INK[activity]}>{SAYS[activity]}</Text>
          {figures.lastActiveAt !== undefined && activity !== 'working' && <Text kind="meta" ink="text3" tabular style={{ marginLeft: 'auto' }}>{timeAgo(figures.lastActiveAt)}</Text>}
        </View>
        {agent.doing !== undefined && <Text kind="quiet" ink="text2" numberOfLines={2}>{agent.doing}</Text>}
        {cost !== '' && <Text kind="meta" ink="text3" tabular>{cost}</Text>}
      </View>
    </Press>
  );
}

export default function Agents() {
  const router = useRouter();
  const space = useWorkspace();
  const { act, busy } = useAct();
  const agents = space.workspaceAgents ?? [];
  const byKey = new Map(agents.map((agent) => [agent.key, agent]));

  const depthOf = (agent: PanelAgent): number => {
    const parent = agent.parent === null ? undefined : byKey.get(agent.parent);

    return parent === undefined || parent.category === 'main' ? 0 : 1 + depthOf(parent);
  };

  const open = (agent: PanelAgent) => {
    if (agent.open.kind === 'chat' && agent.open.path === null) router.dismissTo({ pathname: '/w/[name]', params: { name: space.name } });
    else if (agent.open.kind === 'chat' && agent.open.path !== null) router.push({ pathname: '/w/[name]/agent/[...path]', params: { name: space.name, path: agent.open.path.split('/'), ...(!agent.input && { views: '1' }) } });
    else if (agent.open.kind === 'node') router.push({ pathname: '/w/[name]/node', params: { name: space.name, run: agent.open.runId, node: agent.open.nodeId, title: agent.label } });
  };

  const now = agents.filter(({ activity }) => activity === 'working' || activity === 'waiting');
  const rest = agents.filter((agent) => !now.includes(agent) && agent.activity !== 'dismissed');

  const make = () => {
    act(async () => {
      const { subagent } = await space.createSubagent();

      router.push({ pathname: '/w/[name]/agent/[...path]', params: { name: space.name, path: [subagent.name] } });
    });
  };

  return (
    <Page title="Agents" about={now.length === 0 ? 'Nobody works right now.' : undefined} right={<IconButton name="plus" label="New chat with an agent" size={36} disabled={busy} onPress={make} />}>
      {now.length > 0 && <Group title="At work">{now.map((agent) => <AgentRow key={agent.key} agent={agent} depth={depthOf(agent)} onOpen={() => { open(agent); }} />)}</Group>}
      {rest.length > 0 && <Group title={now.length > 0 ? 'Resting' : undefined}>{rest.map((agent) => <AgentRow key={agent.key} agent={agent} depth={now.length > 0 ? 0 : depthOf(agent)} onOpen={() => { open(agent); }} />)}</Group>}
      {agents.length === 0 && <Empty icon="agents" words="Agents this workspace hires show here, with what each one does." />}
    </Page>
  );
}
