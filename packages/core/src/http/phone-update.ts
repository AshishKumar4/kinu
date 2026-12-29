/**
 * The phone app's updates (`apps/phone/scripts/publish.ts`), as its shell asks for them: Expo Updates protocol 1
 * (docs.expo.dev/technical-specs/expo-updates-1). One object per shell names the newest app as a manifest signed where it
 * was made; the shell holds the certificate, so whoever can write here or stand between still cannot change the app. Its
 * files are named by their own SHA-256.
 */
import * as v from 'valibot';
import { err } from './http';

export const PHONE_UPDATE_PATH = '/api/app/update';

/** `/api/app/files/<sha256>`, hexadecimal. */
export const PHONE_FILES_PATH = '/api/app/files';

/** Where a shell's newest app is named. */
export function phoneUpdateKey(runtime: string): string {
  return `phone/${runtime}/ios.json`;
}

export function phoneFileKey(sha256: string): string {
  return `phone/files/${sha256}`;
}

/** `manifest`: the exact text that was signed. */
export const PhoneUpdateSchema = v.object({ id: v.string(), manifest: v.string(), signature: v.string() });

export type PhoneUpdate = v.InferOutput<typeof PhoneUpdateSchema>;

export interface PhoneUpdateStore {
  get(key: string): Promise<{ text(): Promise<string>; readonly body?: ReadableStream | null } | null>;
}

const NO_UPDATES = 'This deployment publishes no phone app.';

const ANSWER = { 'expo-protocol-version': '1', 'expo-sfv-version': '0', 'cache-control': 'private, max-age=0' };

const RUNTIME = /^[\w.-]{1,64}$/u;

export async function phoneUpdate(store: PhoneUpdateStore | undefined, asked: Headers): Promise<Response> {
  if (store === undefined) return err(404, NO_UPDATES);
  const runtime = asked.get('expo-runtime-version') ?? '';

  if (asked.get('expo-protocol-version') !== '1' || asked.get('expo-platform') !== 'ios' || !RUNTIME.test(runtime)) return err(400, 'Only the Kinu phone app asks for its updates here.');
  const held = await store.get(phoneUpdateKey(runtime));
  const newest = held === null ? null : v.parse(v.pipe(v.string(), v.parseJson(), PhoneUpdateSchema), await held.text());

  // Nothing newer than what the phone runs.
  if (newest === null || newest.id === asked.get('expo-current-update-id')?.toLowerCase()) return new Response(null, { status: 204, headers: ANSWER });

  return new Response(newest.manifest, { headers: { ...ANSWER, 'content-type': 'application/expo+json; charset=utf-8', 'expo-signature': newest.signature } });
}

export async function phoneFile(store: PhoneUpdateStore | undefined, sha256: string): Promise<Response> {
  if (store === undefined) return err(404, NO_UPDATES);
  const held = /^[a-f0-9]{64}$/u.test(sha256) ? await store.get(phoneFileKey(sha256)) : null;

  if (held?.body == null) return err(404, 'No such file of the phone app.');

  return new Response(held.body, { headers: { 'content-type': 'application/octet-stream', 'x-content-type-options': 'nosniff', 'cache-control': 'public, max-age=31536000, immutable' } });
}
