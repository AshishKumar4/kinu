/** What Kinu's client code takes for granted in a browser and Hermes lacks, before any of it runs. */
import 'expo-sqlite/localStorage/install';
import { getRandomValues, randomUUID } from 'expo-crypto';
import { enableFreeze } from 'react-native-screens';

// A screen under another stops drawing until it is seen again (`freezeOnBlur`).
enableFreeze();

if (globalThis.crypto === undefined) Object.defineProperty(globalThis, 'crypto', { value: { getRandomValues, randomUUID }, configurable: true });

if (!('withResolvers' in Promise)) {
  Object.defineProperty(Promise, 'withResolvers', {
    configurable: true,
    value: function withResolvers<T>() {
      const ends: Partial<Pick<PromiseWithResolvers<T>, 'resolve' | 'reject'>> = {};
      const promise = new Promise<T>((resolve, reject) => { Object.assign(ends, { resolve, reject }); });

      return { promise, ...ends };
    },
  });
}
