import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { View } from 'react-native';
import { explore, useAsyncResource, useWorkspaceRoster } from 'kinu';
import { Markdown } from '~/chat/Markdown';
import { Group, Item, Loaded, Page, Trouble } from '~/look/Page';
import { Button, useAct } from '~/look/Press';
import { Text } from '~/look/Text';
import { SPACE } from '~/look/theme';

/** A workspace others made to be copied: what it does, who is in it, and one tap to have one's own. */
export default function Blueprint() {
  const { id, title } = useLocalSearchParams<{ id: string; title?: string }>();
  const router = useRouter();
  const roster = useWorkspaceRoster();
  const { resource, reload } = useAsyncResource(useCallback(() => explore.readBlueprint(id), [id]));
  const { act, busy, problem } = useAct();

  return (
    <Page title={title ?? 'Workspace'}>
      {problem !== null && <Trouble words={problem} />}
      <Loaded from={resource} retry={reload}>
        {({ workspace, about, inside }) => (
          <>
            <View style={{ paddingHorizontal: SPACE.edge, gap: 16 }}>
              <Text kind="chat" ink="text2">{workspace.line}</Text>
              <Button look="primary" size="large" label="Make it mine" busy={busy} onPress={() => { act(async () => { const name = await explore.installBlueprint(id, {}); roster.refresh(); router.replace({ pathname: '/w/[name]', params: { name } }); }); }} />
            </View>
            {inside.agents.length > 0 && <Group title="Who is in it">{inside.agents.map((agent) => <Item key={agent.name} icon="agents" title={agent.name} about={agent.about} aboutLines={4} />)}</Group>}
            {about.map((part) => <View key={part.title} style={{ paddingHorizontal: SPACE.edge, gap: 6 }}><Text kind="head">{part.title}</Text><Markdown text={part.body} /></View>)}
          </>
        )}
      </Loaded>
    </Page>
  );
}
