import { useEffect, useRef } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, withSpring, withTiming } from 'react-native-reanimated';
import { ISLAND, useHead, WING } from './Ears';
import { Face, type Worker } from './Face';
import { useBreath } from './motion';
import { Press } from './Press';
import { Text } from './Text';
import { feel } from './feel';
import { usePalette } from './theme';

/** The Dynamic Island, drawn wider while agents work: two of their faces on one side of it, how many they are on the other. */
export function Wings({ workers, onOpen }: { workers: readonly Worker[]; onOpen: () => void }) {
  const palette = usePalette();
  const { island } = useHead();
  const still = useReducedMotion();
  const out = workers.length > 0;
  const breath = useBreath(out);
  const was = useRef(out);

  useEffect(() => {
    if (was.current !== out) feel.soft();
    was.current = out;
  }, [out]);

  const reach = useAnimatedStyle(() => {
    const width = out ? ISLAND.width - 8 + WING * 2 : ISLAND.width - 12;

    return { width: still ? width : withSpring(width, { damping: 17, stiffness: 190 }), opacity: withTiming(out ? 1 : 0, { duration: 180 }) };
  }, [out, still]);

  if (!island) return null;

  return (
    <View pointerEvents={out ? 'box-none' : 'none'} accessibilityElementsHidden={!out} style={{ position: 'absolute', top: ISLAND.top, left: 0, right: 0, alignItems: 'center', zIndex: 6 }}>
      <Animated.View style={[{ height: ISLAND.height, borderRadius: ISLAND.height / 2, overflow: 'hidden', backgroundColor: '#000000' }, reach]}>
        <Press onPress={onOpen} accessibilityLabel={`${String(workers.length)} ${workers.length === 1 ? 'agent' : 'agents'} working`} testID="island" style={{ flex: 1, flexDirection: 'row', justifyContent: 'space-between' }}>
          <View style={{ width: WING, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}>
            {workers.slice(0, 2).map((worker, at) => <View key={worker.key} style={{ marginLeft: at === 0 ? 0 : -10, borderRadius: 9, backgroundColor: '#000000' }}><Face agent={worker} size={22} /></View>)}
          </View>
          <View style={{ width: WING, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 }}>
            <Text tabular allowFontScaling={false} style={{ color: '#ffffff', fontSize: 16, lineHeight: 20, fontWeight: '700' }}>{workers.length}</Text>
            <Animated.View style={[{ width: 6, height: 6, borderRadius: 3, backgroundColor: palette.accent }, breath]} />
          </View>
        </Press>
      </Animated.View>
    </View>
  );
}
