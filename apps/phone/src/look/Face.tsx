import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import type { PanelAgent } from 'kinu';
import { useBreath } from './motion';
import { clear, usePalette } from './theme';

export type Worker = Pick<PanelAgent, 'key' | 'colour' | 'activity'>;

/** An agent's face: two eyes in its own colour, open while it works. */
export function Face({ agent, size = 42 }: { agent: Pick<Worker, 'colour' | 'activity'>; size?: number }) {
  const palette = usePalette();
  const hue = palette.hues[agent.colour % palette.hues.length] ?? palette.accent;
  const awake = agent.activity === 'working';
  const breath = useBreath(awake, 0.35);
  const eye = { width: size * 0.13, height: awake ? size * 0.24 : size * 0.07, borderRadius: size * 0.07, backgroundColor: hue };

  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.36, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', backgroundColor: clear(hue, 0.18) }}>
      <Animated.View style={[{ flexDirection: 'row', gap: size * 0.17 }, breath]}><View style={eye} /><View style={eye} /></Animated.View>
    </View>
  );
}
