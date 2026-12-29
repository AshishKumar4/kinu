import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, type PressableProps, type StyleProp, type ViewStyle, View } from 'react-native';
import { useLabelledStep } from 'kinu';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';
import { feel } from './feel';
import { RADIUS, usePalette } from './theme';

export interface PressProps extends Omit<PressableProps, 'style' | 'children'> {
  readonly style?: StyleProp<ViewStyle>;
  readonly children?: ReactNode;
  /** `row` darkens under the finger, as a list does; everything else dims. */
  readonly look?: 'row' | 'plain';
  /** A small tap in the hand, for what changes something. */
  readonly felt?: boolean;
}

export function Press({ style, look = 'plain', felt = false, onPress, children, ...rest }: PressProps) {
  const palette = usePalette();

  return (
    <Pressable accessibilityRole="button" {...rest}
      onPress={onPress == null ? undefined : (event) => {
        if (felt) feel.tap();
        onPress(event);
      }}
      style={({ pressed }) => [style, pressed && (look === 'row' ? { backgroundColor: palette.pressed } : { opacity: 0.55 }), rest.disabled === true && { opacity: 0.4 }]}>
      {children}
    </Pressable>
  );
}

interface ButtonProps extends Omit<PressProps, 'children' | 'look'> {
  readonly label: string;
  readonly icon?: IconName;
  readonly look?: 'primary' | 'plain' | 'quiet' | 'danger';
  readonly size?: 'regular' | 'large';
  readonly busy?: boolean;
}

export function Button({ label, icon, look = 'plain', size = 'regular', busy = false, style, disabled, ...rest }: ButtonProps) {
  const palette = usePalette();
  const ink = { primary: palette.accentOn, plain: palette.text, quiet: palette.text2, danger: palette.danger }[look];
  const ground = { primary: palette.accentFill, plain: palette.buttonBg, quiet: 'transparent', danger: palette.dangerTint }[look];

  return (
    <Press felt accessibilityLabel={label} disabled={disabled === true || busy} {...rest}
      style={[{
        height: size === 'large' ? 52 : 40, paddingHorizontal: size === 'large' ? 22 : 16, borderRadius: size === 'large' ? 17 : 13, borderCurve: 'continuous',
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, backgroundColor: ground,
        borderWidth: look === 'plain' ? 1 : 0, borderColor: palette.buttonLine,
      }, style]}>
      {busy ? <ActivityIndicator size="small" color={ink} /> : icon !== undefined && <Icon name={icon} size={size === 'large' ? 17 : 14} color={ink} weight="semibold" />}
      <Text kind={size === 'large' ? 'head' : 'label'} style={{ color: ink, fontSize: size === 'large' ? 17 : 15 }} maxFontSizeMultiplier={1.3}>{label}</Text>
    </Press>
  );
}

/** A round control with only its icon. It takes a finger's 44 points whatever it draws. */
export function IconButton({ name, label, size = 36, ground, color, ...rest }: Omit<PressProps, 'children'> & { name: IconName; label: string; size?: number; ground?: string; color?: string }) {
  const palette = usePalette();

  return (
    <Press accessibilityLabel={label} hitSlop={Math.max(0, (44 - size) / 2)} {...rest}
      style={[{ width: size, height: size, borderRadius: RADIUS.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: ground ?? 'transparent' }, rest.style]}>
      <Icon name={name} size={Math.round(size * 0.47)} color={color ?? palette.text2} weight="semibold" />
    </Press>
  );
}

/** Holds a press's work and what it said when it failed. */
export function useAct() {
  const { busy, error, run } = useLabelledStep();

  return { busy: busy !== null, problem: error, act: <T,>(work: () => Promise<T>) => { run('act', work); } };
}

export function Hairline({ inset = 0 }: { inset?: number }) {
  const palette = usePalette();

  return <View style={{ height: 0.67, marginLeft: inset, backgroundColor: palette.dash }} />;
}
