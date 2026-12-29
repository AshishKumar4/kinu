import { useCallback, useRef } from 'react';
import { View } from 'react-native';
import { account, fmtUsd, limitHeading, limitWindowText, usageTotal, useAsyncResource, type LimitWindow } from 'kinu';
import { Bar } from '~/look/Bar';
import { count } from '~/look/format';
import { Empty, Group, Item, Loaded, Page } from '~/look/Page';
import { Text } from '~/look/Text';
import { SPACE, usePalette } from '~/look/theme';

function shareOf({ usedPercent, used, limit }: LimitWindow): number | null {
  if (usedPercent !== undefined) return usedPercent / 100;

  return used !== undefined && limit !== undefined && limit > 0 ? used / limit : null;
}

export default function Usage() {
  const palette = usePalette();
  const again = useRef(false);

  const { resource, reload } = useAsyncResource(useCallback(() => {
    const refresh = again.current;

    again.current = true;

    return account.getAccountUsage(refresh);
  }, []));

  return (
    <Page title="Usage" about="Across every workspace" onRefresh={reload}>
      <Loaded from={resource} retry={reload}>
        {({ accounts, limits = [], limitsUnread = [] }) => {
          const now = Date.now();

          return (
            <>
              {limits.map((report) => (
                <View key={`${report.provider}-${report.account}`} style={{ marginHorizontal: SPACE.edge - 4, padding: 16, gap: 14, borderRadius: 24, borderCurve: 'continuous', backgroundColor: palette.surface }}>
                  <Text kind="head">{limitHeading(report, now)}</Text>
                  {report.windows.map((window) => {
                    const share = shareOf(window);

                    return <View key={window.name} style={{ gap: 7 }}><Text kind="quiet" ink="text2" tabular>{limitWindowText(window, now)}</Text>{share !== null && <Bar share={share} />}</View>;
                  })}
                  {report.windows.length === 0 && <Text kind="quiet" ink="text3">It reports no limit.</Text>}
                </View>
              ))}
              {limitsUnread.length > 0 && <Text kind="quiet" ink="text3" style={{ paddingHorizontal: SPACE.edge }}>{`Kinu could not read ${String(limitsUnread.length)} of your accounts just now.`}</Text>}
              {accounts.length > 0 && (
                <Group title="Used so far">
                  {accounts.map((row) => <Item key={`${row.provider ?? ''}-${row.account ?? ''}`} title={row.provider === null ? 'No account recorded' : [row.provider, row.account].filter(Boolean).join(', ')} about={`${count(row.calls)} calls, ${count(usageTotal(row.usage) ?? 0)} tokens`} value={row.usd === undefined ? null : fmtUsd(row.usd)} />)}
                </Group>
              )}
              {accounts.length === 0 && limits.length === 0 && <Empty icon="usage" words="Usage shows here once an agent has asked a model." />}
            </>
          );
        }}
      </Loaded>
    </Page>
  );
}
