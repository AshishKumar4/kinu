/** @jsxImportSource @opentui/react */
import { join } from 'node:path';
import { useEffect } from 'react';
import { createTestRenderer, type TestRendererSetup } from '@opentui/core/testing';
import { createRoot, flushSync } from '@opentui/react';
import { describe, expect, test } from 'bun:test';
import type { ThemeName } from '@kinu.run/core';
import { scratchDir } from '@kinu.run/test-utils';

import { MessageList } from '../src/tui/messages';
import { PhaseLine, ThemePickerOverlay } from '../src/tui/overlays';
import { createFileTuiPreferenceStore } from '../src/tui/preferences';
import {
  BUILTIN_TUI_THEMES,
  useTuiTheme,
  TuiThemeProvider,
  createThemeRegistry, terminalFaceOf, type ThemePreference,
} from '../src/tui/theme';
import { TuiProductProvider, useTuiProduct } from '../src/tui/tui-shell';
import { contrastRatio, rgbHex } from './helpers/contrast';

const MID_TONE_TERMINALS = {
  dark: { 'Nord #2E3440': '#2E3440', 'Dracula #282A36': '#282A36', 'Solarized dark #002B36': '#002B36' },
  light: { 'Solarized light #FDF6E3': '#FDF6E3', 'GitHub light #FFFFFF': '#FFFFFF' },
} as const;


