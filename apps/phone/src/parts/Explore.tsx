import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { explore, galleryPicturePath, serverUrl, useAsyncResource, type ExploreItem } from 'kinu';
import { count } from '~/look/format';
import { Search } from '~/look/Field';
import { Icon } from '~/look/Icon';
import { Empty, Loaded } from '~/look/Page';
import { Press } from '~/look/Press';
import { Text } from '~/look/Text';
import { clear, SPACE, usePalette } from '~/look/theme';

function Card({ item }: { item: ExploreItem }) {
  const palette = usePalette();
  const router = useRouter();
  const { title, line, stars } = item.kind === 'app' ? item.app : item.workspace;
  const picture = item.kind === 'app' && item.app.picture !== undefined ? serverUrl(galleryPicturePath(item.app.workspace, item.app.slate, item.app.picture)) : null;
  const by = item.kind === 'app' ? item.app.owner.name : item.workspace.maker.name;

  return (
    <Press onPress={() => { if (item.kind === 'app') router.push({ pathname: '/shared', params: { url: item.app.url, title } }); else router.push({ pathname: '/explore/[id]', params: { id: item.workspace.id, title } }); }} accessibilityLabel={`${title}. ${line}`}
      style={{ marginHorizontal: SPACE.edge - 4, borderRadius: 24, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: palette.surface }}>
      {picture !== null && <Image source={{ uri: picture }} contentFit="cover" transition={160} style={{ width: '100%', aspectRatio: 1.7, backgroundColor: palette.fill }} />}
      <View style={{ padding: 16, gap: 5 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
          {picture === null && <View style={{ width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: clear(palette.accent, 0.16) }}><Icon name={item.kind === 'app' ? 'app' : 'agents'} size={16} color={palette.accent} /></View>}
          <Text kind="head" numberOfLines={1} style={{ flex: 1 }}>{title}</Text>
          {stars > 0 && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><Icon name="star" size={12} color={palette.warning} /><Text kind="meta" ink="text3" tabular>{count(stars)}</Text></View>}
        </View>
        <Text kind="body" ink="text2" numberOfLines={3}>{line}</Text>
        <Text kind="meta" ink="text3">{`${item.kind === 'app' ? 'App' : 'Workspace'} by ${by}`}</Text>
      </View>
    </Press>
  );
}

export function Explore() {
  const [find, setFind] = useState('');
  const { resource, reload } = useAsyncResource(useCallback(() => explore.readExplore({ q: find.trim(), kind: null, category: null, sort: 'trending', page: 0 }), [find]));

  return (
    <View style={{ gap: 14 }}>
      <Search label="Search what others made" value={find} onChange={setFind} />
      <Loaded from={resource} retry={reload}>{({ items }) => (items.length === 0 ? <Empty icon="explore" words="Nothing here by that name." /> : items.map((item) => <Card key={item.kind === 'app' ? `${item.app.workspace}/${item.app.share}` : item.workspace.id} item={item} />))}</Loaded>
    </View>
  );
}
