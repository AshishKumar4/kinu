import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { timeAgo, useWorkspaceRoster, workspaceDisplayTitle, type RosterEntry } from 'kinu';
import { Ears, useHead } from '~/look/Ears';
import { Icon } from '~/look/Icon';
import { Button, IconButton, Press } from '~/look/Press';
import { Text } from '~/look/Text';
import { Tile } from '~/look/Tiles';
import { WorkspaceTile } from '~/look/Tile';
import { clear, SPACE, usePalette } from '~/look/theme';

/** Kinu's mark: a square of silk, cut by one wave. */
export function Fold({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityLabel="Kinu">
      <Path fill={color} d="M2.5 13.25V8.1A5.6 5.6 0 0 1 8.1 2.5H15.9A5.6 5.6 0 0 1 21.5 8.1V13.25C20 12.93 18.81 12.17 17.57 11.34C15.96 10.25 14.26 9 12 9C9.74 9 8.04 10.25 6.43 11.34C5.19 12.17 4 12.93 2.5 13.25ZM2.5 14.87V15.9A5.6 5.6 0 0 0 8.1 21.5H15.9A5.6 5.6 0 0 0 21.5 15.9V14.87C19.52 14.53 18 13.56 16.68 12.66C15.04 11.55 13.74 10.6 12 10.6C10.26 10.6 8.96 11.55 7.32 12.66C6 13.56 4.48 14.53 2.5 14.87Z" />
    </Svg>
  );
}

/** What a workspace is about now, in one line. */
interface Line { readonly text: string; readonly ink: 'text2' | 'text3' | 'danger' }

function lineOf(entry: RosterEntry): Line {
  const { overview } = entry;

  if (overview?.plan != null && overview.activity === 'working') return { text: `${overview.plan.title} · ${String(overview.plan.done)} of ${String(overview.plan.total)}`, ink: 'text2' };

  if (overview?.latestRun?.status === 'error' && overview.activity !== 'working') return { text: overview.latestRun.task === null ? 'The last run failed' : `Failed: ${overview.latestRun.task}`, ink: 'danger' };
  const task = overview?.latestRun?.task ?? '';

  return { text: task === '' ? 'Nothing asked yet' : task, ink: overview?.activity === 'working' ? 'text2' : 'text3' };
}

function Section({ title, count, children }: { title: string; count?: number; children: React.ReactNode }) {
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 7, paddingHorizontal: SPACE.edge, paddingBottom: 4 }}>
        <Text kind="head">{title}</Text>{count !== undefined && <Text kind="quiet" ink="text3" tabular>{count}</Text>}
      </View>
      {children}
    </View>
  );
}

