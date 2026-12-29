import type { ReactNode } from 'react';
import { Platform, type LayoutChangeEvent, type StyleProp, View, type ViewStyle } from 'react-native';
import { KeyboardStickyView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SPACE } from './theme';

/** The box one writes in, and the one on Home that opens it: one shape, so nothing moves from one to the other. */
export const BOX = { side: SPACE.edge - 4, inset: 7, round: 38, radius: 26, words: 11 } as const;

/** What it keeps from what is under it: the keyboard, or the tabs. */
const GAP = 8;

/** How far a page's foot stands from the screen's edge, and how much less than the keyboard it rises over one. */
export function useFoot() {
  const rest = Math.max(useSafeAreaInsets().bottom - 6, 10);

  return { rest, under: rest - GAP };
}

/** Where a box over the tabs stands. The phone counts its tab bar in the safe area; the bar drawn in a browser it does not. */
export function useOverTabs(): number {
  return useSafeAreaInsets().bottom + GAP + (Platform.OS === 'web' ? 42 : 0);
}

/** What stands at a page's foot, and over the keyboard while there is one. */
export function Foot({ style, onLayout, children }: { style?: StyleProp<ViewStyle>; onLayout?: (event: LayoutChangeEvent) => void; children: ReactNode }) {
  const { rest, under } = useFoot();

  return (
    <KeyboardStickyView offset={{ closed: 0, opened: under }} style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
      <View {...(onLayout !== undefined && { onLayout })} style={[{ paddingHorizontal: BOX.side, paddingBottom: rest }, style]}>{children}</View>
    </KeyboardStickyView>
  );
}
