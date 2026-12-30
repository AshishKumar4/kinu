import { useSyncExternalStore } from 'react';
import { DEFAULT_THEME, THEME_NAMES } from 'kinu';

/** One choice this phone remembers. Read as it is needed: the store is on the phone and answers at once. */
export interface Setting<T extends string> {
  readonly get: () => T;
  readonly set: (value: T) => void;
  readonly useValue: () => T;
}

export function setting<T extends string>(key: string, choices: readonly T[], fallback: T): Setting<T> {
  const listeners = new Set<() => void>();
  const kept = localStorage.getItem(key);
  let value = choices.find((choice) => choice === kept) ?? fallback;
  const get = () => value;

  const subscribe = (listener: () => void) => {
    listeners.add(listener);

    return () => { listeners.delete(listener); };
  };

  return {
    get,
    set: (next) => {
      value = next;
      localStorage.setItem(key, next);

      for (const listener of listeners) listener();
    },
    useValue: () => useSyncExternalStore(subscribe, get, get),
  };
}

export const MODES = ['system', 'light', 'dark'] as const;

export const modeSetting = setting('look.mode', MODES, 'system');

/** What the app wore last, so it opens in it; the account's to say (`follow-theme.ts`). */
export const paletteSetting = setting('look.palette', THEME_NAMES, DEFAULT_THEME);

/** How much of an agent's work a chat shows. */
export const DETAILS = ['answers', 'steps', 'everything'] as const;

export type Detail = (typeof DETAILS)[number];

export const detailSetting = setting('chat.detail', DETAILS, 'steps');

/** How large the words are, over what the phone itself is set to. */
export const SIZES = ['0.9', '1', '1.1', '1.22'] as const;

export const sizeSetting = setting('look.size', SIZES, '1');
