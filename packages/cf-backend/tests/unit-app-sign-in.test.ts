// The phone app signs in through the person's browser: the browser's session approves, and the app, which alone holds the
// word its request was made with, trades the code it is handed for a session of its own. Run over the real account object.

import { afterEach, describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { randomToken } from '@kinu.run/core';
import type { KvStore } from '@kinu.run/agent-utils';
import { appSignInRoutes } from '../src/auth/app-sign-in';
import { SESSION_COOKIE_NAME } from '../src/auth/cookies';
import { requestIdentity } from '../src/auth/session';
import { createSession, revokeSession, type ContinuingEnv } from '../src/auth/store';
import type { UserDO } from '../src/user/user-do';
import { serveFamily } from './helpers/api';
import { jsrpcStub } from './helpers/jsrpc-stub';
import { createTestUserDO, TEST_CREDENTIAL_ENCRYPTION_KEY, type TestUserDO } from './helpers/user-do';

const ORIGIN = 'https://kinu.example.com';

const serve = serveFamily(appSignInRoutes);

const opened: TestUserDO[] = [];

afterEach(() => { for (const account of opened.splice(0)) account.close(); });

function deployment(): ContinuingEnv<string> {
  const accounts = new Map<string, TestUserDO>();
  const kept = new Map<string, string>();

  const kv: KvStore = {
    get: async (key) => kept.get(key) ?? null,
    put: async (key, value) => { kept.set(key, value); },
    delete: async (key) => { kept.delete(key); },
  };

  return {
    AUTH_KV: kv,
    CREDENTIAL_ENCRYPTION_KEY: TEST_CREDENTIAL_ENCRYPTION_KEY,
    UserDO: {
      idFromName: (name: string) => name,
      get: (id: string) => {
        const held = accounts.get(id) ?? createTestUserDO({ durableObjectId: id });

        if (!accounts.has(id)) opened.push(held);
        accounts.set(id, held);
        const real = held.userDO;

        return jsrpcStub({
          signIn: (...args: Parameters<UserDO['signIn']>) => real.signIn(...args),
          registerBrowserSession: (...args: Parameters<UserDO['registerBrowserSession']>) => real.registerBrowserSession(...args),
          continueBrowserSession: (...args: Parameters<UserDO['continueBrowserSession']>) => real.continueBrowserSession(...args),
          verifyBrowserSession: (...args: Parameters<UserDO['verifyBrowserSession']>) => real.verifyBrowserSession(...args),
          revokeBrowserSession: (...args: Parameters<UserDO['revokeBrowserSession']>) => real.revokeBrowserSession(...args),
        });
      },
    },
  };
}

const signedIn = (env: ContinuingEnv<string>) => createSession(env, { provider: 'github', providerSub: 'gh-1', email: 'ada@example.com', emailVerified: true });

const cookie = (token: string) => `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`;

/** What the app makes before it opens the browser. */
function request() {
  const verifier = randomToken(32);

  return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url'), state: randomToken(32) };
}

async function ask(env: ContinuingEnv<string>, path: string, init: { readonly method?: string; readonly headers?: Record<string, string>; readonly body?: string } = {}): Promise<Response> {
  const answer = await serve(new Request(`${ORIGIN}${path}`, { ...init, headers: { accept: 'text/html', ...init.headers } }), env);

  if (answer === null) throw new Error(`nothing answers ${path}`);

  return answer;
}

/** The person presses the page's button; the address it hands the app, or null when it hands none. */
async function approve(env: ContinuingEnv<string>, token: string, asked: { challenge: string; state: string }, origin = ORIGIN): Promise<URL | null> {
  const answer = await ask(env, '/auth/app', { method: 'POST', headers: { cookie: cookie(token), origin, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ challenge: asked.challenge, state: asked.state }).toString() });
  const back = /href="(kinu:[^"]+)"/u.exec(await answer.text())?.[1];

  return back === undefined ? null : new URL(back.replaceAll('&amp;', '&'));
}

const trade = (env: ContinuingEnv<string>, code: string, verifier: string) => ask(env, '/auth/app/session', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, verifier }) });

async function whoHolds(env: ContinuingEnv<string>, token: string): Promise<string | null> {
  return (await requestIdentity(new Request(`${ORIGIN}/api/user/profile`, { headers: { cookie: cookie(token) } }), env))?.email ?? null;
}

function tokenOf(answer: Response): string {
  const token = new RegExp(`${SESSION_COOKIE_NAME}=([^;]+)`, 'u').exec(answer.headers.get('set-cookie') ?? '')?.[1];

  if (token === undefined) throw new Error('the app was given no session');

  return decodeURIComponent(token);
}

describe('the phone app signs in through the browser', () => {
  test('it gets a session of its own, which neither ends nor outlasts by the other', async () => {
    const env = deployment();
    const browser = await signedIn(env);
    const asked = request();

    const page = await ask(env, `/auth/app?challenge=${asked.challenge}&state=${asked.state}`, { headers: { cookie: cookie(browser.token) } });

    expect(await page.text()).toContain('ada@example.com');

    const back = await approve(env, browser.token, asked);

    expect(back?.searchParams.get('state')).toBe(asked.state);
    const app = tokenOf(await trade(env, back?.searchParams.get('code') ?? '', asked.verifier));

    expect(app).not.toBe(browser.token);
    expect(await whoHolds(env, app)).toBe('ada@example.com');

    await revokeSession(env, browser.token);
    expect(await whoHolds(env, app)).toBe('ada@example.com');
    await revokeSession(env, app);
    expect(await whoHolds(env, app)).toBeNull();
  });

  test('a code is worth nothing without the word it was asked with, and only once with it', async () => {
    const env = deployment();
    const browser = await signedIn(env);
    const asked = request();
    const stolen = (await approve(env, browser.token, asked))?.searchParams.get('code') ?? '';

    expect((await trade(env, stolen, request().verifier)).status).toBe(403);
    // Spent by the wrong word, so the right one finds nothing: the person starts again.
    expect((await trade(env, stolen, asked.verifier)).status).toBe(403);

    const code = (await approve(env, browser.token, asked))?.searchParams.get('code') ?? '';

    expect((await trade(env, code, asked.verifier)).status).toBe(200);
    expect((await trade(env, code, asked.verifier)).status).toBe(403);
  });

  test('nobody is signed in without a person who is: no session, another site\'s form, a session ended meanwhile', async () => {
    const env = deployment();
    const browser = await signedIn(env);
    const asked = request();
    const path = `/auth/app?challenge=${asked.challenge}&state=${asked.state}`;
    const stranger = await ask(env, path);

    expect(stranger.status).toBe(302);
    expect(new URL(stranger.headers.get('location') ?? '').searchParams.get('return_to')).toBe(path);
    expect(await approve(env, browser.token, asked, 'https://elsewhere.example')).toBeNull();

    const code = (await approve(env, browser.token, asked))?.searchParams.get('code') ?? '';

    await revokeSession(env, browser.token);
    expect((await trade(env, code, asked.verifier)).status).toBe(403);
  });
});
