import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { AppState, RefreshControl, ScrollView, View } from 'react-native';
import { detachPromise, timeAgo, useWakeLastOpened, useWorkspaceRoster, wakeAhead, workspaceDisplayTitle, type RosterEntry } from 'kinu';
import { Ears, useHead } from '~/look/Ears';
import { Glass } from '~/look/Glass';
import { Trouble } from '~/look/Page';
import { BOX, useOverTabs } from '~/look/Foot';
import { Icon } from '~/look/Icon';
import { Mark } from '~/look/Mark';
import { IconButton, Press } from '~/look/Press';
import { Text } from '~/look/Text';
import { Tile } from '~/look/Tiles';
import { WorkspaceTile } from '~/look/Tile';
import { SPACE, usePalette } from '~/look/theme';

/** A finger on a workspace readies it: by the time its chat is asked for, it is awake. */
const waking = (name: string) => ({ onPressIn: () => { detachPromise(() => wakeAhead(name)); } });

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
    <Press look="row" onPress={onOpen} {...waking(entry.name)} testID={`workspace-${entry.name}`} accessibilityLabel={`${title}, ${working ? 'working' : 'ready'}, ${line.text}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 13, paddingHorizontal: SPACE.edge, paddingVertical: 9 }}>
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
    <Press onPress={onOpen} {...waking(entry.name)} testID={`waiting-${entry.name}`} accessibilityLabel={`${title} waits on you`}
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
    <Press onPress={onOpen} {...waking(entry.name)} testID="assistant" accessibilityLabel={`${title}, your assistant. ${words}`} style={{ marginHorizontal: SPACE.edge - 4, padding: 15, borderRadius: 24, borderCurve: 'continuous', flexDirection: 'row', alignItems: 'center', gap: 13, backgroundColor: palette.surface }}>
      <WorkspaceTile name={entry.name} title={title} logo={entry.logo} size={46} working={working} />
      <View style={{ flex: 1, gap: 2 }}><Text kind="head" numberOfLines={1}>{title}</Text><Text kind="quiet" ink={entry.decisions > 0 ? 'warning' : 'text2'} numberOfLines={2}>{words}</Text></View>
      <Icon name="next" size={12} color={palette.text3} weight="bold" />
    </Press>
  );
}

export function Home() {
  const palette = usePalette();
  const router = useRouter();
  const overTabs = useOverTabs();
  const { height: head } = useHead();
  const roster = useWorkspaceRoster();
  const [pulled, setPulled] = useState(false);
  const last = useWakeLastOpened();

  // The app is come back to far more often than it is started.
  useFocusEffect(useCallback(() => {
    const back = AppState.addEventListener('change', (state) => { if (state === 'active' && last !== undefined) detachPromise(() => wakeAhead(last)); });

    return () => { back.remove(); };
  }, [last]));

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
      <ScrollView contentContainerStyle={{ paddingTop: head + 22, paddingBottom: overTabs + BOX.round + BOX.inset * 2 + 24, gap: 26 }} contentInsetAdjustmentBehavior="never"
        refreshControl={<RefreshControl refreshing={pulled && roster.pending} progressViewOffset={head} tintColor={palette.accent} onRefresh={() => { setPulled(true); roster.refresh(); }} />}
        onScroll={({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }) => { if (roster.hasMore && contentSize.height - contentOffset.y < layoutMeasurement.height * 2) roster.loadMore(); }} scrollEventThrottle={100}>
        <Text kind="hero" style={{ paddingHorizontal: SPACE.edge }}>{working.length > 0 ? `${String(working.length)} ${working.length === 1 ? 'workspace is' : 'workspaces are'} at work` : 'What do you\nwanna work on?'}</Text>
        {roster.error !== null && <Trouble words={roster.error} retry={roster.refresh} />}
        {assistant !== undefined && <Assistant entry={assistant} onOpen={() => { open(assistant.name); }} />}
        {waiting.length > 0 && <Section title="Needs you" count={waiting.length}><View style={{ gap: 8 }}>{waiting.map((entry) => <Waiting key={entry.name} entry={entry} onOpen={() => { open(entry.name); }} />)}</View></Section>}
        {working.length > 0 && <Section title="Working" count={working.length}>{working.map(row)}</Section>}
        {recent.length > 0 && <Section title={waiting.length + working.length > 0 ? 'Everything else' : 'Workspaces'}>{recent.map(row)}</Section>}
        {roster.loading && roster.error === null && <Tile rows={6} />}
        {!roster.loading && roster.entries.length === 0 && <Text kind="body" ink="text2" style={{ paddingHorizontal: SPACE.edge }}>Say what you want done, and Kinu makes a workspace for it: its own files, its own computer, and agents that keep going when you leave.</Text>}
      </ScrollView>
      <Ears left={<View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 4 }}><Mark size={21} /><Text kind="head" maxFontSizeMultiplier={1.15}>Kinu</Text></View>}
        right={<IconButton name="search" label="Search workspaces" size={34} onPress={() => { router.push('/search'); }} />} />
      <Glass style={{ position: 'absolute', left: BOX.side, right: BOX.side, bottom: overTabs, borderRadius: BOX.radius, borderCurve: 'continuous' }}>
        <Press onPress={() => { router.push('/new'); }} testID="start" accessibilityLabel="Start something new" felt style={{ flexDirection: 'row', alignItems: 'center', gap: BOX.words, padding: BOX.inset }}>
          <View style={{ width: BOX.round, height: BOX.round, borderRadius: BOX.round / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.accentFill }}><Icon name="plus" size={17} color={palette.accentOn} weight="bold" /></View>
          <Text kind="chat" ink="text3">Start something new</Text>
        </Press>
      </Glass>
    </View>
  );
}
