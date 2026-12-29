import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { nameServer } from 'kinu';
import { forgetShown, keepShown } from './shown';

/** The Kinu this phone is signed in to. In a browser it is the page's own, and there is nothing to choose. */
const KEY = 'server';

const listeners = new Set<() => void>();

let current = Platform.OS === 'web' ? 'here' : localStorage.getItem(KEY);

if (current !== null && Platform.OS !== 'web') nameServer(current);

if (Platform.OS !== 'web') keepShown();

export function connectTo(origin: string | null): void {
  current = origin;
  forgetShown();

  if (origin === null) localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, origin);

  nameServer(origin);

  for (const listener of listeners) listener();
}

export function useServer(): string | null {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);

    return () => { listeners.delete(listener); };
  }, () => current, () => current);
}

export const HOSTED = 'https://kinu.run';
