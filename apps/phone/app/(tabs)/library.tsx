import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { account, serverUrl, shared, useAsyncResource, useWorkspaceRoster, workspaceDisplayTitle } from 'kinu';
import { Icon } from '~/look/Icon';
import { Choices, Empty, Group, Item, Loaded, Page } from '~/look/Page';
import { Press } from '~/look/Press';
import { Text } from '~/look/Text';
import { clear, hueOf, SPACE, usePalette } from '~/look/theme';
import { DriveFolder } from '~/parts/DriveFolder';
import { Explore } from '~/parts/Explore';

/** Every app of the person's workspaces, by its picture. */
function Apps() {
  const palette = usePalette();
  const router = useRouter();
  const { entries } = useWorkspaceRoster();
  const { resource, reload } = useAsyncResource(useCallback(() => shared.getSharedLibrary(), []));

  return (
    <Loaded from={resource} retry={reload}>
      {({ slates, received }) => (
        <>
          {slates.length === 0 && <Empty icon="app" words="Pages, tools and games your workspaces build show here." />}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 16, paddingHorizontal: SPACE.edge - 4 }}>
            {slates.map(({ id, title, workspace, picture }) => {
              const home = entries.find(({ name }) => name === workspace);

              return (
                <Press key={`${workspace}/${id}`} onPress={() => { router.push({ pathname: '/w/[name]/app/[slate]', params: { name: workspace, slate: id, title } }); }} accessibilityLabel={title} style={{ width: '48.5%', gap: 7 }}>
                  <View style={{ width: '100%', aspectRatio: 1.36, borderRadius: 19, borderCurve: 'continuous', overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: clear(hueOf(palette, id), 0.15) }}>
                    {picture === undefined ? <Icon name="app" size={30} color={hueOf(palette, id)} /> : <Image source={{ uri: serverUrl(account.pictureUrl(workspace, id, picture)) }} contentFit="cover" contentPosition="top" transition={160} style={{ width: '100%', height: '100%' }} />}
                  </View>
                  <View style={{ paddingHorizontal: 4 }}><Text kind="label" numberOfLines={1} style={{ fontSize: 14 }}>{title}</Text>{home !== undefined && <Text kind="meta" ink="text3" numberOfLines={1}>{workspaceDisplayTitle(home)}</Text>}</View>
                </Press>
              );
            })}
          </View>
          {received.length > 0 && (
            <Group title="Shared with you">
              {received.map(({ id, kind, title, owner, workspace, share, unseen }) => (
                <Item key={id} icon={kind === 'live' ? 'app' : 'fork'} title={title} about={owner === undefined ? null : `From ${owner}`} value={unseen === true ? 'new' : null}
                  onPress={() => { router.push({ pathname: '/shared', params: { title, url: serverUrl(kind === 'live' && workspace !== undefined ? `/shared/live/${workspace}/${share}` : `/shared/blueprint/${share}`) } }); }} />
              ))}
            </Group>
          )}
        </>
      )}
    </Loaded>
  );
}

export default function Library() {
  const [place, setPlace] = useState<'drive' | 'apps' | 'explore'>('apps');

  return (
    <Page title="Library" back={false}>
      <Choices value={place} onChange={setPlace} options={[{ value: 'apps', label: 'Apps' }, { value: 'drive', label: 'Drive' }, { value: 'explore', label: 'Explore' }]} />
      {place === 'apps' && <Apps />}
      {place === 'drive' && <DriveFolder path="/" />}
      {place === 'explore' && <Explore />}
    </Page>
  );
}
