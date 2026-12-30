import { settleSync } from '@kinu.run/core/obs';
import { Effect } from 'effect';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import * as v from 'valibot';

import { AGENT_HOME } from '../config';
import {
  KEYMAP_PRESET_IDS,
  isTuiActionId,
  type KeymapOverrides,
  type KeymapPresetId,
  type TuiActionId,
} from './actions';
import { THEME_NAMES, type ThemeName } from '@kinu.run/core';
import type { ThemePreference } from './theme';

export const ONBOARDING_STEP_IDS = [
  'location',
  'connection',
  'tiers',
  'theme',
  'keymap',
  'workspace',
] as const;

export type OnboardingStepId = (typeof ONBOARDING_STEP_IDS)[number];

export type WorkspaceLocationChoice = 'cloud' | 'local' | 'both';

export interface TuiPreferences {
  /** The person's pick in this terminal. Absent means onboarding's theme step, and the account's theme meanwhile. */
  readonly theme?: ThemePreference;
  /** What the signed-in account wore when last read, so the next start opens in it. */
  readonly accountTheme?: ThemeName;
  readonly keymapPreset: KeymapPresetId;
  readonly keyOverrides: KeymapOverrides;
  readonly wideSidebarOpen: boolean;
  readonly onboardingLocation?: WorkspaceLocationChoice;
  readonly skippedOnboardingSteps: readonly OnboardingStepId[];
  readonly promptHistory?: Readonly<Record<string, readonly string[]>>;
}

export interface TuiPreferenceStore {
  read(): TuiPreferences;
  write(preferences: TuiPreferences): void;
}

const DEFAULT_TUI_PREFERENCES: TuiPreferences = Object.freeze({
  keymapPreset: 'pi-omp',
  keyOverrides: Object.freeze({}),
  wideSidebarOpen: true,
  skippedOnboardingSteps: Object.freeze([]),
});

export function createFileTuiPreferenceStore(path = join(AGENT_HOME, 'tui.json')): TuiPreferenceStore {
  return {
    read() {
      if (!existsSync(path)) return DEFAULT_TUI_PREFERENCES;

      return settleSync(parseTuiPreferences(readFileSync(path, 'utf8'), path));
    },
    write(preferences) {
      mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
      const temporary = `${path}.${String(process.pid)}.tmp`;
      writeFileSync(temporary, `${JSON.stringify(preferences, null, 2)}\n`, { mode: 0o600 });
      renameSync(temporary, path);
    },
  };
}


/** `v.fallback`: an unknown stored shape reads as no selection instead of crashing. */
const ThemePreferenceSchema = v.fallback(
  v.optional(v.variant('mode', [
    v.strictObject({ mode: v.literal('theme'), themeId: v.pipe(v.string(), v.minLength(1)) }),
    v.strictObject({ mode: v.literal('account') }),
  ])),
  undefined,
);

const KeyOverrideSchema = v.record(
  v.string(),
  v.array(v.pipe(v.string(), v.trim(), v.minLength(1))),
);

const TuiPreferencesSchema = v.strictObject({
  theme: ThemePreferenceSchema,
  accountTheme: v.fallback(v.optional(v.picklist(THEME_NAMES)), undefined),
  keymapPreset: v.picklist(KEYMAP_PRESET_IDS),
  keyOverrides: KeyOverrideSchema,
  wideSidebarOpen: v.boolean(),
  onboardingLocation: v.optional(v.picklist(['cloud', 'local', 'both'])),
  skippedOnboardingSteps: v.array(v.picklist(ONBOARDING_STEP_IDS)),
  promptHistory: v.optional(v.record(v.string(), v.pipe(v.array(v.string()), v.transform((entries) => entries.slice(-500))))),
});

function parseTuiPreferences(json: string, source: string): Effect.Effect<TuiPreferences> {
  return Effect.gen(function* () {
    const raw: unknown = yield* Effect.try({ try: () => JSON.parse(json), catch: (error) => new Error(`${source}: invalid JSON`, { cause: error }) }).pipe(Effect.orDie);

    const parsed = yield* Effect.try({
      try: () => v.parse(TuiPreferencesSchema, raw),
      catch: (error) => new Error(`${source} is not a valid Kinu TUI preference file.`, { cause: error }),
    }).pipe(Effect.orDie);

    const overrideEntries: Array<readonly [TuiActionId, readonly string[]]> = [];

    for (const [actionId, bindings] of Object.entries(parsed.keyOverrides)) {
      if (!isTuiActionId(actionId)) {
        return yield* Effect.die(new Error(`${source}.keyOverrides.${actionId} is not a known TUI action.`));
      }

      overrideEntries.push([actionId, Object.freeze(bindings)]);
    }

    const keyOverrides: KeymapOverrides = Object.fromEntries(overrideEntries);

    const common = {
      theme: Object.freeze(parsed.theme),
      accountTheme: parsed.accountTheme,
      keymapPreset: parsed.keymapPreset,
      keyOverrides: Object.freeze(keyOverrides),
      wideSidebarOpen: parsed.wideSidebarOpen,
      skippedOnboardingSteps: Object.freeze([...new Set(parsed.skippedOnboardingSteps)]),
      promptHistory: parsed.promptHistory,
    };

    return Object.freeze(parsed.onboardingLocation === undefined
      ? common
      : { ...common, onboardingLocation: parsed.onboardingLocation });
  });
}