describe('TUI theme', () => {
  test('the theme picker commits the choice it opened on', async () => {
    const { renderer, mockInput, waitForFrame, captureCharFrame } = await createTestRenderer({ width: 100, height: 32, useThread: false });
    const root = createRoot(renderer);
    const selected = Promise.withResolvers<ThemePreference>();

    try {
      flushSync(() => root.render(
        <TuiThemeProvider>
          <ThemePickerOverlay terminal={{ width: 100, height: 32 }} accountFace={terminalFaceOf('graphite')} chosen={{ mode: 'account' }} onSelect={selected.resolve} />
        </TuiThemeProvider>,
      ));
      renderer.start();
      await waitForFrame(() => captureCharFrame().includes('Account theme'));
      mockInput.pressEnter();
      expect(await selected.promise).toEqual({ mode: 'account' });
    } finally {
      flushSync(() => root.unmount());
      renderer.destroy();
    }
  });

  test('a terminal wears what its account wears, from its first frame the next time, until a theme is picked in it', async () => {
    const path = join(scratchDir('tui-theme-account'), 'tui.json');

    /** The themes one start shows, in order, until it shows `settles`. */
    const start = async (settles: string, account: () => Promise<ThemeName | null>, act?: (update: ReturnType<typeof useTuiProduct>['updatePreferences']) => void): Promise<string[]> => {
      const { renderer, waitForFrame } = await createTestRenderer({ width: 40, height: 4, useThread: false });
      const root = createRoot(renderer);
      const shown: string[] = [];

      function Worn() {
        const { definition } = useTuiTheme();
        const { updatePreferences } = useTuiProduct();

        if (shown.at(-1) !== definition.id) shown.push(definition.id);
        useEffect(() => { act?.(updatePreferences); }, [updatePreferences]);

        return <text>{definition.id}</text>;
      }

      try {
        flushSync(() => root.render(<TuiProductProvider runtime={{ preferenceStore: createFileTuiPreferenceStore(path), accountTheme: account }}><Worn /></TuiProductProvider>));
        renderer.start();
        await waitForFrame((frame) => frame.includes(settles));
      } finally {
        flushSync(() => root.unmount());
        renderer.destroy();
      }

      return shown;
    };

    const unread = () => Promise.reject(new Error('no network'));

    expect(await start('graphite-dark-solid', async () => 'graphite')).toEqual(['kinu-dark-solid', 'graphite-dark-solid']);
    expect(await start('graphite-dark-solid', unread)).toEqual(['graphite-dark-solid']);
    await start('warm-light-solid', async () => 'graphite', (update) => { update((current) => ({ ...current, theme: { mode: 'theme', themeId: 'warm-light-solid' } })); });
    expect(await start('warm-light-solid', async () => 'violet')).toEqual(['warm-light-solid']);
    expect(await start('kinu-dark-solid', async () => 'violet', (update) => { update((current) => ({ ...current, theme: { mode: 'account' } })); })).toContain('graphite-dark-solid');
  });

  test('a missing preference file holds no theme; an existing file keeps its choice', async () => {
    const path = join(scratchDir('tui-theme-prefs'), 'tui.json');
    const store = createFileTuiPreferenceStore(path);
    expect(store.read().theme).toBeUndefined();
    const { renderer, renderOnce, captureCharFrame } = await createTestRenderer({ width: 40, height: 4, useThread: false });
    const root = createRoot(renderer);

    function DefaultThemeProbe() {
      const { definition } = useTuiTheme();

      return <text>{definition.id}</text>;
    }

    try {
      flushSync(() => root.render(<TuiThemeProvider><DefaultThemeProbe /></TuiThemeProvider>));
      await renderOnce();
      expect(captureCharFrame().trim()).toBe('kinu-dark-solid');
    } finally {
      flushSync(() => root.unmount());
      renderer.destroy();
    }

    for (const id of ['kinu-dark-solid', 'kinu-light-solid']) {
      const theme = BUILTIN_TUI_THEMES.find((candidate) => candidate.id === id);

      if (theme === undefined) throw new Error(`missing preset ${id}`);
      // An undefined or transparent ground leaves the panel edgeless.
      const { background } = theme.colors;
      expect(background.canvas, `${id} canvas`).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(background.chrome, `${id} chrome`).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(background.surface, `${id} surface`).toMatch(/^#[0-9A-Fa-f]{6}$/);
    }

    store.write({ ...store.read(), theme: { mode: 'theme', themeId: 'kinu-dusk' } });
    expect(createFileTuiPreferenceStore(path).read().theme).toEqual({ mode: 'theme', themeId: 'kinu-dusk' });
  });

  test('every preset passes the registry contrast gate, and the numbers are printed', () => {
    // The registry refuses sub-WCAG presets at module load, so their presence is the assertion;
    // ratios print because a floor says nothing about the margin.
    const registry = createThemeRegistry(BUILTIN_TUI_THEMES);
    const lines: string[] = [];

    for (const theme of registry.themes) {
      const { text, background } = theme.colors;
      const bubble = contrastRatio(text.strong, background.user);
      const onAccent = contrastRatio(text.onAccent, background.accent);
      expect(bubble, `${theme.id} bubble ink`).toBeGreaterThanOrEqual(4.5);
      expect(onAccent, `${theme.id} ink on accent`).toBeGreaterThanOrEqual(4.5);
      lines.push(`${theme.id}: bubble ink ${bubble.toFixed(2)} · ink on accent ${onAccent.toFixed(2)}`);

      if (background.canvas === undefined) {
        // Blind spot: the gate measures the web canvas and the extreme, never mid-tone terminals.
        const grounds = MID_TONE_TERMINALS[theme.appearance];
        const dim = Object.entries(grounds).map(([name, ground]) => `${name} ${contrastRatio(text.muted, ground).toFixed(2)}`);
        lines.push(`  not gated — text.muted on ${dim.join(', ')}`);
      }
    }

    console.log(lines.join('\n'));
  });

  test('the registry refuses a theme whose ink vanishes into its own ground, naming the pair', () => {
    const [light] = BUILTIN_TUI_THEMES;

    const invisible = {
      ...light,
      id: 'invisible-ink',
      colors: { ...light.colors, text: { ...light.colors.text, strong: light.colors.background.user } },
    };

    expect(() => createThemeRegistry([invisible])).toThrow(/text\.strong\/background\.user contrast/);
  });

  test('every word of a transcript is readable in every theme, code, tables and tools included', async () => {
    const words = ['USERTURN', 'PROSETURN', 'FENCED', 'CELL', 'SHELLCALL', 'SHELLSAID', 'SYSTEMNOTE', 'THINKINGLABEL'];
    const unreadable: string[] = [];

    for (const theme of BUILTIN_TUI_THEMES) {
      const { renderer, waitFor, captureSpans } = await createTestRenderer({ width: 80, height: 40, useThread: false, maxFps: Number.POSITIVE_INFINITY });
      const root = createRoot(renderer);
      renderer.start();

      try {
        root.render(
          <TuiThemeProvider selection={{ mode: 'theme', themeId: theme.id }} colorCapability="truecolor">
            <box style={{ width: '100%', height: '100%', backgroundColor: theme.colors.background.canvas ?? (theme.appearance === 'light' ? '#FFFFFF' : '#000000') }}>
              <MessageList
                messages={[
                  { id: 'u1', role: 'user', content: 'USERTURN' },
                  { id: 'a1', role: 'assistant', content: 'PROSETURN with `code` and [a link](https://kinu.run)\n\n```ts\nconst FENCED = call({ size: 8 }); // said\n```\n\n| head |\n|---|\n| CELL |' },
                  { id: 't1', role: 'tool_call', content: '', toolName: 'exec', args: '{"cmd":"SHELLCALL"}' },
                  { id: 'r1', role: 'tool_result', content: 'SHELLSAID', success: true },
                  { id: 's1', role: 'system', content: 'SYSTEMNOTE' },
                ]}
              />
              <PhaseLine label="THINKINGLABEL" />
            </box>
          </TuiThemeProvider>,
        );
        await waitFor(() => paints(captureSpans, words));

        for (const span of captureSpans().lines.flatMap((line) => line.spans)) {
          // Rules and frames are drawing, not words.
          if (/[\p{L}\p{N}\p{P}]/u.test(span.text) && contrastRatio(rgbHex(span.fg), rgbHex(span.bg)) < 4.5) unreadable.push(`${theme.id}: ${span.text.trim()}`);
        }
      } finally {
        flushSync(() => { root.unmount(); });
        renderer.destroy();
      }
    }

    expect(unreadable).toEqual([]);
  });
});

function paints(capture: TestRendererSetup['captureSpans'], texts: readonly string[]): boolean {
  const spans = capture().lines.flatMap((line) => line.spans);

  return texts.every((text) => spans.some((span) => span.text.includes(text)));
}