export function WorkspaceRow({ entry, onOpen }: { entry: RosterEntry; onOpen: () => void }) {
  const line = lineOf(entry);
  const working = entry.overview?.activity === 'working';
  const title = workspaceDisplayTitle(entry);

  return (
    <Press look="row" onPress={onOpen} testID={`workspace-${entry.name}`} accessibilityLabel={`${title}, ${working ? 'working' : 'ready'}, ${line.text}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 13, paddingHorizontal: SPACE.edge, paddingVertical: 9 }}>
      <WorkspaceTile name={entry.name} title={title} logo={entry.logo} working={working} />
      <View style={{ flex: 1, gap: 1.5 }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
          <Text kind="row" numberOfLines={1} style={{ flex: 1 }}>{title}</Text>
          <Text kind="meta" ink="text3" tabular>{timeAgo(entry.lastVisited)}</Text>
        </View>
        <Text kind="quiet" ink={line.ink} numberOfLines={working ? 2 : 1}>{line.text}</Text>
      </View>
    </Press>
  );
}

/** A workspace that waits on its person: what it is, and the way to it. */
function Waiting({ entry, onOpen }: { entry: RosterEntry; onOpen: () => void }) {
  const palette = usePalette();
  const title = workspaceDisplayTitle(entry);

  return (
    <Press onPress={onOpen} testID={`waiting-${entry.name}`} accessibilityLabel={`${title} waits on you`}
      style={{ marginHorizontal: SPACE.edge - 4, padding: 14, gap: 12, borderRadius: 22, borderCurve: 'continuous', backgroundColor: palette.warningTint, flexDirection: 'row', alignItems: 'center' }}>
      <WorkspaceTile name={entry.name} title={title} logo={entry.logo} />
      <View style={{ flex: 1, gap: 2 }}><Text kind="row" numberOfLines={1}>{title}</Text><Text kind="quiet" ink="warning" numberOfLines={1}>{entry.decisions === 1 ? 'Waits on your answer' : `${String(entry.decisions)} things wait on you`}</Text></View>
      <Icon name="next" size={13} color={palette.warning} weight="bold" />
    </Press>
  );
}

/** The person's own assistant: one tap from everything. */
function Assistant({ entry, onOpen }: { entry: RosterEntry; onOpen: () => void }) {
  const palette = usePalette();
  const working = entry.overview?.activity === 'working';
  const title = workspaceDisplayTitle(entry);
  const now = working ? lineOf(entry).text : 'Ask anything, or hand something over';
  const words = entry.decisions > 0 ? 'Waits on your answer' : now;

  return (
    <Press onPress={onOpen} testID="assistant" accessibilityLabel={`${title}, your assistant. ${words}`} style={{ marginHorizontal: SPACE.edge - 4, padding: 15, borderRadius: 24, borderCurve: 'continuous', flexDirection: 'row', alignItems: 'center', gap: 13, backgroundColor: palette.surface }}>
      <WorkspaceTile name={entry.name} title={title} logo={entry.logo} size={46} working={working} />
      <View style={{ flex: 1, gap: 2 }}><Text kind="head" numberOfLines={1}>{title}</Text><Text kind="quiet" ink={entry.decisions > 0 ? 'warning' : 'text2'} numberOfLines={2}>{words}</Text></View>
      <Icon name="next" size={12} color={palette.text3} weight="bold" />
    </Press>
  );
}

export function Home() {
  const palette = usePalette();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height: head } = useHead();
  const roster = useWorkspaceRoster();
  const [pulled, setPulled] = useState(false);

  const assistant = roster.entries.find(({ home }) => home === true);

  const { waiting, working, recent } = useMemo(() => {
    const entries = roster.entries.filter((entry) => entry.home !== true);
    const asks = entries.filter(({ decisions }) => decisions > 0);
    const busy = entries.filter((entry) => entry.overview?.activity === 'working' && entry.decisions === 0);

    return { waiting: asks, working: busy, recent: entries.filter((entry) => !asks.includes(entry) && !busy.includes(entry)) };
  }, [roster.entries]);

  const open = (name: string) => { router.push({ pathname: '/w/[name]', params: { name } }); };

  const row = (entry: RosterEntry) => <WorkspaceRow key={entry.name} entry={entry} onOpen={() => { open(entry.name); }} />;

  return (
    <View style={{ flex: 1, backgroundColor: palette.bg }}>
      <ScrollView contentContainerStyle={{ paddingTop: head + 22, paddingBottom: insets.bottom + 150, gap: 26 }} contentInsetAdjustmentBehavior="never"
        refreshControl={<RefreshControl refreshing={pulled && roster.pending} progressViewOffset={head} tintColor={palette.accent} onRefresh={() => { setPulled(true); roster.refresh(); }} />}
        onScroll={({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }) => { if (roster.hasMore && contentSize.height - contentOffset.y < layoutMeasurement.height * 2) roster.loadMore(); }} scrollEventThrottle={100}>
        <Text kind="hero" style={{ paddingHorizontal: SPACE.edge }}>{working.length > 0 ? `${String(working.length)} ${working.length === 1 ? 'workspace is' : 'workspaces are'} at work` : 'What do you\nwanna work on?'}</Text>
        {roster.error !== null && <View style={{ marginHorizontal: SPACE.edge, padding: 14, borderRadius: 17, backgroundColor: palette.dangerTint, gap: 10 }}><Text kind="quiet">{roster.error}</Text><Button label="Try again" onPress={roster.refresh} style={{ alignSelf: 'flex-start' }} /></View>}
        {assistant !== undefined && <Assistant entry={assistant} onOpen={() => { open(assistant.name); }} />}
        {waiting.length > 0 && <Section title="Needs you" count={waiting.length}><View style={{ gap: 8 }}>{waiting.map((entry) => <Waiting key={entry.name} entry={entry} onOpen={() => { open(entry.name); }} />)}</View></Section>}
        {working.length > 0 && <Section title="Working" count={working.length}>{working.map(row)}</Section>}
        {recent.length > 0 && <Section title={waiting.length + working.length > 0 ? 'Everything else' : 'Workspaces'}>{recent.map(row)}</Section>}
        {roster.loading && roster.error === null && <Tile rows={6} />}
        {!roster.loading && roster.entries.length === 0 && <Text kind="body" ink="text2" style={{ paddingHorizontal: SPACE.edge }}>Say what you want done, and Kinu makes a workspace for it: its own files, its own computer, and agents that keep going when you leave.</Text>}
      </ScrollView>
      <Ears left={<View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 4 }}><Fold size={21} color={palette.accent} /><Text kind="head" maxFontSizeMultiplier={1.15}>Kinu</Text></View>}
        right={<IconButton name="search" label="Search workspaces" size={34} onPress={() => { router.push('/search'); }} />} />
      <Press onPress={() => { router.push('/new'); }} testID="start" accessibilityLabel="Start something new" felt
        style={{ position: 'absolute', left: 14, right: 14, bottom: insets.bottom + 62, height: 54, borderRadius: 27, borderCurve: 'continuous', flexDirection: 'row', alignItems: 'center', gap: 11, paddingHorizontal: 8, backgroundColor: palette.composerBg, borderWidth: 1, borderColor: clear(palette.text, 0.12), shadowColor: '#000', shadowOpacity: palette.mode === 'dark' ? 0.5 : 0.14, shadowRadius: 20, shadowOffset: { width: 0, height: 8 } }}>
        <View style={{ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.accentFill }}><Icon name="plus" size={17} color={palette.accentOn} weight="bold" /></View>
        <Text kind="chat" ink="text3">Start something new</Text>
      </Press>
    </View>
  );
}
