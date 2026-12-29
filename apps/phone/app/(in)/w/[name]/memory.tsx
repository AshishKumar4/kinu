import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useAsyncResource } from 'kinu';
import { Markdown } from '~/chat/Markdown';
import { Empty, Group, Item, Loaded, Page } from '~/look/Page';
import { Text } from '~/look/Text';
import { SPACE, usePalette } from '~/look/theme';
import { Search } from '~/look/Field';
import { useWorkspace } from '~/workspace/Workspace';

export default function Memory() {
  const palette = usePalette();
  const { rpc, memory, memoryContent, searchMemory } = useWorkspace();
  const { resource, reload } = useAsyncResource(useCallback(() => rpc('getFacts', [100]), [rpc]));
  const [find, setFind] = useState('');

  return (
    <Page title="Memory" about="What this workspace remembers." onRefresh={reload}>
      <Search label="Search what it remembers" value={find} onChange={(words) => { setFind(words); searchMemory(words); }} />
      {memory.length > 0 && <Group title="Notes">{memory.map((note) => <Item key={note.path} icon="memory" iconColor={palette.memory} title={note.path.split('/').at(-1) ?? note.path} about={note.content} aboutLines={5} />)}</Group>}
      {find === '' && (
        <>
          <Loaded from={resource} retry={reload}>{(facts) => (facts.length === 0 ? null : <Group title="Facts">{facts.map(({ key, value }) => <Item key={key} title={key} about={typeof value === 'string' ? value : JSON.stringify(value)} aboutLines={6} />)}</Group>)}</Loaded>
          {memoryContent !== '' && <View style={{ paddingHorizontal: SPACE.edge, gap: 10 }}><Text kind="label" ink="text2">Its own notebook</Text><Markdown text={memoryContent} /></View>}
          {memory.length === 0 && memoryContent === '' && resource.status === 'ready' && resource.value.length === 0 && <Empty icon="memory" words="It writes down what is worth keeping as you work together." />}
        </>
      )}
      {find !== '' && memory.length === 0 && <Empty icon="search" words="Nothing by those words." />}
    </Page>
  );
}
