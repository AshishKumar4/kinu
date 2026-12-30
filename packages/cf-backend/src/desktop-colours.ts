import { DEFAULT_THEME, THEME_TOKENS } from '@kinu.run/core';

const { dark } = THEME_TOKENS[DEFAULT_THEME];

/** What a workspace's desktop wears (`DesktopColours`, @kinu.run/devbox): the dark of Kinu's own theme. */
export const KINU_DESKTOP = {
  ground: dark['--c-bg'], panel: dark['--c-sidebar'], surface: dark['--c-surface'], fill: dark['--c-fill'], overlay: dark['--c-overlay'], line: dark['--c-border'],
  faint: dark['--c-border-strong'], quiet: dark['--c-text-3'], soft: dark['--c-text-2'], text: dark['--c-text'], accent: dark['--c-accent'],
};
