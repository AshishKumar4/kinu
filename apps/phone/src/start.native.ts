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

if (!('toSorted' in Array.prototype)) {
  Object.defineProperty(Array.prototype, 'toSorted', {
    configurable: true,
    writable: true,
    value: function toSorted<T>(this: readonly T[], order?: (one: T, other: T) => number): T[] {
      return [...this].sort(order);
    },
  });
}

/** React Native's sockets deliver messages as a class it does not name; the web client asks for this one by name. */
class SocketMessage extends Event {
  readonly data: string | ArrayBuffer | undefined;

  constructor(type: string, given?: EventInit & { readonly data?: string | ArrayBuffer }) {
    super(type, given);
    this.data = given?.data;
  }

  static [Symbol.hasInstance](event: Event): boolean {
    return 'data' in event;
  }
}

class SocketClosed extends Event {
  readonly code: number;
  readonly reason: string;
  readonly wasClean: boolean;

  constructor(type: string, given?: EventInit & { readonly code?: number; readonly reason?: string; readonly wasClean?: boolean }) {
    super(type, given);
    this.code = given?.code ?? 0;
    this.reason = given?.reason ?? '';
    this.wasClean = given?.wasClean ?? false;
  }
}

if (!('MessageEvent' in globalThis)) Object.defineProperty(globalThis, 'MessageEvent', { value: SocketMessage, configurable: true });

if (!('CloseEvent' in globalThis)) Object.defineProperty(globalThis, 'CloseEvent', { value: SocketClosed, configurable: true });
