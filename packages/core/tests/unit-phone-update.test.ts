// The phone app asks its Kinu for a newer app: it is given the exact bytes that were signed, once, and only its own
// shell's.

import { describe, expect, test } from 'bun:test';
import { createSign, createVerify, generateKeyPairSync } from 'node:crypto';
import { phoneFile, phoneFileKey, phoneUpdate, phoneUpdateKey, type PhoneUpdate, type PhoneUpdateStore } from '../src/index';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });

function storeOf(kept: ReadonlyMap<string, string>): PhoneUpdateStore {
  return {
    get: async (key) => {
      const text = kept.get(key);

      return text === undefined ? null : { text: async () => text, body: new Response(text).body };
    },
  };
}

function published(id: string): string {
  const manifest = JSON.stringify({ id, note: 'é, as it was signed' }, null, 1);
  const signature = createSign('RSA-SHA256').update(manifest).sign(privateKey, 'base64');

  return JSON.stringify({ id, manifest, signature: `sig="${signature}", keyid="main"` } satisfies PhoneUpdate);
}

const asked = (runtime: string, current?: string) => new Headers({ 'expo-protocol-version': '1', 'expo-platform': 'ios', 'expo-runtime-version': runtime, ...(current !== undefined && { 'expo-current-update-id': current }) });

describe('the phone app\'s updates', () => {
  const store = storeOf(new Map([[phoneUpdateKey('1'), published('b2c5')], [phoneFileKey('a'.repeat(64)), 'the app']]));

  test('a newer app comes as it was signed, and not again once the phone runs it', async () => {
    const answer = await phoneUpdate(store, asked('1', 'A1B0'));
    const signature = /sig="([^"]+)"/u.exec(answer.headers.get('expo-signature') ?? '')?.[1] ?? '';

    expect(createVerify('RSA-SHA256').update(Buffer.from(await answer.arrayBuffer())).verify(publicKey, signature, 'base64')).toBe(true);
    expect((await phoneUpdate(store, asked('1', 'B2C5'))).status).toBe(204);
  });

  test('a shell is given nothing made for another, and nothing but the app is given anything', async () => {
    expect((await phoneUpdate(store, asked('2'))).status).toBe(204);
    expect((await phoneUpdate(store, asked('../secrets'))).status).toBe(400);
    expect((await phoneUpdate(store, new Headers())).status).toBe(400);
    expect(await (await phoneFile(store, 'a'.repeat(64))).text()).toBe('the app');
    expect((await phoneFile(store, '../ios.json')).status).toBe(404);
  });
});
