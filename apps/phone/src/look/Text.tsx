import { Platform, Text as NativeText, type TextProps, type TextStyle } from 'react-native';
import { sizeSetting } from './settings';
import { usePalette, type Palette } from './theme';

/** iOS's own faces: they follow Dynamic Type and Bold Text, and nothing has to load. */
export const MONO = Platform.select({ ios: 'ui-monospace', default: 'ui-monospace, "SF Mono", Menlo, monospace' });

const KINDS = {
  hero: { fontSize: 31, lineHeight: 36, fontWeight: '700', letterSpacing: -0.7 },
  title: { fontSize: 22, lineHeight: 27, fontWeight: '700', letterSpacing: -0.35 },
  head: { fontSize: 17, lineHeight: 22, fontWeight: '600', letterSpacing: -0.25 },
  row: { fontSize: 16, lineHeight: 21, fontWeight: '600', letterSpacing: -0.2 },
  body: { fontSize: 15, lineHeight: 21, fontWeight: '400', letterSpacing: -0.1 },
  chat: { fontSize: 16.5, lineHeight: 25, fontWeight: '400', letterSpacing: -0.15 },
  quiet: { fontSize: 14, lineHeight: 19, fontWeight: '400', letterSpacing: -0.05 },
  label: { fontSize: 13, lineHeight: 17, fontWeight: '600', letterSpacing: 0 },
  meta: { fontSize: 12.5, lineHeight: 16, fontWeight: '400', letterSpacing: 0 },
  mono: { fontSize: 13, lineHeight: 19, fontFamily: MONO },
} as const satisfies Record<string, TextStyle>;

export type TextKind = keyof typeof KINDS;

/** What is read grows with the reader's choice; what names and counts things keeps its place. */
const READ: ReadonlySet<TextKind> = new Set(['body', 'chat', 'quiet', 'mono']);

export function useTextStyle(kind: TextKind): TextStyle {
  const size = Number(sizeSetting.useValue());
  const style = KINDS[kind];

  return size === 1 || !READ.has(kind) ? style : { ...style, fontSize: style.fontSize * size, lineHeight: style.lineHeight * size };
}

type Ink = { [Name in keyof Palette]: Palette[Name] extends string ? Name : never }[keyof Palette];

export interface KinuTextProps extends TextProps {
  readonly kind?: TextKind;
  readonly ink?: Ink;
  /** Numbers that change in place keep their width. */
  readonly tabular?: boolean;
}

export function Text({ kind = 'body', ink = 'text', tabular = false, style, ...rest }: KinuTextProps) {
  const palette = usePalette();
  const face = useTextStyle(kind);

  return (
    <NativeText maxFontSizeMultiplier={1.6} {...rest}
      style={[face, { color: palette[ink] }, tabular && { fontVariant: ['tabular-nums'] }, style]} />
  );
}
