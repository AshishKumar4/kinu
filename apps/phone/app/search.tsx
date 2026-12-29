import { useRouter } from 'expo-router';
import { useDeferredValue, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useFilteredRoster } from 'kinu';
import { WorkspaceRow } from '~/home/Home';
import { Search as Box } from '~/look/Field';
import { Busy, Empty, Page } from '~/look/Page';

export default function Search() {
  const router = useRouter();
  const [find, setFind] = useState('');
  const query = useDeferredValue(find.trim());
  const { entries, loading } = useFilteredRoster(useMemo(() => ({ q: query }), [query])) ?? { entries: [], loading: false };

  return (
    <Page title="Search">
      <Box label="A workspace, or what it worked on" value={find} onChange={setFind} autoFocus />
      <View>{entries.map((entry) => <WorkspaceRow key={entry.name} entry={entry} onOpen={() => { router.push({ pathname: '/w/[name]', params: { name: entry.name } }); }} />)}</View>
      {loading ? <Busy /> : entries.length === 0 && <Empty icon="search" words={find === '' ? 'No workspaces yet.' : `Nothing by “${find.trim()}”.`} />}
    </Page>
  );
}
