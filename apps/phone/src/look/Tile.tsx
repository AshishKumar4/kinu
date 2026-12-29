import { View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import Animated from 'react-native-reanimated';
import { useBreath } from './motion';
import { Text } from './Text';
import { clear, hueOf, usePalette } from './theme';

/** A workspace's own mark where it has one, else its first letter in its own colour. */
export function WorkspaceTile({ name, title, logo, size = 44, working = false }: { name: string; title: string; logo?: string | null; size?: number; working?: boolean }) {
  const palette = usePalette();
  const hue = hueOf(palette, name);
  const breath = useBreath(working, 0.25);
  const corner = Math.round(size * 0.3);

  return (
    <View style={{ width: size, height: size }}>
      <View style={{ width: size, height: size, borderRadius: corner, borderCurve: 'continuous', overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: clear(hue, palette.mode === 'dark' ? 0.17 : 0.14) }}>
        {logo == null || logo === ''
          ? <Text allowFontScaling={false} style={{ color: hue, fontSize: size * 0.43, lineHeight: size * 0.56, fontWeight: '700' }}>{(/^\p{L}|^\S/u.exec(title.trim())?.[0] ?? 'K').toUpperCase()}</Text>
          : <SvgXml xml={logo} width={size * 0.7} height={size * 0.7} />}
      </View>
      {working && <Animated.View style={[{ position: 'absolute', right: -2, bottom: -2, width: 12, height: 12, borderRadius: 6, backgroundColor: palette.accent, borderWidth: 2.5, borderColor: palette.bg }, breath]} />}
    </View>
  );
}
