import Svg, { Path } from 'react-native-svg';
import { MARK, MARK_TONES } from 'kinu';
import { usePalette } from './theme';

export function Mark({ size }: { size: number }) {
  const tones = MARK_TONES[usePalette().mode];

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityLabel="Kinu">
      <Path fill={tones.stem} d={MARK.stem} /><Path fill={tones.upper} d={MARK.upper} /><Path fill={tones.lower} d={MARK.lower} />
    </Svg>
  );
}
