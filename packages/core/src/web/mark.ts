/**
 * Kinu's mark: a K of silk, its stem and two petals that open as く (ku) does. Filled outlines on a 24-unit grid, so a
 * page can hold any number of copies with no mask or id between them.
 */
export const MARK = {
  stem: 'M3 6.7A4.2 4.2 0 0 1 7.2 2.5H8.1V17.3A4.2 4.2 0 0 1 3.9 21.5H3Z',
  upper: 'M9.3 11.45V9.8A9.6 7.3 0 0 1 18.9 2.5H21V4.15A9.6 7.3 0 0 1 11.4 11.45Z',
  lower: 'M9.3 12.55H11.4A9.6 7.3 0 0 1 21 19.85V21.5H18.9A9.6 7.3 0 0 1 9.3 14.2Z',
} as const;

/** Its colours where they are declared: the light falls on the stem, and the lower petal lies in shade. */
export const MARK_TONES = {
  dark: { stem: '#F6D7A4', upper: '#E0A458', lower: '#AE6F24' },
  light: { stem: '#D9983F', upper: '#BE7D1D', lower: '#8A560E' },
} as const satisfies Record<'dark' | 'light', Record<keyof typeof MARK, string>>;
