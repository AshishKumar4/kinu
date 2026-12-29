import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { account, APP_ROUTES, countOf, lastValue, limits, serverUrl, useAsyncResource, type LimitReading } from 'kinu';
import { Bar } from '~/look/Bar';
import { bytes, span } from '~/look/format';
import { Group, Item, Page, Toggle, Trouble } from '~/look/Page';
import { Button, useAct } from '~/look/Press';
import { Sheet } from '~/look/Sheet';
import { Text } from '~/look/Text';
import { clear, SPACE, usePalette } from '~/look/theme';
import { useFresh } from '~/session/updates';
import { signOut } from '~/session/sign-in';
import { setWatch, watchSetting } from '~/session/watch';

const LIMIT_SAYS = { workspaces: 'Workspaces', computer_hours: 'Cloud computer time', computers_running: 'Computers on', stored_bytes: 'Files kept' } as const satisfies Record<LimitReading['id'], string>;

function amount({ unit }: LimitReading, value: number): string {
  if (unit === 'bytes') return bytes(value);

  return unit === 'seconds' ? span(value * 1000) : String(value);
}

function inkOf({ reached, near }: LimitReading) {
  if (reached) return 'danger';

  return near ? 'warning' : 'text3';
}

export default function You() {
  const palette = usePalette();
  const router = useRouter();
  const profile = useAsyncResource(useCallback(() => account.getProfile(), []));
  const report = useAsyncResource(useCallback(() => limits.getLimits(), []));
  const devices = useAsyncResource(useCallback(() => account.listDevices(), []));
  const providers = useAsyncResource(useCallback(() => account.listProviderCatalog(), []));
  const [leaving, setLeaving] = useState(false);
  const { act, busy, problem } = useAct();
  const { ready } = useFresh();
  const watching = watchSetting.useValue() === 'on';
  const me = lastValue(profile.resource);
  const name = me?.displayName ?? me?.email.split('@')[0] ?? 'You';
  const online = (lastValue(devices.resource) ?? []).filter(({ connected, revokedAt }) => connected && revokedAt === null).length;
  const connected = (lastValue(providers.resource) ?? []).filter((provider) => provider.connected).length;

  return (
    <Page title={name} back={false} about={me?.email} onRefresh={() => { profile.reload(); report.reload(); devices.reload(); providers.reload(); }}>
      {problem !== null && !leaving && <Trouble words={problem} />}
      {profile.resource.status === 'error' && <Trouble words={profile.resource.message} retry={profile.reload} />}
      {(lastValue(report.resource)?.limits ?? []).length > 0 && (
        <View style={{ marginHorizontal: SPACE.edge - 4, padding: 16, gap: 15, borderRadius: 24, borderCurve: 'continuous', backgroundColor: palette.surface }}>
          {(lastValue(report.resource)?.limits ?? []).map((limit) => (
            <View key={limit.id} style={{ gap: 7 }}>
              <View style={{ flexDirection: 'row', gap: 8 }}><Text kind="label" style={{ flex: 1 }}>{LIMIT_SAYS[limit.id]}</Text><Text kind="meta" ink={inkOf(limit)} tabular>{`${amount(limit, limit.used)} of ${amount(limit, limit.limit)}`}</Text></View>
              <Bar share={limit.limit === 0 ? 1 : limit.used / limit.limit} />
            </View>
          ))}
        </View>
      )}
      <Group title="Your agents run on">
        <Item icon="model" iconColor={palette.accent} title="Models" about="The providers and plans you connect" value={connected > 0 ? String(connected) : null} onPress={() => { router.push('/you/models'); }} />
        <Item icon="usage" iconColor={palette.success} title="Usage" about="What each provider has used and has left" onPress={() => { router.push('/you/usage'); }} />
        <Item icon="machine" iconColor={palette.info} title="Devices" about="Your own computers, lent to your agents" value={online > 0 ? `${String(online)} on` : null} onPress={() => { router.push('/you/devices'); }} />
      </Group>
      <Group title="What they know and reach">
        <Item icon="memory" iconColor={palette.memory} title="Memory" about="Facts every workspace starts with" onPress={() => { router.push('/you/memory'); }} />
        <Item icon="key" iconColor={palette.warning} title="Secrets" about="Keys they use without seeing them" onPress={() => { router.push('/you/secrets'); }} />
        <Item icon="plugins" iconColor={palette.web} title="Connections" about="GitHub, Notion and other services" onPress={() => { router.push('/you/connections'); }} />
      </Group>
      <Group title="This app">
        <Toggle icon="bell" title="Tell me" about="When something waits on you or ends while Kinu is closed. The iPhone decides how often it looks." on={watching} busy={busy} onChange={(on) => { act(async () => { if (!(await setWatch(on))) throw new Error('Let Kinu send notices in the iPhone\u2019s Settings first.'); }); }} />
        <Item icon="look" title="Look" about="Colours and the size of words" onPress={() => { router.push('/you/look'); }} />
        <Item icon="link" title="Everything else" about="The website's settings, signed in as you" onPress={() => { router.push({ pathname: '/shared', params: { url: serverUrl(APP_ROUTES.userSettings), title: 'Settings' } }); }} />
        <Item icon="update" iconColor={ready ? palette.accent : undefined} title="Updates" value={ready ? 'ready' : null} onPress={() => { router.push('/you/updates'); }} />
      </Group>
      <Group><Item icon="out" title="Sign out" danger onPress={() => { setLeaving(true); }} /></Group>
      <View style={{ alignItems: 'center' }}><Text kind="meta" style={{ color: clear(palette.text, 0.3) }}>{me === null ? '' : `${countOf(me.workspaceCount, 'workspace')} since ${new Date(me.createdAt).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}`}</Text></View>
      <Sheet open={leaving} onClose={() => { setLeaving(false); }} title="Sign out?">
        <View style={{ paddingHorizontal: 20, paddingBottom: 14, gap: 16 }}>
          <Text kind="body" ink="text2">Your agents keep working. This iPhone forgets your account.</Text>
          {problem !== null && <Text kind="quiet" ink="danger">{problem}</Text>}
          <Button look="danger" size="large" label="Sign out" busy={busy} onPress={() => { act(signOut); }} />
        </View>
      </Sheet>
    </Page>
  );
}
