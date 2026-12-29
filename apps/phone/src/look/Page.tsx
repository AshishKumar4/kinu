import { useRouter } from 'expo-router';
import { useEffect, type ReactNode } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, Switch, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { AsyncResource } from 'kinu';
import { Ears, useHead } from './Ears';
import { Icon, type IconName } from './Icon';
import { Button, IconButton, Press } from './Press';
import { Text } from './Text';
import { Tile } from './Tiles';
import { SPACE, usePalette } from './theme';

/** A screen one came to from another: its way back and its name beside the island, and what it holds under them. */
export function Page({ title, about, right, onRefresh, refreshing = false, back = true, foot, children }: {
  title: string; about?: string; right?: ReactNode; onRefresh?: () => void; refreshing?: boolean; back?: boolean; foot?: ReactNode; children: ReactNode;
}) {
  const palette = usePalette();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height } = useHead();

  return (
    <View style={{ flex: 1, backgroundColor: palette.bg }}>
      <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" automaticallyAdjustKeyboardInsets contentContainerStyle={{ paddingTop: height + 18, paddingBottom: insets.bottom + (back ? 40 : 110), gap: 24 }}
        refreshControl={onRefresh === undefined ? undefined : <RefreshControl refreshing={refreshing} progressViewOffset={height} tintColor={palette.accent} onRefresh={onRefresh} />}>
        <View style={{ paddingHorizontal: SPACE.edge, gap: 4 }}><Text kind="hero" accessibilityRole="header" numberOfLines={2}>{title}</Text>{about !== undefined && <Text kind="body" ink="text2">{about}</Text>}</View>
        {children}
      </ScrollView>
      <Ears left={back ? <IconButton name="back" label="Back" size={36} color={palette.text} style={{ marginLeft: -6 }} onPress={() => { router.back(); }} /> : null} right={right} />
      {foot}
    </View>
  );
}

