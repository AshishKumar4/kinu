import Svg, { Path } from 'react-native-svg';
import { MARK } from 'kinu';
import { usePalette } from './theme';

export function Mark({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityLabel="Kinu">
      <Path fill={usePalette().accent} d={MARK} />
    </Svg>
  );
}
