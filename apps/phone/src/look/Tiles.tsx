import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useBreath } from './motion';
import { SPACE, usePalette } from './theme';

/** Rows that have not come yet, in the shape they will have. */
export function Tile({ rows }: { rows: number }) {
  const palette = usePalette();
  const breath = useBreath(true, 0.5);

  return (
    <Animated.View accessibilityLabel="Loading" style={[{ gap: 18, paddingHorizontal: SPACE.edge }, breath]}>
      {Array.from({ length: rows }, (_, at) => (
        <View key={at} style={{ flexDirection: 'row', gap: 13, alignItems: 'center' }}>
          <View style={{ width: 44, height: 44, borderRadius: 13, backgroundColor: palette.fill }} />
          <View style={{ flex: 1, gap: 8 }}><View style={{ width: `${38 + (at * 17) % 34}%`, height: 13, borderRadius: 6, backgroundColor: palette.fill }} /><View style={{ width: `${62 + (at * 11) % 30}%`, height: 11, borderRadius: 6, backgroundColor: palette.fill }} /></View>
        </View>
      ))}
    </Animated.View>
  );
}
