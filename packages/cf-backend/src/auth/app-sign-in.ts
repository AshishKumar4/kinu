/**
 * The phone app's sign-in (`apps/phone/src/session/sign-in.ts`). The app opens `/auth/app` in the system's own browser
 * with the hash of a word only it holds; the person signs in there as anywhere, and approves; the page hands the app a
 * code through its address (`kinu://signed-in`), and the app trades the code and the word for a session of its own. Another
 * app that catches the address holds a code without the word, which is worth nothing (RFC 7636, RFC 8252).
 */
import { Hono } from 'hono';
import { Effect } from 'effect';
import * as v from 'valibot';
import { approvalDocument, base64Url, err, escapeHtml, json, publicHtmlHeaders, randomToken, sha256Hex, timingSafeEqual } from '@kinu.run/core';
import { settle } from '@kinu.run/core/obs';
import { readKvJson, writeKvJson } from '@kinu.run/agent-utils';
import { noHead, type FamilyEnv } from '../api/context';
import { sessionCookie } from './cookies';
import { sessionGate, type AuthIdentity } from './session';
import { continueSession, type ContinuingEnv } from './store';

const CODE_TTL_MS = 2 * 60 * 1000;

const APP_ADDRESS = 'kinu://signed-in';

/** A base64url SHA-256, and the app's own word for its request, which it checks on the way back. */
const AskedSchema = v.object({ challenge: v.pipe(v.string(), v.regex(/^[\w-]{43}$/u)), state: v.pipe(v.string(), v.regex(/^[\w-]{16,128}$/u)) });

const CodeSchema = v.object({ challenge: v.string(), userId: v.string(), sessionTokenHash: v.string(), expiresAt: v.number() });

const TradeSchema = v.pipe(v.string(), v.maxLength(1000), v.parseJson(), v.object({ code: v.string(), verifier: v.string() }));

type AppSignInEnv = FamilyEnv<ContinuingEnv<unknown>, object>;

export const appSignInRoutes = new Hono<AppSignInEnv>();

function page(title: string, body: string, status = 200): Response {
  return new Response(approvalDocument(title, body), { status, headers: publicHtmlHeaders() });
}

const TITLE = 'Kinu on your iPhone';

const START_AGAIN = '<p>This sign-in did not start in the Kinu app. Go back to the app and try again.</p>';

/** Only a browser's own session signs an app in: a header or a ticket names no session to continue. */
function browserSession(identity: AuthIdentity): string | null {
  return identity.sessionTokenHash ?? null;
}

appSignInRoutes.get('/auth/app', noHead<AppSignInEnv>((c) => Effect.gen(function* () {
  const identity = yield* sessionGate(c.req.raw, c.env);

  if (identity instanceof Response) return identity;
  const asked = v.safeParse(AskedSchema, c.req.query());

  if (!asked.success || browserSession(identity) === null) return page(TITLE, START_AGAIN, 400);

  return page(TITLE, `
    <p>The Kinu app on this iPhone asks to sign in to your account.</p>
    <dl><div><dt>Account</dt><dd>${escapeHtml(identity.email)}</dd></div></dl>
    <form method="post" action="/auth/app">
      <input type="hidden" name="challenge" value="${escapeHtml(asked.output.challenge)}" />
      <input type="hidden" name="state" value="${escapeHtml(asked.output.state)}" />
      <button type="submit">Sign in on this iPhone</button>
    </form>
    <p class="muted">Not your account? <a href="/logout">Sign out</a> here first.</p>
  `);
})));

appSignInRoutes.post('/auth/app', (c) => settle(Effect.gen(function* () {
  // The gate refuses a form another site posts.
  const identity = yield* sessionGate(c.req.raw, c.env);

  if (identity instanceof Response) return identity;
  const asked = v.safeParse(AskedSchema, yield* Effect.promise(() => c.req.parseBody()));
  const sessionTokenHash = browserSession(identity);

  if (!asked.success || sessionTokenHash === null) return page(TITLE, START_AGAIN, 400);
  const code = randomToken(32);

  yield* Effect.promise(async () => writeKvJson(c.env.AUTH_KV, `app-code:${sha256Hex(code)}`, {
    challenge: asked.output.challenge, userId: identity.userId, sessionTokenHash, expiresAt: Date.now() + CODE_TTL_MS,
  } satisfies v.InferOutput<typeof CodeSchema>, CODE_TTL_MS));

  // A page, not a redirect: a form may only lead on to this site (`form-action`).
  const back = escapeHtml(`${APP_ADDRESS}?${new URLSearchParams({ code, state: asked.output.state }).toString()}`);

  return page(TITLE, `<meta http-equiv="refresh" content="0;url=${back}" /><p>You are signed in.</p><p><a class="button" href="${back}">Go back to Kinu</a></p>`);
})));

/** The code is spent as it is read, whatever comes of it. */
appSignInRoutes.post('/auth/app/session', (c) => settle(Effect.gen(function* () {
  const asked = v.safeParse(TradeSchema, yield* Effect.promise(() => c.req.text()));

  if (!asked.success) return err(400, 'This sign-in is not complete. Start it again in the app.');
  const key = `app-code:${sha256Hex(asked.output.code)}`;
  const held = yield* Effect.promise(async () => readKvJson(c.env.AUTH_KV, key, CodeSchema));

  yield* Effect.promise(async () => c.env.AUTH_KV.delete(key));
  const digest = yield* Effect.promise(() => crypto.subtle.digest('SHA-256', new TextEncoder().encode(asked.output.verifier)));

  if (held === null || held.expiresAt <= Date.now() || !timingSafeEqual(base64Url(new Uint8Array(digest)), held.challenge)) {
    return err(403, 'This sign-in expired, or was already used. Start it again in the app.');
  }

  const session = yield* Effect.promise(async () => continueSession(c.env, held.userId, held.sessionTokenHash));

  if (session === null) return err(403, 'You signed out before the app finished signing in. Start it again in the app.');

  return json({ body: { signedIn: true } }, { headers: { 'cache-control': 'no-store', 'set-cookie': sessionCookie(session) } });
})));
