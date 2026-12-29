import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { clear, usePalette } from './theme';

/** The Dynamic Island as every iPhone that has one draws it, in points: measured on an iPhone 18 Pro Max. */
export const ISLAND = { width: 104, top: 14, height: 37 } as const;

/** How far the island reaches out on each side while agents work. */
export const WING = 40;

/** A phone with an island keeps at least this much of its top for it. */
const ISLAND_INSET = 59;

export function useHead() {
  const { top } = useSafeAreaInsets();
  const island = top >= ISLAND_INSET;

  return { island, height: island ? top : top + 50 };
}

/**
 * A screen's head, in the space beside the island: what the screen is on its left, what it can do on its right. On a phone
 * without one it is a bar. What scrolls goes under it and fades.
 */
export function Ears({ left, right, glow, wide = false }: { left: ReactNode; right?: ReactNode; glow?: string; wide?: boolean }) {
  const palette = usePalette();
  const { width } = useWindowDimensions();
  const { top } = useSafeAreaInsets();
  const { island, height } = useHead();
  const side = island ? (width - ISLAND.width) / 2 - (wide ? WING : 0) : undefined;

  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: height + 26, zIndex: 5 }}>
      <LinearGradient pointerEvents="none" colors={[palette.bg, clear(palette.bg, 0.94), clear(palette.bg, 0)]} locations={[0, 0.7, 1]} style={{ position: 'absolute', inset: 0 }} />
      {glow !== undefined && <LinearGradient pointerEvents="none" colors={[clear(glow, palette.mode === 'dark' ? 0.24 : 0.17), clear(glow, 0)]} style={{ position: 'absolute', inset: 0 }} />}
      <View pointerEvents="box-none" style={island
        ? { position: 'absolute', top: ISLAND.top - 3, left: 0, right: 0, height: ISLAND.height + 6, flexDirection: 'row', justifyContent: 'space-between' }
        : { position: 'absolute', top, left: 0, right: 0, height: 50, flexDirection: 'row', justifyContent: 'space-between' }}>
        <View pointerEvents="box-none" style={{ width: side, flexShrink: 1, flexGrow: island ? 0 : 1, flexDirection: 'row', alignItems: 'center', paddingLeft: island ? 14 : 10, paddingRight: 4 }}>{left}</View>
        <View pointerEvents="box-none" style={{ width: side, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', paddingRight: island ? 14 : 10, paddingLeft: 4 }}>{right}</View>
      </View>
    </View>
  );
}
