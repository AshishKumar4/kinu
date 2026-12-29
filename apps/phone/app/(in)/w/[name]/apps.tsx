import { useRouter } from 'expo-router';
import { Empty, Group, Item, Page } from '~/look/Page';
import { usePalette } from '~/look/theme';
import { useWorkspace } from '~/workspace/Workspace';

export default function Apps() {
  const router = useRouter();
  const palette = usePalette();
  const { slates, pinnedPorts, name } = useWorkspace();

  return (
    <Page title="Apps" about="What this workspace built and serves.">
      {slates.length === 0 && pinnedPorts.length === 0 && <Empty icon="app" words="Ask for a page, a tool or a game, and it opens here." />}
      {slates.length > 0 && <Group>{slates.map(({ id, title }) => <Item key={id} icon="app" iconColor={palette.web} title={title} about={id === title ? null : id} onPress={() => { router.push({ pathname: '/w/[name]/app/[slate]', params: { name, slate: id, title } }); }} />)}</Group>}
      {pinnedPorts.length > 0 && <Group title="Running on its computer">{pinnedPorts.map(({ port, url }) => <Item key={port} icon="server" title={`Port ${String(port)}`} about={url} aboutLines={1} onPress={() => { router.push({ pathname: '/w/[name]/app/[slate]', params: { name, slate: `port-${String(port)}`, title: `Port ${String(port)}`, url } }); }} />)}</Group>}
    </Page>
  );
}
