import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { account, useAsyncResource, type ModelMenuEntry } from 'kinu';
import { count } from '~/look/format';
import { Empty, Group, Item, Loaded, Page, Trouble } from '~/look/Page';
import { useAct } from '~/look/Press';
import { Text } from '~/look/Text';
import { SPACE } from '~/look/theme';
import { Search } from '~/look/Field';
import { useWorkspace } from '~/workspace/Workspace';

function costOf({ contextWindow, cost }: ModelMenuEntry): string | null {
  const parts = [contextWindow === undefined ? null : `${count(contextWindow)} context`, cost === undefined ? null : `$${String(cost.input)} in, $${String(cost.output)} out per million`].filter(Boolean);

  return parts.length === 0 ? null : parts.join('  ·  ');
}

export default function Model() {
  const { agent } = useLocalSearchParams<{ agent?: string }>();
  const router = useRouter();
  const { rpc, actorSnapshot, setModel, workspaceAgents } = useWorkspace();
  const { resource, reload } = useAsyncResource(useCallback(() => account.listAvailableModels(), []));
  const [find, setFind] = useState('');
  const { act, busy, problem } = useAct();
  const chosen = agent === undefined ? actorSnapshot?.model.model : undefined;

  const choose = (spec: string) => {
    act(async () => {
      if (agent === undefined) {
        const refused = await setModel(spec);

        if (refused !== null) throw new Error(refused);
      } else await rpc('setModel', [spec, agent]);
      router.back();
    });
  };

  return (
    <Page title="Model" about={agent === undefined ? undefined : `For ${workspaceAgents?.find(({ actorId }) => actorId === agent)?.label ?? 'this agent'}`} onRefresh={reload}>
      <Search label="Find a model" value={find} onChange={setFind} />
      {problem !== null && <Trouble words={problem} />}
      <Loaded from={resource} retry={reload} rows={8}>
        {({ models, failures }) => {
          const words = find.trim().toLowerCase().split(/\s+/u);
          const shown = models.filter((model) => words.every((word) => `${model.label} ${model.spec} ${model.providerLabel ?? model.provider}`.toLowerCase().includes(word)));
          const providers = [...new Set(shown.map((model) => model.providerLabel ?? model.provider))];

          return (
            <>
              {providers.map((provider) => (
                <Group key={provider} title={provider}>
                  {shown.filter((model) => (model.providerLabel ?? model.provider) === provider).map((model) => <Item key={model.spec} title={model.label} about={costOf(model)} chosen={model.spec === chosen} onPress={busy ? undefined : () => { choose(model.spec); }} />)}
                </Group>
              ))}
              {shown.length === 0 && <Empty icon="model" words={models.length === 0 ? 'No model is connected. Connect one under You, Models.' : 'No model by that name.'} />}
              {failures.map(({ provider, label, reason }) => <Text key={provider} kind="quiet" ink="text3" style={{ paddingHorizontal: SPACE.edge }}>{`${label ?? provider}: ${reason}`}</Text>)}
            </>
          );
        }}
      </Loaded>
    </Page>
  );
}
