import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, View, type StyleProp, type ViewStyle } from 'react-native';
import { clear, usePalette } from './theme';

interface GlassProps { readonly style?: StyleProp<ViewStyle>; readonly line?: string; readonly children: ReactNode }

function Solid({ style, line, children }: GlassProps) {
  const palette = usePalette();

  return <View style={[{ backgroundColor: palette.composerBg, borderWidth: 1, borderColor: line ?? clear(palette.text, 0.1), shadowColor: '#000000', shadowOpacity: palette.mode === 'dark' ? 0.45 : 0.12, shadowRadius: 22, shadowOffset: { width: 0, height: 9 } }, style]}>{children}</View>;
}

/** Apple's glass, unless the phone's person asked it not to show things through others. */
function Clear(props: GlassProps) {
  const palette = usePalette();
  const [solid, setSolid] = useState(true);

  useEffect(() => {
    const seen = AccessibilityInfo.addEventListener('reduceTransparencyChanged', setSolid);

    AccessibilityInfo.isReduceTransparencyEnabled().then(setSolid, () => { setSolid(true); });

    return () => { seen.remove(); };
  }, []);

  if (solid) return <Solid {...props} />;

  return <GlassView glassEffectStyle="regular" tintColor={clear(palette.composerBg, 0.62)} style={[props.line !== undefined && { borderWidth: 1, borderColor: props.line }, props.style]}>{props.children}</GlassView>;
}

/** What floats over a page. */
export const Glass = isLiquidGlassAvailable() ? Clear : Solid;
