import { useCallback } from 'react';
import { View } from 'react-native';
import { fmtUsd, SPEND_SOURCE_LABEL, timeAgo, usageTotal, useAsyncResource, useReloadWhenMoved } from 'kinu';
import { Bar, Figure } from '~/look/Bar';
import { count, span } from '~/look/format';
import { Group, Item, Loaded, Page } from '~/look/Page';
import { Text } from '~/look/Text';
import { SPACE, usePalette } from '~/look/theme';
import { useWorkspace } from '~/workspace/Workspace';

/** An event's name, as words. */
function said(event: string): string {
  const words = event.replaceAll(/[._]/gu, ' ');

  return words.charAt(0).toUpperCase() + words.slice(1);
}

export default function Activity() {
  const palette = usePalette();
  const { rpc, contextMeasures } = useWorkspace();
  const { resource, reload } = useAsyncResource(useCallback(() => rpc('getActivitySnapshot', []), [rpc]));

  useReloadWhenMoved(contextMeasures, reload);

  return (
    <Page title="Activity" onRefresh={reload}>
      <Loaded from={resource} retry={reload}>
        {({ fill, spend, telemetry, latest, log }) => {
          const window = fill?.window ?? null;
          const segments = latest?.context?.segments ?? [];
          const whole = segments.reduce((sum, { chars }) => sum + chars, 0);

          return (
            <>
              <View style={{ flexDirection: 'row', gap: 9, paddingHorizontal: SPACE.edge - 4 }}>
                <Figure value={spend.total.usd === undefined ? 'No price' : fmtUsd(spend.total.usd)} label="spent" />
                <Figure value={count(usageTotal(spend.total.usage) ?? 0)} label="tokens" />
                <Figure value={count(spend.total.calls)} label="model calls" />
              </View>
              {fill !== null && (
                <View style={{ paddingHorizontal: SPACE.edge, gap: 9 }}>
                  <View style={{ flexDirection: 'row' }}><Text kind="label" ink="text2" style={{ flex: 1 }}>What it holds in mind</Text><Text kind="quiet" ink="text3" tabular>{window === null ? count(fill.tokens) : `${count(fill.tokens)} of ${count(window)}`}</Text></View>
                  {window !== null && <Bar share={fill.tokens / window} />}
                  {segments.toSorted((a, b) => b.chars - a.chars).slice(0, 6).map(({ label, chars }, at) => <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}><View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: palette.hues[at] ?? palette.text3 }} /><Text kind="quiet" ink="text2" style={{ flex: 1 }}>{label.charAt(0).toUpperCase() + label.slice(1)}</Text><Text kind="quiet" ink="text3" tabular>{`${String(Math.round((chars / Math.max(1, whole)) * 100))}%`}</Text></View>)}
                </View>
              )}
              {spend.producers.length > 0 && <Group title="Where it went">{spend.producers.map((producer) => <Item key={producer.source} title={SPEND_SOURCE_LABEL[producer.source]} about={`${count(producer.calls)} calls, ${count(usageTotal(producer.usage) ?? 0)} tokens`} value={producer.usd === undefined ? null : fmtUsd(producer.usd)} />)}</Group>}
              {telemetry.steps > 0 && telemetry.pricedSteps > 0 && <Text kind="quiet" ink="text3" style={{ paddingHorizontal: SPACE.edge }}>{`The last ${String(telemetry.steps)} steps cost ${fmtUsd(telemetry.usd)}.`}</Text>}
              {log.length > 0 && <Group title="What happened">{log.slice(0, 60).map((entry, at) => <Item key={`${String(entry.createdAt)}-${String(at)}`} title={said(entry.event)} about={entry.detail} value={entry.elapsedMs > 0 ? span(entry.elapsedMs) : timeAgo(entry.createdAt)} />)}</Group>}
            </>
          );
        }}
      </Loaded>
    </Page>
  );
}
