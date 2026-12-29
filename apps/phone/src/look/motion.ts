import { useEffect } from 'react';
import { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

/** A slow breath for what works now. It stands still when the phone asks for less motion. */
export function useBreath(on: boolean, low = 0.42) {
  const still = useReducedMotion();
  const light = useSharedValue(1);

  useEffect(() => {
    if (on && !still) light.value = withRepeat(withTiming(low, { duration: 1150, easing: Easing.inOut(Easing.quad) }), -1, true);
    else light.value = 1;

    return () => { cancelAnimation(light); };
  }, [on, still, light, low]);

  return useAnimatedStyle(() => ({ opacity: light.value }));
}
