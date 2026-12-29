import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { MARK } from 'kinu';

export function Mark({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" accessibilityLabel="Kinu">
      <Defs>
        {MARK.map(({ d, from, to, silk }, at) => (
          <LinearGradient key={d} id={`silk${String(at)}`} gradientUnits="userSpaceOnUse" x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]}>
            {silk.map((colour, step) => <Stop key={colour} offset={step / (silk.length - 1)} stopColor={colour} />)}
          </LinearGradient>
        ))}
      </Defs>
      {MARK.map(({ d }, at) => <Path key={d} d={d} fill={`url(#silk${String(at)})`} />)}
    </Svg>
  );
}
