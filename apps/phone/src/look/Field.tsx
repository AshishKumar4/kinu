import { Platform, TextInput, View, type TextInputProps } from 'react-native';
import { Icon } from './Icon';
import { useTextStyle, type TextKind } from './Text';
import { SPACE, usePalette } from './theme';

export interface FieldProps extends TextInputProps {
  readonly label: string;
  readonly kind?: TextKind;
}

/** Where one writes, without what is around it. A line height on it would push its words off their middle on an iPhone. */
export function Bare({ label, kind = 'chat', style, multiline = false, ...rest }: FieldProps) {
  const palette = usePalette();
  const face = useTextStyle(kind);

  return (
    <TextInput accessibilityLabel={label} placeholderTextColor={palette.text3} selectionColor={palette.accent} keyboardAppearance={palette.mode} multiline={multiline} {...rest}
      style={[face, { color: palette.text }, !multiline && { lineHeight: undefined }, Platform.OS === 'web' && { outlineWidth: 0 }, style]} />
  );
}

export function Field({ style, ...rest }: FieldProps) {
  const palette = usePalette();

  return <Bare {...rest} style={[{ borderRadius: 18, borderCurve: 'continuous', backgroundColor: palette.surface, paddingHorizontal: 15, paddingVertical: 13 }, style]} />;
}

export function Search({ value, onChange, label, autoFocus = false }: { value: string; onChange: (words: string) => void; label: string; autoFocus?: boolean }) {
  const palette = usePalette();

  return (
    <View style={{ marginHorizontal: SPACE.edge - 4, height: 46, borderRadius: 23, backgroundColor: palette.fill, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 15, gap: 9 }}>
      <Icon name="search" size={16} color={palette.text3} />
      <Bare label={label} value={value} onChangeText={onChange} placeholder={label} autoFocus={autoFocus} autoCapitalize="none" autoCorrect={false} clearButtonMode="while-editing" returnKeyType="search" style={{ flex: 1, height: 46 }} />
    </View>
  );
}