/** Rows that belong together, under what they are. */
export function Group({ title, note, children, style }: { title?: string; note?: string; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const palette = usePalette();

  return (
    <View style={[{ gap: 8, paddingHorizontal: SPACE.edge - 4 }, style]}>
      {title !== undefined && <Text kind="label" ink="text2" style={{ paddingHorizontal: 5 }}>{title}</Text>}
      <View style={{ borderRadius: 21, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: palette.surface }}>{children}</View>
      {note !== undefined && <Text kind="meta" ink="text3" style={{ paddingHorizontal: 5, lineHeight: 17 }}>{note}</Text>}
    </View>
  );
}

interface ItemProps {
  readonly icon?: IconName;
  readonly iconColor?: string;
  readonly lead?: ReactNode;
  readonly title: string;
  readonly about?: string | null;
  readonly aboutLines?: number;
  readonly value?: string | null;
  readonly danger?: boolean;
  readonly onPress?: (() => void) | undefined;
  readonly trail?: ReactNode;
  readonly chosen?: boolean;
}

export function Item({ icon, iconColor, lead, title, about, aboutLines = 2, value, danger = false, onPress, trail, chosen }: ItemProps) {
  const palette = usePalette();

  const inside = (
    <>
      {lead ?? (icon !== undefined && <Icon name={icon} size={18} color={iconColor ?? (danger ? palette.danger : palette.text2)} />)}
      <View style={{ flex: 1, gap: 1.5 }}>
        <Text kind="row" ink={danger ? 'danger' : 'text'} numberOfLines={1} style={{ fontWeight: '500' }}>{title}</Text>
        {about != null && about !== '' && <Text kind="quiet" ink="text3" numberOfLines={aboutLines}>{about}</Text>}
      </View>
      {value != null && <Text kind="body" ink="text3" numberOfLines={1} tabular style={{ maxWidth: '46%' }}>{value}</Text>}
      {trail}
      {chosen === true && <Icon name="check" size={15} color={palette.accent} weight="bold" />}
      {onPress !== undefined && trail === undefined && chosen === undefined && !danger && <Icon name="next" size={11} color={palette.text3} weight="semibold" />}
    </>
  );

  const row = { flexDirection: 'row', alignItems: 'center', gap: 13, minHeight: 53, paddingHorizontal: 15, paddingVertical: 10 } as const;

  if (onPress === undefined) return <View style={row}>{inside}</View>;

  return <Press look="row" onPress={onPress} accessibilityLabel={[title, value, about].filter(Boolean).join(', ')} style={row}>{inside}</Press>;
}

export function Toggle({ icon, title, about, on, onChange, busy = false }: { icon?: IconName; title: string; about?: string; on: boolean; onChange: (on: boolean) => void; busy?: boolean }) {
  const palette = usePalette();

  return <Item {...(icon !== undefined && { icon })} title={title} about={about} aboutLines={4} trail={<Switch value={on} disabled={busy} onValueChange={onChange} accessibilityLabel={title} trackColor={{ true: palette.accentFill, false: palette.border }} />} />;
}

/** What a read shows: what it holds, what it held when it last could, that it is coming, or why it is not. */
export function Loaded<T>({ from, retry, children, rows = 5 }: { from: AsyncResource<T>; retry: () => void; children: (value: T) => ReactNode; rows?: number }) {
  if (from.status === 'loading') return <Tile rows={rows} />;

  if (from.status === 'ready') return children(from.value);

  return <>{from.last !== null && children(from.last)}<Trouble words={from.message} retry={retry} /></>;
}

/** What Expo's `fetch` says of a request that reached nobody. */
const CUT_OFF = /^fetch failed/u;

const AGAIN_MS = 4000;

/** Why something is not here. Cut off, it asks again by itself until the signal is back. */
export function Trouble({ words, retry }: { words: string; retry?: () => void }) {
  const palette = usePalette();
  const cutOff = CUT_OFF.test(words) && retry !== undefined;

  useEffect(() => {
    if (!cutOff) return undefined;
    const asking = setInterval(retry, AGAIN_MS);

    return () => { clearInterval(asking); };
  }, [cutOff, retry]);

  if (cutOff) return <Empty icon="offline" words="No connection to Kinu. This comes back by itself." />;

  return (
    <View style={{ marginHorizontal: SPACE.edge - 4, padding: 15, gap: 11, borderRadius: 21, borderCurve: 'continuous', backgroundColor: palette.dangerTint }}>
      <Text kind="body" selectable>{words}</Text>
      {retry !== undefined && <Button label="Try again" icon="retry" onPress={retry} style={{ alignSelf: 'flex-start' }} />}
    </View>
  );
}

export function Empty({ icon, words }: { icon: IconName; words: string }) {
  const palette = usePalette();

  return <View style={{ alignItems: 'center', gap: 12, paddingVertical: 42, paddingHorizontal: 44 }}><Icon name={icon} size={30} color={palette.text3} weight="regular" /><Text kind="body" ink="text3" style={{ textAlign: 'center' }}>{words}</Text></View>;
}

export function Busy() {
  const palette = usePalette();

  return <ActivityIndicator color={palette.text3} style={{ padding: 20 }} />;
}

/** A few choices of one thing, side by side. */
export function Choices<T extends string>({ value, onChange, options }: { value: T; onChange: (value: T) => void; options: readonly { readonly value: T; readonly label: string; readonly count?: number }[] }) {
  const palette = usePalette();

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 7, paddingHorizontal: SPACE.edge - 4 }}>
      {options.map((option) => {
        const on = option.value === value;

        return (
          <Press key={option.value} onPress={() => { onChange(option.value); }} accessibilityState={{ selected: on }} accessibilityLabel={option.label} style={{ height: 36, paddingHorizontal: 15, borderRadius: 18, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: on ? palette.accentFill : palette.fill }}>
            <Text kind="label" ink={on ? 'accentOn' : 'text2'} style={{ fontSize: 14 }}>{option.label}</Text>{option.count !== undefined && option.count > 0 && <Text kind="meta" ink={on ? 'accentOn' : 'text3'} tabular>{option.count}</Text>}
          </Press>
        );
      })}
    </ScrollView>
  );
}
