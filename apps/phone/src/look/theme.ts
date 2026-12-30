import { useColorScheme } from 'react-native';
import { THEME_TOKENS, type ThemeName } from 'kinu';
import { modeSetting, paletteSetting } from './settings';

type Mode = 'light' | 'dark';

type Tokens = (typeof THEME_TOKENS)[ThemeName][Mode];

function names(tokens: Tokens, name: string): name is keyof Tokens {
  return Object.hasOwn(tokens, name);
}

/** A token's own value: one may name another. */
function resolved(tokens: Tokens, name: keyof Tokens): string {
  const value = tokens[name];
  const named = /^var\((--[\w-]+)\)$/u.exec(value)?.[1];

  return named !== undefined && names(tokens, named) ? resolved(tokens, named) : value;
}

/** What the phone draws beyond Kinu's own tokens: a colour for each kind of work, and for code. */
const OWN = {
  dark: {
    web: '#9DB7F2', memory: '#E59ABB',
    keyword: '#F0A98B', string: '#A8D09A', number: '#E4CE63', type: '#8CC6EA', call: '#E8B676', comment: '#86837E', mark: '#B4B1AB',
  },
  light: {
    web: '#3D5CA6', memory: '#983C68',
    keyword: '#A3402A', string: '#2D6C3C', number: '#765B00', type: '#1E608D', call: '#7F5210', comment: '#6F6C67', mark: '#57544F',
  },
} as const;

/** Each workspace has a colour of its own, from its name: its tile, and the light behind its chat's head. */
const HUES = {
  dark: ['#E0A458', '#7CCD8E', '#7EBCE8', '#B9A5F0', '#EF9A8B', '#E59ABB', '#79CFC4', '#D9CB6B'],
  light: ['#A86A12', '#2F7D46', '#2A6999', '#6A53B0', '#B04D3C', '#983C68', '#1F7A72', '#7A6500'],
} as const;

function paletteOf(theme: ThemeName, mode: Mode) {
  const tokens = THEME_TOKENS[theme][mode];
  const of = (name: keyof Tokens) => resolved(tokens, name);

  return {
    mode,
    bg: of('--c-bg'), sunken: of('--c-sunken'), surface: of('--c-surface'), field: of('--c-field'), fill: of('--c-fill'), overlay: of('--c-overlay'),
    border: of('--c-border'), dash: of('--c-dash'), pressed: of('--c-pressed'), hover: of('--c-hover'), selected: of('--c-selected'),
    text: of('--c-text'), text2: of('--c-text-2'), text3: of('--c-text-3'),
    accent: of('--c-accent'), accentFill: of('--c-accent-fill'), accentFg: of('--c-accent-fg'), accentOn: of('--c-accent-on'),
    success: of('--c-success'), warning: of('--c-warning'), danger: of('--c-danger'), info: of('--c-info'),
    successTint: of('--c-success-tint'), warningTint: of('--c-warning-tint'), dangerTint: of('--c-danger-tint'), infoTint: of('--c-info-tint'), dangerOn: of('--c-danger-on'),
    userBg: of('--c-user-bg'), userBorder: of('--c-user-border'), composerBg: of('--c-composer-bg'), scrim: of('--c-scrim'),
    buttonBg: of('--c-button-bg'), buttonLine: of('--c-button-line'),
    ...OWN[mode],
    hues: HUES[mode],
  };
}

export type Palette = ReturnType<typeof paletteOf>;

const PALETTES = {
  violet: { dark: paletteOf('violet', 'dark'), light: paletteOf('violet', 'light') },
  graphite: { dark: paletteOf('graphite', 'dark'), light: paletteOf('graphite', 'light') },
  warm: { dark: paletteOf('warm', 'dark'), light: paletteOf('warm', 'light') },
} satisfies Record<ThemeName, Record<Mode, Palette>>;

export function usePalette(): Palette {
  const device = useColorScheme();
  const chosen = modeSetting.useValue();
  const theme = paletteSetting.useValue();
  const own = device === 'light' ? 'light' : 'dark';
  const mode = chosen === 'system' ? own : chosen;

  return PALETTES[theme][mode];
}

export function hueOf(palette: Palette, name: string): string {
  let sum = 7;

  for (const letter of name) sum = (sum * 31 + (letter.codePointAt(0) ?? 0)) >>> 0;

  return palette.hues[sum % palette.hues.length] ?? palette.accent;
}

/** `#rrggbb` seen through. */
export function clear(hex: string, alpha: number): string {
  const channels = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/iu.exec(hex);

  return channels === null ? hex : `rgba(${channels.slice(1).map((each) => String(Number.parseInt(each, 16))).join(',')},${String(alpha)})`;
}

export const SPACE = { edge: 18, gap: 12, tile: 16 } as const;

export const RADIUS = { control: 10, tile: 16, sheet: 26, pill: 999 } as const;
