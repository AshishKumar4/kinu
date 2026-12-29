import { CryptoDigestAlgorithm, CryptoEncoding, digestStringAsync, getRandomBytes } from 'expo-crypto';
import * as WebBrowser from 'expo-web-browser';
import { serverHeaders, serverUrl } from 'kinu';
import { connectTo } from './server';

const BACK = 'kinu://signed-in';

function token(): string {
  return [...getRandomBytes(32)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Signs this phone in to the Kinu at `origin`: its person signs in and approves in the system's own browser, which hands
 * back a code only this phone can use, since only it holds the word the code was asked with. False when they turned back.
 */
export async function signIn(origin: string): Promise<boolean> {
  const verifier = token();
  const state = token();
  const digest = await digestStringAsync(CryptoDigestAlgorithm.SHA256, verifier, { encoding: CryptoEncoding.BASE64 });
  const challenge = digest.replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
  const answer = await WebBrowser.openAuthSessionAsync(`${origin}/auth/app?challenge=${challenge}&state=${state}`, BACK);

  if (answer.type !== 'success') return false;
  const back = new URL(answer.url).searchParams;
  const code = back.get('code');

  if (code === null || back.get('state') !== state) throw new Error('That sign-in was not the one this iPhone started. Try again.');

  const session = await fetch(`${origin}/auth/app/session`, { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json', origin }, body: JSON.stringify({ code, verifier }) });

  if (!session.ok) throw new Error('Kinu did not accept this sign-in. Try again.');
  connectTo(origin);

  return true;
}

export async function signOut(): Promise<void> {
  const ended = await fetch(serverUrl('/logout'), { method: 'POST', credentials: 'include', headers: serverHeaders() });

  if (!ended.ok) throw new Error('Kinu could not end this sign-in yet. You are still signed in. Try again.');
  connectTo(null);
}
