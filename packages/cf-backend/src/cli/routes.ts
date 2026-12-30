import { Hono, type Context, type Next } from 'hono';
import { Cause, Effect, Result } from 'effect';
import {
  JsonValueSchema, RELEASE_SIGNING_PUBLIC_KEY, timingSafeEqual,
} from '@kinu.run/core';
import { isFreshAuthTime, sessionGate, type AuthEnv } from '../auth/session';
import { CLI_APPROVAL_CSRF_COOKIE_NAME, readCookie, setCookie } from '../auth/cookies';
import { CLI_PREVIEW_ENTRY_PATH, publicHtmlHeaders, type LabelSignerEnv, type PreviewSuffixEnv } from '@kinu.run/core';
import { previewEntry } from '../nimbus-route';
import { approvalDocument, installDocument } from '@kinu.run/core';
import { inPlatformTheme } from '../api/platform-theme';
import {
  CLI_DIST_PATHS, CLI_RUNTIME_PATH, CLI_VERSION_PATH, fetchDeployedAsset, type AssetFetcher,
} from '@kinu.run/core';
import { RELEASE_ARTIFACT_NAME, RELEASE_MANIFEST_PATH } from '@kinu.run/core/deploy';
import { err, ERROR_STATUS, escapeHtml, json, publicText, safeJson, DEVICE_KEY_MALFORMED, DeviceReplacementSchema, isDevicePublicKey } from '@kinu.run/core';
import { randomToken } from '@kinu.run/core';
import type { OrchestratorAgent } from '../orchestrator';
import { webhookRouteSecret, WEBHOOK_ROUTE_UNAVAILABLE, type WebhookRouteEnv } from '@kinu.run/core';
import {
  CliAuthCodeError, RateLimitError, approveCliAuth,
  inspectCliAuth, pollCliAuth, startCliAuth, tokenAllows,
  type CliAuthAuthority, type CliAuthObject, type CliTokenIdentity,
} from './auth-store';
import {
  ACCESS_TOKEN_SCOPES, isAgentRpcMethod, requiredRpcAccess, rpcAccessScope, rpcMovesOverview, type AccessTokenScope,
} from '@kinu.run/core';
import type { AgentRpcDispatch } from './rpc-gate';
import { buildCliInstallCommand } from '@kinu.run/core';
import { bunResolutionShell, cliPlatformShell, ISOLATED_BUN_FLAGS } from '@kinu.run/core';
import type { AccountLedgerTarget } from '../user/account-usage';
import { answerCatalogPut } from '../user/routes';
import { WebhookRequestSchema } from '../events/routes';
import type { CloudWorkspaceBirth, CloudWorkspaceRegistry } from '../user/workspace-create';
import type { CreateWorkspaceEnv, ModelSettingsFanoutTarget } from '../user/workspace-access';
import type { SessionAuthority } from '../auth/store';
import type { ObjectNamespace } from '@kinu.run/core';
import type { KvStore } from '@kinu.run/agent-utils';
import type { UserDO } from '../user/user-do';
import { notifyWorkspacesModelSettingsChanged } from '../user/workspace-access';
import type { UserAIProxyEnv } from '../user/ai-proxy';
import { claimOwnedWorkspace } from '../user/workspace-ownership';
import { ownerCaller } from '@kinu.run/core';
import { noHead, ownerGate, rawParam, type FamilyEnv } from '../api/context';
import { accountApi, type AccountApiVariables } from '../user/account-api';
import { authenticateCli, type CliBearerVariables } from '../api/cli-bearer';
import * as v from 'valibot';
import { classifyDoCall, isRetryableDoCall } from '@nimbus-sh/platform/oom-classify.js';
import { authoredRefusal, classify, diagnostics, KinuError, renderThrownChain, toKinuError, settleLogged, settle } from '@kinu.run/core/obs';

/** A machine's public key, and how it came to ask: `device` a browser issued it, `reenrol` its id from an earlier
 *  protocol's link, `replaces` its old key's signature over this registration. */
const DeviceRegistrationRequestSchema = v.object({
  publicKey: v.string(),
  label: v.optional(v.string()),
  replaces: v.optional(DeviceReplacementSchema),
  device: v.optional(v.string()),
  reenrol: v.optional(DeviceReplacementSchema.entries.device),
});

export type CliRoutesAuthority = CliAuthAuthority & SessionAuthority & CloudWorkspaceRegistry & Pick<
  UserDO,
  'revokeCliTokenHash' | 'listCliTokens' | 'revokeAllCliTokens' | 'testModel' | 'cancelModelTest'
  | 'listAccessTokens' | 'mintAccessToken' | 'revokeAccessToken'
  | 'issueCliAgentConnectTicket' | 'registerDevice'
  | 'hasWorkspace' | 'workspaceAdmission' | 'requestWorkspaceRemoval' | 'listDevices' | 'listActiveWorkspaces'
  | 'getProfileCatalog' | 'putProfileCatalog'
  | 'listCredentials' | 'setCredential' | 'deleteCredential' | 'getAuthHeaders' | 'getCredentialEndpoint'
  | 'slateAiSpend'
  | 'listSecrets' | 'putSecrets' | 'setSecretDestination' | 'deleteSecret' | 'grantSecret' | 'revokeSecretGrant'
  | 'getConfig' | 'setConfig' | 'claimConfig' | 'getProfile' | 'userMcp_connectedPresets' | 'wornTheme'
  | 'limits_admitTurn'
>;

export type CliAgentTarget = CloudWorkspaceBirth & ModelSettingsFanoutTarget & AccountLedgerTarget
  & Pick<OrchestratorAgent, 'createDurableWebhook' | 'requestOverviewPush' | 'previewAccess'> & AgentRpcDispatch;

export interface CliRoutesEnv<Id>
  extends CreateWorkspaceEnv<Id>, UserAIProxyEnv<Id>, AuthEnv<Id>, WebhookRouteEnv, PreviewSuffixEnv, LabelSignerEnv {
  AUTH_KV: KvStore;
  CliAuthDO: ObjectNamespace<Id, CliAuthObject>;
  ASSETS: AssetFetcher;
  UserDO: ObjectNamespace<Id, CliRoutesAuthority>;
  OrchestratorAgent: ObjectNamespace<Id, CliAgentTarget>;
  AI?: UserAIProxyEnv<Id>['AI'];
  CLI_APPROVAL_ORIGIN?: string;
}

type CliIdentity = CliTokenIdentity<CliRoutesAuthority>;

interface CliVariables extends CliBearerVariables<CliRoutesAuthority>, AccountApiVariables {}

type CliEnv = FamilyEnv<CliRoutesEnv<unknown>, CliVariables>;

type CliContext = Context<CliEnv>;

/** Public pages, downloads and the browser approval; `/api/cli` is `cliRoutes`. */
type CliPagesEnv = FamilyEnv<CliRoutesEnv<unknown>, object>;

export const cliPageRoutes = new Hono<CliPagesEnv>();

for (const path of ['/install', '/cli/auth']) cliPageRoutes.use(path, inPlatformTheme);

cliPageRoutes.get('/install', async (c) =>
  c.req.method === 'HEAD' ? new Response(null, installPageInit()) : installPageResponse(new URL(c.req.url).origin));

cliPageRoutes.get('/install.sh', async (c) => installScriptResponse(new URL(c.req.url).origin, c.req.method === 'HEAD'));

cliPageRoutes.get('/downloads/kinu', async (c) => cliShimResponse(new URL(c.req.url).origin, c.req.method === 'HEAD'));

/** Public: a fresh install and a self-updating deployment have no session here. */
const PUBLISHED_DOWNLOADS: readonly (readonly [path: string, contentType: string])[] = [
  ...CLI_DIST_PATHS.map((path) => [path, 'application/gzip'] as const),
  [CLI_VERSION_PATH, 'application/json; charset=utf-8'],
  [RELEASE_MANIFEST_PATH, 'application/json; charset=utf-8'],
  ...CLI_DIST_PATHS.map((path) => [`${path}.sha256`, 'text/plain; charset=utf-8'] as const),
  [`/downloads/:checksum{${RELEASE_ARTIFACT_NAME}\\.sha256}`, 'text/plain; charset=utf-8'],
];

for (const [path, contentType] of PUBLISHED_DOWNLOADS) {
  cliPageRoutes.get(path, async (c) => cliDownloadAssetResponse({
    request: c.req.raw, env: c.env, pathname: new URL(c.req.url).pathname, contentType, head: c.req.method === 'HEAD',
  }));
}

cliPageRoutes.get('/cli/auth', noHead<CliPagesEnv>((c) => renderBrowserApproval(c.req.raw, c.env)));

cliPageRoutes.post('/cli/auth', (c) => settle(approveFromBrowser(c.req.raw, c.env)));

/** The workspace a `/api/cli/workspaces/<name>/…` request names, which the bearer's check admits in the same call. */
function namedWorkspace(c: CliContext): string | undefined {
  const named = /^\/api\/cli\/workspaces\/([^/]+)\//u.exec(c.req.path)?.[1];

  return named === undefined ? undefined : decodeURIComponent(named);
}

function cliBearer(c: CliContext, next: Next): Effect.Effect<Response | undefined> {
  return Effect.gen(function* () {
    const cli = yield* authenticateCli(c.req.raw, c.env, namedWorkspace(c));

    if (cli instanceof Response) return cli;
    c.set('cli', cli);
    yield* Effect.promise(() => next());
  });
}

function cliPath(c: CliContext): string {
  return c.req.path.slice('/api/cli'.length) || '/';
}

export const cliRoutes = new Hono<CliEnv>();

const cliAuthFailed = (failed: Cause.Cause<unknown>) => cliAuthError(toError({ cause: Cause.squash(failed) }));

cliRoutes.post('/api/cli/auth/start', (c) => settle(Effect.gen(function* () {
  const url = new URL(c.req.url);
  const body = yield* Effect.promise(() => safeJson(c.req.raw, v.object({ deviceName: v.optional(v.string()) })));

  return yield* Effect.catchCause(Effect.map(Effect.promise(() => startCliAuth(c.env, {
    origin: url.origin, approvalOrigin: approvalOrigin(c.env, url),
    deviceName: body?.deviceName, clientKey: clientKey(c.req.raw),
  })), (started) => json({ body: started })), cliAuthFailed);
})));

cliRoutes.post('/api/cli/auth/poll', (c) => settle(Effect.gen(function* () {
  const body = yield* Effect.promise(() => safeJson(c.req.raw, v.object({ deviceToken: v.optional(v.string()) })));
  const deviceToken = body?.deviceToken;

  if (!deviceToken) return err(400, 'deviceToken required');

  return yield* Effect.catchCause(
    Effect.map(Effect.promise(() => pollCliAuth(c.env, deviceToken, clientKey(c.req.raw))), (polled) => json({ body: polled })),
    cliAuthFailed,
  );
})));

// No JSON approval: this family runs ahead of the CSRF check, so a cookie-only POST could mint a token.

// Not `/api/cli*`: that took `/api/client-errors`.
cliRoutes.use('/api/cli/*', (c, next) => settle(cliBearer(c, next)));

// The agent RPC endpoint has its own per-method policy (AGENT_RPC_ACCESS), so it precedes the access-token gate.
cliRoutes.post('/api/cli/workspaces/:name/rpc', (c) => settle(Effect.suspend(() => handleAgentRpc(c, decodeURIComponent(rawParam(c, 'name'))))));

cliRoutes.use('/api/cli/*', async (c, next) => {
  const denied = accessTokenDenial(c.get('cli'), c.req.method, cliPath(c));

  if (denied) return denied;
  await next();
});

// The account the bearer names, as `accountApi` reads it; the web family's gate names it from the session.
cliRoutes.use('/api/cli/*', ownerGate(), async (c, next) => {
  const cli = c.get('cli');

  c.set('account', { stub: cli.userDO, userId: cli.userId });
  await next();
});

// A preview opens only for its owner (`nimbus-route.ts`): the CLI's way in, as the app's page is a browser's.
cliRoutes.get(CLI_PREVIEW_ENTRY_PATH, async (c) => await previewEntry(c.req.raw, c.env, c.get('cli').userId));

cliRoutes.get('/api/cli/me', async (c) => {
  const cli = c.get('cli');

  return json({
    body: {
      user: { id: cli.userId, email: cli.email, displayName: cli.displayName },
      tokenHash: cli.tokenHash,
      token: { kind: cli.kind, scopes: cli.scopes === 'all' ? 'all' : cli.scopes },
    },
  });
});

cliRoutes.post('/api/cli/logout', async (c) => {
  const cli = c.get('cli');
  await cli.userDO.revokeCliTokenHash(c.get('owner'), cli.tokenHash);

  return json({ body: { ok: true } });
});

// Session inventory: lets a re-authenticated owner find and end bearers only stored as hashes.
// Interactive sessions only.
cliRoutes.get('/api/cli/sessions', async (c) =>
  json({ body: { sessions: await c.get('cli').userDO.listCliTokens(c.get('owner')) } }));

cliRoutes.delete('/api/cli/sessions', async (c) => {
  const result = await c.get('cli').userDO.revokeAllCliTokens(c.get('owner'));

  return json({ body: { ok: true, revoked: result.revoked } });
});

cliRoutes.delete('/api/cli/sessions/:hash{[a-f0-9]{64}}', async (c) => {
  await c.get('cli').userDO.revokeCliTokenHash(c.get('owner'), rawParam(c, 'hash'));

  return json({ body: { ok: true } });
});

// Scoped tokens stop at the access-token gate.
cliRoutes.get('/api/cli/profile', async (c) => json({ body: await c.get('cli').userDO.getProfileCatalog(c.get('owner')) }));

cliRoutes.put('/api/cli/profile', async (c) => answerCatalogPut(c.req.raw,
  async (catalog, expectedVersion) => c.get('cli').userDO.putProfileCatalog(c.get('owner'), catalog, expectedVersion),
  () => { notifyWorkspacesModelSettingsChanged(c.env, c.get('cli').userDO, c.executionCtx); }));

cliRoutes.get('/api/cli/tokens', async (c) =>
  json({ body: { tokens: await c.get('cli').userDO.listAccessTokens(c.get('owner')) } }));

cliRoutes.post('/api/cli/tokens', async (c) => {
  const cli = c.get('cli');

  // Step-up gated like webhook creation: requires a fresh `kinu auth`.
  if (!isFreshAuthTime(await sessionTokenMintedAt(c.env, cli))) {
    return err(401, 'step-up auth required: run `kinu auth` again. Minting access tokens needs a sign-in within the last 5 minutes.');
  }

  const body = await safeJson(c.req.raw, v.object({
    name: v.optional(v.string()),
    scopes: v.optional(v.array(v.string())),
  }));

  if (!body?.name?.trim() || !Array.isArray(body.scopes)) {
    return err(400, `name and scopes required (valid scopes: ${ACCESS_TOKEN_SCOPES.join(', ')})`);
  }

  const minted = await cli.userDO.mintAccessToken(c.get('owner'), cli.userId, body.name, body.scopes);

  if (!minted.ok) return err(400, minted.error);

  return json({
    body: {
      token: minted.token,
      name: minted.record.name,
      scopes: minted.record.scopes,
      createdAt: minted.record.createdAt,
    },
  }, { status: 201 });
});

cliRoutes.delete('/api/cli/tokens/:ref', async (c) => {
  const ref = decodeURIComponent(rawParam(c, 'ref'));
  const result = await c.get('cli').userDO.revokeAccessToken(c.get('owner'), ref);

  if (!result.revoked) return err(404, `No active access token matched "${ref}".`);

  return json({ body: { ok: true } });
});

cliRoutes.get('/api/cli/workspaces', async (c) =>
  json({ body: await c.get('cli').userDO.listActiveWorkspaces(c.get('owner')) }));

cliRoutes.post('/api/cli/workspaces/:name/connect-ticket', async (c) => {
  const cli = c.get('cli');
  const name = decodeURIComponent(rawParam(c, 'name'));

  if (!(await cli.userDO.hasWorkspace(c.get('owner'), name))) return err(404, `Workspace ${name} is not in your registry.`);

  const issued = await cli.userDO.issueCliAgentConnectTicket(c.get('owner'), {
    userId: cli.userId,
    agentName: name,
    cliTokenHash: cli.tokenHash,
  });

  if (!issued.ok || !issued.ticket || !issued.expiresAt) return err(403, issued.error ?? 'Could not issue connect ticket.');

  return json({ body: { ticket: issued.ticket, expiresAt: issued.expiresAt } });
});

cliRoutes.post('/api/cli/workspaces/:name/triggers/webhook', (c) => {
  return settle(Effect.gen(function* () {
    const cli = c.get('cli');
    const agent = yield* Effect.promise(async () => cliAgent(c.env, cli, decodeURIComponent(rawParam(c, 'name'))));

    if (agent instanceof Response) return agent;

    // Step-up gated on every path; the CLI's interactive-auth time is its token mint time.
    if (!isFreshAuthTime(yield* Effect.promise(async () => sessionTokenMintedAt(c.env, cli)))) {
      return err(401, 'step-up auth required: run `kinu auth` again. Webhook creation needs a sign-in within the last 5 minutes.');
    }

    // A webhook whose delivery URL cannot be signed is a row nobody can deliver to.
    if (webhookRouteSecret(c.env) === null) return err(503, WEBHOOK_ROUTE_UNAVAILABLE);
    const body = yield* Effect.promise(async () => safeJson(c.req.raw, WebhookRequestSchema));

    if (!body?.label || !body.auth_mode) return err(400, 'label and auth_mode required');
    const { label, auth_mode } = body;

    return yield* Effect.tryPromise({
      try: async () => {
        return json({
          body: await agent.createDurableWebhook({
            label,
            auth_mode,
            secret: body.secret,
            accepted_content_type: body.accepted_content_type,
            rate_limit_per_min: body.rate_limit_per_min,
          }),
        }, { status: 201 });
      },
      catch: (cause) => authoredRefusal({ doing: 'creating this webhook', cause }),
    });
  }));
});

cliRoutes.post('/api/cli/devices', (c) => settle(Effect.tryPromise({
  try: async () => {
    const cli = c.get('cli');
    const registration = await safeJson(c.req.raw, DeviceRegistrationRequestSchema);

    if (registration === null || !isDevicePublicKey(registration.publicKey)) return err(400, DEVICE_KEY_MALFORMED);
    const origin = new URL(c.req.url).origin;

    const { deviceId } = await cli.userDO.registerDevice(c.get('owner'), {
      publicKey: registration.publicKey, origin, label: registration.label, replaces: registration.replaces,
      join: registration.device, reenrol: registration.reenrol,
    });

    return json({ body: { deviceId, userId: cli.userId, origin } }, { status: 201 });
  },
  catch: (cause) => authoredRefusal({ doing: 'registering this device', cause }),
})));

// The account's routes the browser's session reaches too, under `/api/user`. A CI token's scopes were checked above:
// credentials are an interactive session's alone, as one writing a provider key could swap the account's inference.
cliRoutes.route('/api/cli', accountApi);

cliRoutes.all('/api/cli/*', async (c) => err(404, `No such CLI route: ${c.req.method} ${cliPath(c)}`));

async function cliAgent<Id>(
  env: CliRoutesEnv<Id>, cli: CliIdentity, name: string,
): Promise<CliAgentTarget | Response> {
  const result = await claimOwnedWorkspace(env, cli.userId, name, cli.admitted);

  if (Result.isFailure(result)) return err(result.failure.status, result.failure.error);

  return result.success;
}

/** The one method-shaped transport; AGENT_RPC_ACCESS table membership is the dispatch allowlist. */
function handleAgentRpc(c: CliContext, name: string): Effect.Effect<Response, KinuError> {
  return Effect.gen(function* () {
    const cli = c.get('cli');

    const body = yield* Effect.promise(() => safeJson(c.req.raw, v.object({
      method: v.string(),
      args: v.optional(v.array(JsonValueSchema)),
    })));

    const rpcMethod = body?.method ?? '';

    if (!rpcMethod) return err(400, 'method required');
    const args = body?.args ?? [];

    if (!isAgentRpcMethod(rpcMethod)) {
      return err(404, `No such agent RPC method: ${rpcMethod}`);
    }

    const access = requiredRpcAccess(rpcMethod);

    if (access === null || access === 'never') {
      return err(404, `No such agent RPC method: ${rpcMethod}`);
    }

    if (cli.kind === 'access') {
      const scope = rpcAccessScope(access);

      if (!scope) return err(403, `${rpcMethod} requires an interactive CLI session token. Sign in with: kinu auth`);

      if (!tokenAllows(cli, scope)) return err(403, `This access token does not have the ${scope} scope.`);
    }

    const agent = yield* Effect.promise(() => cliAgent(c.env, cli, name));

    if (agent instanceof Response) return agent;

    // The table check above is the trust boundary; each method validates its own args.
    const result: unknown = yield* Effect.tryPromise({
      try: async () => v.parse(v.function(), agent[rpcMethod])(...args),
      catch: (cause) => authoredRefusal({ doing: `calling ${rpcMethod}`, cause }),
    });

    // A failed fold leaves the write answered.
    if (rpcMovesOverview(rpcMethod)) {
      yield* Effect.promise(() => settleLogged('cli.overview_fold_failed', { doing: 'asking a workspace to fold its tile after a CLI write', otherwise: 'unavailable' }, () => agent.requestOverviewPush(), { workspace: name, method: rpcMethod }));
    }

    return json({ body: { result: result ?? null } });
  });
}

/** The session token's mint time (minting requires a live browser approval); access tokens never qualify. */
async function sessionTokenMintedAt<Id>(
  env: CliRoutesEnv<Id>, cli: CliIdentity,
): Promise<number | null> {
  if (cli.kind !== 'session') return null;
  const tokens = await cli.userDO.listCliTokens(await ownerCaller(env));

  return tokens.find((t) => t.tokenHash === cli.tokenHash)?.createdAt ?? null;
}

/** Default-deny for scoped `pta_…` tokens on route-shaped paths; unlisted routes stay interactive-only. */
function accessTokenDenial(
  cli: Pick<CliTokenIdentity, 'kind' | 'scopes'>, method: string, path: string,
): Response | null {
  if (cli.kind !== 'access') return null;

  if (path === '/me' && method === 'GET') return null; // identity introspection works for any valid bearer
  const required = requiredAccessScope(method, path);

  if (!required) {
    return err(403, 'This operation requires an interactive CLI session token. Sign in with: kinu auth');
  }

  if (!tokenAllows(cli, required)) {
    return err(403, `This access token does not have the ${required} scope.`);
  }

  return null;
}

function requiredAccessScope(method: string, path: string): AccessTokenScope | null {
  if (method === 'GET' && (path === '/workspaces' || path === '/models' || path === '/usage')) return 'workspace.read';

  // Opening a preview runs its slate as the owner, as an executor command does.
  if (method === 'GET' && path === '/preview') return 'workspace.exec';

  if (method === 'POST' && /^\/workspaces\/[^/]+\/connect-ticket$/.test(path)) return 'workspace.exec';

  return null;
}

function approvalOrigin<Id>(env: CliRoutesEnv<Id>, url: URL): string {
  const configured = env.CLI_APPROVAL_ORIGIN ?? '';

  return (configured === '' ? url.origin : configured).replace(/\/+$/, '');
}

function clientKey(request: Request): string {
  return request.headers.get('cf-connecting-ip')
    ?? request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
    ?? 'unknown';
}

function renderBrowserApproval<Id>(request: Request, env: CliRoutesEnv<Id>): Effect.Effect<Response, KinuError> {
  return Effect.gen(function* () {
    const identity = yield* sessionGate(request, env);

    if (identity instanceof Response) return identity;
    const url = new URL(request.url);
    const code = url.searchParams.get('code');

    if (!code) return html('Connect the Kinu CLI', '<p>This link has no sign-in code. Run <code>kinu auth</code> in your terminal and open the link it prints.</p>', 400);
    const requestInfo = yield* Effect.promise(() => inspectCliAuth(env, code));

    if (!requestInfo) {
      return html('Connect the Kinu CLI', '<p>This sign-in code is unknown or has expired. Run <code>kinu auth</code> again.</p>', 400);
    }

    if (requestInfo.status === 'expired') {
      return html('Connect the Kinu CLI', '<p>This sign-in code has expired. Run <code>kinu auth</code> again.</p>', 400);
    }

    if (requestInfo.status === 'approved' || requestInfo.status === 'consumed') {
      return html('Connect the Kinu CLI', '<p>This terminal is already approved. You can go back to it.</p>');
    }

    const csrf = randomToken(32);
    const expiresAt = new Date(requestInfo.expiresAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });

    return html('Connect the Kinu CLI', `
    <p>A terminal asked to sign in to your Kinu account.</p>
    <dl>
      <div><dt>Terminal</dt><dd>${escapeHtml(requestInfo.deviceName)}</dd></div>
      <div><dt>Code</dt><dd><code>${escapeHtml(requestInfo.userCode)}</code></dd></div>
      <div><dt>Account</dt><dd>${escapeHtml(identity.email)}</dd></div>
      <div><dt>Expires</dt><dd>${escapeHtml(expiresAt)}</dd></div>
    </dl>
    <form method="post" action="/cli/auth">
      <input type="hidden" name="userCode" value="${escapeHtml(requestInfo.userCode)}" />
      <input type="hidden" name="csrf" value="${escapeHtml(csrf)}" />
      <button type="submit">Approve this terminal</button>
    </form>
    <p class="muted">Approve only if this code matches the one in your terminal.</p>
  `, 200, {
      headers: {
        'set-cookie': csrfCookie(csrf),
        'cache-control': 'no-store',
      },
    });
  });
}

function approveFromBrowser<Id>(request: Request, env: CliRoutesEnv<Id>): Effect.Effect<Response, KinuError> {
  return Effect.gen(function* () {
    // The Worker's own gate: this page answers ahead of it.
    const identity = yield* sessionGate(request, env);

    if (identity instanceof Response) return identity;

    const form = yield* Effect.catchCause(Effect.promise(() => request.formData()), (failed) => (classify({ cause: Cause.squash(failed) }) === 'malformed-input'
      ? Effect.succeed(html('Connect the Kinu CLI', '<p>The approval form was incomplete. Refresh the page and try again.</p>', 400))
      : Effect.failCause(failed)));

    if (form instanceof Response) return form;

    const code = textField(form, 'userCode');
    const csrf = textField(form, 'csrf');
    const cookieCsrf = readCookie(request, CLI_APPROVAL_CSRF_COOKIE_NAME);

    if (!csrf || !cookieCsrf || !timingSafeEqual(csrf, cookieCsrf)) {
      return html('Connect the Kinu CLI', '<p>This approval page has expired. Refresh it and try again.</p>', 403);
    }

    if (!code) return html('Connect the Kinu CLI', '<p>This link has no sign-in code. Run <code>kinu auth</code> in your terminal and open the link it prints.</p>', 400);

    return yield* Effect.catchCause(Effect.as(Effect.promise(() => approveCliAuth(env, code, identity, clientKey(request))), html('Connect the Kinu CLI', '<p>The Kinu CLI is connected. You can go back to your terminal.</p>', 200, {
      headers: {
        'set-cookie': clearCsrfCookie(),
        'cache-control': 'no-store',
      },
    })), (failed) => Effect.sync(() => {
      const error = authoredRefusal({ doing: 'approving this sign-in', cause: Cause.squash(failed) });
      diagnostics.failure('cli.approval_failed', error);

      // The person's own mistake (a code unknown, expired or used) is theirs to fix; anything else is ours, said so, in
      // words that quote nothing of what failed underneath.
      return html('Connect the Kinu CLI', `<p>${escapeHtml(publicText(error))}</p>`, error instanceof RateLimitError ? 429 : ERROR_STATUS[error.code]);
    }));
  });
}

function installPageResponse(origin: string): Response {
  return new Response(installDocument(buildCliInstallCommand({ origin })), installPageInit());
}

function installPageInit(): ResponseInit {
  return {
    headers: publicHtmlHeaders(),
  };
}

function installScriptResponse(origin: string, head = false): Response {
  const script = `#!/usr/bin/env bash
set -euo pipefail

KINU_ORIGIN="\${KINU_ORIGIN:-${origin}}"
KINU_HOME="\${KINU_HOME:-$HOME/.kinu}"
BIN_DIR="$KINU_HOME/bin"
BIN_PATH="$BIN_DIR/kinu"
# The calling shell's PATH. This script is that shell's child, so it can change only its own copy.
CALLER_PATH="$PATH"
YES=0
NO_SETUP=0
CONNECT=0
CONNECT_LABEL=""
CONNECT_DEVICE=""
CONNECT_JOIN=""
CONNECT_ROOT=""
UNINSTALL=0
PURGE=0

while [ "$#" -gt 0 ]; do
  case "$1" in
    -y|--yes) YES=1 ;;
    --no-setup) NO_SETUP=1 ;;
    --setup) NO_SETUP=0 ;;
    --connect) CONNECT=1 ;;
    --label)
      shift
      [ "$#" -gt 0 ] || { echo "--label requires a value" >&2; exit 2; }
      CONNECT=1
      CONNECT_LABEL="$1"
      ;;
    --device)
      shift
      [ "$#" -gt 0 ] || { echo "--device requires a value" >&2; exit 2; }
      CONNECT=1
      CONNECT_DEVICE="$1"
      ;;
    --join)
      shift
      [ "$#" -gt 0 ] || { echo "--join requires a value" >&2; exit 2; }
      CONNECT=1
      CONNECT_JOIN="$1"
      ;;
    --root)
      shift
      [ "$#" -gt 0 ] || { echo "--root requires a value" >&2; exit 2; }
      CONNECT=1
      CONNECT_ROOT="$1"
      ;;
    --origin)
      shift
      [ "$#" -gt 0 ] || { echo "--origin requires a value" >&2; exit 2; }
      KINU_ORIGIN="\${1%/}"
      ;;
    --uninstall) UNINSTALL=1 ;;
    --purge) PURGE=1 ;;
    --update) ;;
    *) echo "Unknown option: $1" >&2; exit 2 ;;
  esac
  shift
done
KINU_ORIGIN="\${KINU_ORIGIN%/}"

say() { printf '%s\\n' "$*"; }
die() { printf 'Kinu install error: %s\\n' "$*" >&2; exit 1; }

case "$(uname -s)" in
  Darwin|Linux) ;;
  *) die "macOS and Linux are supported by this installer." ;;
esac

if [ "$UNINSTALL" = "1" ]; then
  for link_dir in "$HOME/.local/bin" "$HOME/bin" /usr/local/bin; do
    if [ -L "$link_dir/kinu" ] && [ "$(readlink "$link_dir/kinu")" = "$BIN_PATH" ]; then
      rm -f "$link_dir/kinu" 2>/dev/null || true
    fi
  done
  rm -f "$BIN_PATH"
  if [ "$PURGE" = "1" ]; then rm -rf "$KINU_HOME"; fi
  say "Kinu CLI removed."
  exit 0
fi

need() {
  command -v "$1" >/dev/null 2>&1 || die "$1 is required but was not found."
}

need curl
need tar
need mktemp

# Permission probes (test -r/-w) pass even without a controlling terminal,
# so actually open /dev/tty: the redirect itself must work or the
# interactive steps would die with "/dev/tty: No such device or address".
has_tty() {
  ( exec </dev/tty >/dev/tty ) 2>/dev/null
}

# Interactive children get the terminal on stdin and must leave it sane; if
# one dies mid-prompt anyway, restore the terminal before surfacing failure.
run_on_tty() {
  rc=0
  env KINU_HOME="$KINU_HOME" "$@" < /dev/tty || rc=$?
  if [ "$rc" -ne 0 ]; then
    stty sane < /dev/tty 2>/dev/null || true
  fi
  return "$rc"
}

run_setup_if_requested() {
  if [ "$NO_SETUP" = "1" ]; then return 0; fi
  if ! has_tty; then
    say "Setup was not started because no interactive terminal is attached."
    say "Run: $BIN_PATH setup --origin $KINU_ORIGIN"
    return 0
  fi
  say "Starting Kinu setup..."
  if [ "$YES" = "1" ]; then
    run_on_tty "$BIN_PATH" setup --origin "$KINU_ORIGIN" --account-only --yes
  else
    run_on_tty "$BIN_PATH" setup --origin "$KINU_ORIGIN" --account-only
  fi
}

run_connect_if_requested() {
  if [ "$CONNECT" != "1" ]; then return 0; fi
  set -- connect
  if [ -n "$CONNECT_LABEL" ]; then set -- "$@" --label "$CONNECT_LABEL"; fi
  if [ -n "$CONNECT_DEVICE" ]; then set -- "$@" --device "$CONNECT_DEVICE"; fi
  if [ -n "$CONNECT_JOIN" ]; then set -- "$@" --join "$CONNECT_JOIN"; fi
  if [ -n "$CONNECT_ROOT" ]; then set -- "$@" --root "$CONNECT_ROOT"; fi
  # The machine joins the deployment that served this script, not the CLI's default.
  if has_tty; then
    run_on_tty env KINU_ORIGIN="$KINU_ORIGIN" "$BIN_PATH" "$@"
  else
    KINU_HOME="$KINU_HOME" KINU_ORIGIN="$KINU_ORIGIN" "$BIN_PATH" "$@"
  fi
}

# The launcher is on disk by now. Running it once with the refresh set is what
# fetches the build, and installs Bun when this machine has none it can use, so
# the download has exactly one implementation. REFRESH_ONLY stops it after the
# swap: the staged build already answered --version there.
download_cli() {
  # </dev/null: under curl|bash our stdin is the unread remainder of this
  # script: a child that reads stdin would consume it mid-execution.
  KINU_HOME="$KINU_HOME" KINU_ORIGIN="$KINU_ORIGIN" KINU_REFRESH_CLI=1 KINU_REFRESH_ONLY=1 "$BIN_PATH" </dev/null \\
    || die "Kinu CLI download failed."
}

# The only way the calling shell can run kinu at once: a directory its PATH
# already lists. Only the usual user and local bin directories qualify, in the
# caller's PATH order; another tool's bin directory is not ours to write into.
link_into_caller_path() {
  link_ifs="$IFS"
  IFS=:
  set -f
  for link_dir in $CALLER_PATH; do
    case "$link_dir" in "$HOME/.local/bin"|"$HOME/bin"|/usr/local/bin) ;; *) continue ;; esac
    case "$link_dir" in "$HOME"/*) mkdir -p "$link_dir" 2>/dev/null || true ;; esac
    if [ ! -d "$link_dir" ] || [ ! -w "$link_dir" ]; then continue; fi
    # A kinu there that is not a link is not this installer's to replace.
    if [ -e "$link_dir/kinu" ] && [ ! -L "$link_dir/kinu" ]; then continue; fi
    if ln -sfn "$BIN_PATH" "$link_dir/kinu"; then break; fi
  done
  set +f
  IFS="$link_ifs"
}

# What \`kinu\` runs in the calling shell now, or nothing.
caller_kinu() {
  (PATH="$CALLER_PATH"; command -v kinu 2>/dev/null) || true
}

mkdir -p "$BIN_DIR"
chmod 700 "$KINU_HOME"

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

say "Downloading Kinu CLI..."
curl -fsSL "$KINU_ORIGIN/downloads/kinu" -o "$tmp/kinu"
chmod 755 "$tmp/kinu"
mv "$tmp/kinu" "$BIN_PATH"
download_cli
link_into_caller_path

case ":$PATH:" in
  *":$BIN_DIR:"*) ;;
  *)
    profile=""
    shell_name="$(basename "\${SHELL:-}")"
    if [ "$shell_name" = "zsh" ]; then profile="$HOME/.zshrc";
    # macOS terminals open login shells, which read .bash_profile and never .bashrc.
    elif [ "$shell_name" = "bash" ] && [ "$(uname -s)" = "Darwin" ]; then profile="$HOME/.bash_profile";
    elif [ "$shell_name" = "bash" ]; then profile="$HOME/.bashrc";
    else profile="$HOME/.profile"; fi
    profile_line="export PATH=\\"$BIN_DIR:\\$PATH\\""
    if [ "$BIN_DIR" = "$HOME/.kinu/bin" ]; then
      profile_line='export PATH="$HOME/.kinu/bin:$PATH"'
    fi
    if touch "$profile" 2>/dev/null; then
      if grep -F "$BIN_DIR" "$profile" >/dev/null 2>&1; then
        :
      elif [ "$BIN_DIR" = "$HOME/.kinu/bin" ] && grep -F '$HOME/.kinu/bin' "$profile" >/dev/null 2>&1; then
        :
      else
        {
          printf '\\n# Kinu CLI\\n'
          printf '%s\\n' "$profile_line"
        } >> "$profile"
        say "Added $BIN_DIR to $profile."
      fi
    elif [ ! -w "$profile" ]; then
      say "Add $BIN_DIR to PATH to use kinu from any directory."
    fi
    export PATH="$BIN_DIR:$PATH"
    ;;
esac
say "Kinu installed."
run_setup_if_requested
run_connect_if_requested

if [ "$NO_SETUP" = "1" ] && [ "$CONNECT" != "1" ]; then
  say "Next:"
  say "  kinu setup --origin $KINU_ORIGIN"
  say "  kinu create"
else
  say "Kinu CLI is ready."
fi

# The profile line above serves every LATER shell. When no directory on the
# calling shell's PATH could take the link, that shell still needs the export,
# said last, where the user is still looking.
found="$(caller_kinu)"
if [ -z "$found" ]; then
  say ""
  say "To use kinu in this shell now, run:"
  say "  export PATH=\\"$BIN_DIR:\\$PATH\\""
elif [ "$found" != "$BIN_PATH" ] && [ "$(readlink "$found" 2>/dev/null || true)" != "$BIN_PATH" ]; then
  say ""
  say "This shell finds another kinu first, at $found. To use this one, run:"
  say "  export PATH=\\"$BIN_DIR:\\$PATH\\""
fi
`;

  return new Response(head ? null : script, {
    headers: {
      'content-type': 'text/x-shellscript; charset=utf-8',
      'x-content-type-options': 'nosniff',
      'cache-control': 'no-store',
    },
  });
}

/** 404 loudly: an SPA shell served as `application/gzip` would make install checksums fail mysteriously. */
interface CliAssetRequest {
  request: Request;
  env: { readonly ASSETS: AssetFetcher };
  pathname: string;
  contentType: string;
  head: boolean;
}

async function cliDownloadAssetResponse(download: CliAssetRequest): Promise<Response> {
  const { request, env, pathname, contentType, head } = download;

  const asset = await fetchDeployedAsset(env, request.url, pathname);

  if (!asset) {
    const body = `Deployment incomplete: ${pathname} was not published by this deployment.\n`
      + 'Redeploy with `bun run release`, or retry shortly if a deploy is in flight.\n';

    return new Response(head ? null : body, {
      status: 404,
      headers: {
        'content-type': 'text/plain; charset=utf-8',
        'x-content-type-options': 'nosniff',
        'cache-control': 'no-store',
      },
    });
  }

  const headers = new Headers(asset.headers);
  headers.set('content-type', contentType);
  headers.set('x-content-type-options', 'nosniff');
  headers.set('cache-control', 'no-store');

  return new Response(head ? null : asset.body, { status: 200, headers });
}

function cliShimResponse(origin: string, head = false): Response {
  const script = `#!/usr/bin/env bash
set -euo pipefail

KINU_HOME="\${KINU_HOME:-$HOME/.kinu}"
KINU_ORIGIN="\${KINU_ORIGIN:-${origin}}"
CLI_ROOT="$KINU_HOME/cli"
CLI_DIR="$CLI_ROOT/current"

${cliPlatformShell()}
RUNTIME_URL="\${KINU_ORIGIN}${CLI_RUNTIME_PATH}"

${bunResolutionShell()}

# Every Bun that runs code runs in the caller's directory, which may be a cloned repo: its bunfig.toml preload
# and .env stay out. The CLI's own Bun children take the same flags from core.
KINU_BUN_ISOLATED=(${ISOLATED_BUN_FLAGS.join(' ')})

die() {
  echo "Kinu update error: $*" >&2
  exit 1
}

# The one lock every writer of the CLI tree takes (this launcher, 'kinu update'
# and its detached child), in the record cli-backend's tryLock writes: a symlink
# naming the protocol, platform, a token, the holder's pid and that process's
# generation, made atomically or refused. A holder the kernel proves gone (its
# pid absent, or running another generation) is taken over, never waited on.
CLI_LOCK="$CLI_ROOT/.lock"
CLI_LOCK_RECORD=""
# A pid's generation as the CLI reads it (process-generation.ts): Linux's start
# ticks (/proc/<pid>/stat field 22), macOS's ps lstart hashed as base64url.
# Exits 1 for no such process and 2 where the generation cannot be read, so an
# unreadable holder is never taken for a gone one.
process_generation() {
  if [ "$KINU_OS" = linux ]; then
    [ -e "/proc/$1" ] || return 1
    stat_line="$(cat "/proc/$1/stat" 2>/dev/null)" || { [ -e "/proc/$1" ] && return 2; return 1; }
    set -- \${stat_line##*) }
    [ -n "\${20}" ] || return 2
    printf '%s' "\${20}"
  else
    lstart="$(LC_ALL=C LANG=C /bin/ps -p "$1" -o lstart= 2>/dev/null)"
    case $? in 0) ;; 1) return 1 ;; *) return 2 ;; esac
    lstart="\${lstart#"\${lstart%%[![:space:]]*}"}"
    lstart="\${lstart%"\${lstart##*[![:space:]]}"}"
    [ -n "$lstart" ] || return 2
    printf '%s' "$lstart" | shasum -a 256 | cut -c1-64 | xxd -r -p | base64 | tr '+/' '-_' | tr -d '=\n'
  fi
}
lock_token() {
  if [ -r /proc/sys/kernel/random/uuid ]; then cat /proc/sys/kernel/random/uuid; else uuidgen | tr 'A-F' 'a-f'; fi
}
take_cli_lock() {
  mkdir -p "$CLI_ROOT"
  own="$(process_generation $$)" || return 1
  CLI_LOCK_RECORD="v1 $KINU_OS $(lock_token) $$ $own"
  attempt=0
  while [ "$attempt" -lt 2 ]; do
    attempt=$((attempt + 1))
    # A real directory is an earlier launcher's lock (its pid inside), and ln would make the link inside it: taken
    # over only once that pid names no process.
    if [ -d "$CLI_LOCK" ] && [ ! -L "$CLI_LOCK" ]; then
      old_pid="$(cat "$CLI_LOCK/pid" 2>/dev/null || true)"
      # No pid yet (the earlier launcher writes it after making the directory) is a live holder's.
      case "$old_pid" in ''|*[!0-9]*) return 1 ;; esac
      process_generation "$old_pid" >/dev/null
      [ $? -eq 1 ] || return 1
      rm -rf "$CLI_LOCK"
      continue
    fi
    if ln -s "$CLI_LOCK_RECORD" "$CLI_LOCK" 2>/dev/null; then
      trap 'release_cli_lock' EXIT
      return 0
    fi
    held="$(readlink "$CLI_LOCK" 2>/dev/null || true)"
    set -- $held
    # Another platform's record, or one this reads no protocol in, is never proven abandoned.
    [ "$#" -eq 5 ] && [ "$1" = v1 ] && [ "$2" = "$KINU_OS" ] || return 1
    current="$(process_generation "$4")"
    case $? in
      1) ;;
      0) [ "$current" = "$5" ] && return 1 ;;
      *) return 1 ;;
    esac
    [ "$(readlink "$CLI_LOCK" 2>/dev/null || true)" = "$held" ] && rm -f "$CLI_LOCK"
  done
  return 1
}
release_cli_lock() {
  [ "$(readlink "$CLI_LOCK" 2>/dev/null || true)" = "$CLI_LOCK_RECORD" ] && rm -f "$CLI_LOCK"
  return 0
}

# The release manifest is SIGNED at build with a key this deployment never
# holds, and the public half is pinned into this launcher: a download is
# verified against the checksum the signature covers, never against a
# checksum the origin chooses for itself (a hostile or compromised deploy
# could otherwise hand every machine bytes to run: SECURITY-devices C1).
# The downloads start together and need no Bun; nothing downloaded is unpacked
# or run until the signature and the signed checksum for it verify, so a
# release the pinned key did not sign still lands nothing. The signed checksums
# are read from the manifest per artifact. The verification runs on the Bun
# this launcher resolved: Ed25519 over WebCrypto.
RELEASE_SIGNING_PUBLIC_KEY="\${KINU_RELEASE_SIGNING_PUBLIC_KEY:-${RELEASE_SIGNING_PUBLIC_KEY}}"
MANIFEST_URL="\${KINU_ORIGIN}${CLI_VERSION_PATH}"
DOWNLOADS=""
verify_release() {
  manifest="$1"
  wait "$2" || die "Could not download the release manifest from $MANIFEST_URL."
  "$KINU_BUN" "\${KINU_BUN_ISOLATED[@]}" -e '
    const [file, publicKeyHex] = process.argv.slice(1);
    const manifest = JSON.parse(require("fs").readFileSync(file, "utf8"));
    const checksums = manifest.checksums, signature = manifest.signature, version = manifest.version;
    const fail = (why) => { console.error(why); process.exit(1); };
    if (typeof version !== "string" || typeof signature !== "string" || Object(checksums) !== checksums) fail("the release manifest carries no signature; nothing is installed");
    const lines = Object.entries(checksums).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([p, d]) => p + " " + String(d).toLowerCase());
    const message = new TextEncoder().encode(["kinu-release-v1", version, ...lines, ""].join("\\n"));
    const key = Uint8Array.from(publicKeyHex.match(/../g), (pair) => parseInt(pair, 16));
    const sig = Uint8Array.from(Buffer.from(signature, "base64"));
    crypto.subtle.importKey("raw", key, { name: "Ed25519" }, false, ["verify"])
      .then((k) => crypto.subtle.verify("Ed25519", k, sig, message))
      .then((ok) => { if (!ok) fail("the release signature does not verify against the pinned key; nothing is installed"); });
  ' "$manifest" "$RELEASE_SIGNING_PUBLIC_KEY" || die "The release is not one this launcher trusts."
}
signed_checksum() {
  "$KINU_BUN" "\${KINU_BUN_ISOLATED[@]}" -e '
    const [file, artifact] = process.argv.slice(1);
    const manifest = JSON.parse(require("fs").readFileSync(file, "utf8"));
    const digest = manifest.checksums && manifest.checksums[artifact];
    if (typeof digest !== "string" || !/^[0-9a-f]{64}$/i.test(digest)) { console.error("the signed release names no " + artifact); process.exit(1); }
    console.log(digest.toLowerCase());
  ' "$1" "$2"
}
# Each download is verified against the SIGNED checksum for its path. An
# incomplete deploy answers a download path with the SPA shell, and unpacking
# an HTML page as a tarball is how an install fails without saying why.
fetch_verified() {
  url="$1"
  into="$2"
  manifest="$3"
  artifact="/downloads/\${url##*/downloads/}"
  expected="$(signed_checksum "$manifest" "$artifact")" || die "The signed release names no $artifact."
  [ -n "$expected" ] || die "The signed checksum for $url is empty."
  wait "$4" || die "Could not download $url."
  if command -v sha256sum >/dev/null 2>&1; then
    actual="$(sha256sum "$into" | awk '{print $1}')"
  elif command -v shasum >/dev/null 2>&1; then
    actual="$(shasum -a 256 "$into" | awk '{print $1}')"
  else
    die "sha256sum or shasum is required to verify the Kinu download."
  fi
  [ "$actual" = "$expected" ] || die "Checksum mismatch for $url."
}

# The published artifacts are the CLI, already built. Unpacking them IS the
# install: there is no dependency graph to resolve on this machine, so no
# package manager, no registry and no postinstall script runs here.
#
# Both unpack over one staging tree beside the installed one, that tree answers
# --version before anything moves, and then the swap (adopt_tree) puts it in
# place: an interrupted download or a build that cannot launch leaves the
# installed CLI as it was. The tree it replaced stays as prev for one launch
# (see below). The staging directories are removed on every exit, die
# included: a RETURN trap never fired on one.
refresh_cli() {
  mkdir -p "$CLI_ROOT"
  tmp="$(mktemp -d)"
  next="$CLI_ROOT/next-$$"
  trap 'kill $DOWNLOADS 2>/dev/null || true; rm -rf "$tmp" "$next"; release_cli_lock' EXIT
  curl -fsSL "$MANIFEST_URL" -o "$tmp/kinu-version.json" & manifest_pid=$!
  curl -fsSL "$TARBALL_URL" -o "$tmp/cli.tar.gz" & tarball_pid=$!
  curl -fsSL "$RUNTIME_URL" -o "$tmp/runtime.tar.gz" & runtime_pid=$!
  DOWNLOADS="$manifest_pid $tarball_pid $runtime_pid"
  provide_bun
  echo "Using Bun $("$KINU_BUN" --version) at $KINU_BUN." >&2
  verify_release "$tmp/kinu-version.json" "$manifest_pid"
  fetch_verified "$TARBALL_URL" "$tmp/cli.tar.gz" "$tmp/kinu-version.json" "$tarball_pid"
  fetch_verified "$RUNTIME_URL" "$tmp/runtime.tar.gz" "$tmp/kinu-version.json" "$runtime_pid"
  DOWNLOADS=""
  mkdir -p "$tmp/extract"
  tar -xzf "$tmp/cli.tar.gz" -C "$tmp/extract"
  tar -xzf "$tmp/runtime.tar.gz" -C "$tmp/extract"
  [ -f "$tmp/extract/kinu/cli.js" ] || die "The Kinu build archive carries no cli.js."
  rm -rf "$next"
  mv "$tmp/extract/kinu" "$next"
  "$KINU_BUN" "\${KINU_BUN_ISOLATED[@]}" run "$next/cli.js" --version >/dev/null 2>&1 || die "The downloaded Kinu build does not launch."
  adopt_tree "$next"
  rm -rf "$tmp"
}

# The swap, written so a kill at any line leaves a runnable tree. The
# last-known-good prev is kept until the new current is in place: prev goes to
# prev.old, current to prev, the proven tree to current, and only then does
# prev.old go. Between the second and third lines there is no current, and
# recover_current below finds the proven next-* on the next launch, or prev.
adopt_tree() {
  proven="$1"
  rm -rf "$CLI_ROOT/prev.old"
  if [ -d "$CLI_DIR" ]; then
    [ -d "$CLI_ROOT/prev" ] && mv "$CLI_ROOT/prev" "$CLI_ROOT/prev.old"
    mv "$CLI_DIR" "$CLI_ROOT/prev"
  fi
  mv "$proven" "$CLI_DIR"
  rm -rf "$CLI_ROOT/prev.old"
}

# A launch that finds no current recovers one before it downloads anything: a
# staged next-* that answers --version is the build a killed swap had already
# proven, and prev is the build that last ran. Answers 1 only when neither is
# there, which is what makes the download the last resort.
recover_current() {
  [ -f "$CLI_DIR/cli.js" ] && return 0
  for candidate in "$CLI_ROOT"/next-*; do
    [ -f "$candidate/cli.js" ] || continue
    if "$KINU_BUN" "\${KINU_BUN_ISOLATED[@]}" run "$candidate/cli.js" --version >/dev/null 2>&1; then
      rm -rf "$CLI_DIR"
      adopt_tree "$candidate"
      return 0
    fi
    rm -rf "$candidate"
  done
  if [ -d "$CLI_ROOT/prev.old" ] && [ ! -d "$CLI_ROOT/prev" ]; then mv "$CLI_ROOT/prev.old" "$CLI_ROOT/prev"; fi
  if [ -f "$CLI_ROOT/prev/cli.js" ]; then
    rm -rf "$CLI_DIR"
    mv "$CLI_ROOT/prev" "$CLI_DIR"
    return 0
  fi
  return 1
}

# The launch check. A prev tree means the last launch, or a background refresh
# since, swapped current in without running it here. Run it once: a current
# that answers --version is kept and prev is dropped; one that does not is the
# build that just landed, and prev comes back. Nothing here downloads.
check_launch() {
  [ -d "$CLI_ROOT/prev" ] || return 0
  if "$KINU_BUN" "\${KINU_BUN_ISOLATED[@]}" run "$CLI_DIR/cli.js" --version >/dev/null 2>&1; then
    rm -rf "$CLI_ROOT/prev"
  else
    echo "Kinu: the installed build does not launch; restoring the previous one." >&2
    rm -rf "$CLI_DIR"
    mv "$CLI_ROOT/prev" "$CLI_DIR"
  fi
}

# A refresh starts its downloads before it provides Bun, so the two overlap;
# every other launch needs Bun now to check what is installed.
if [ "\${KINU_REFRESH_CLI:-0}" != "1" ]; then provide_bun; fi

# 'kinu update' is the CLI's own command: it stages, verifies and swaps its
# tree the same way, then rewrites this script. The launcher downloads only
# when asked (the installer) or when there is nothing to run.
# Under the tree's lock: a background refresh in flight lands the same build,
# so a launcher that cannot take the lock runs what is installed and does no
# download of its own (a missing current with the lock held is that refresh's
# own window; it is retried on the next launch).
if take_cli_lock; then
  if [ "\${KINU_REFRESH_CLI:-0}" = "1" ] || ! recover_current; then
    refresh_cli
  else
    check_launch
  fi
  release_cli_lock
  trap - EXIT
fi
[ -n "$KINU_BUN" ] || provide_bun
# Whatever the CLI shells out to gets the same Bun this launcher verified.
PATH="\${KINU_BUN%/*}:$PATH"
export PATH

# The installer's refresh ends here: the staged build already answered --version.
if [ "\${KINU_REFRESH_ONLY:-0}" = "1" ]; then
  [ -f "$CLI_DIR/cli.js" ] || die "No Kinu build is installed."
  exit 0
fi

# The deployment that served this launcher: the CLI's origin where neither KINU_ORIGIN nor a sign-in names one, so a
# CLI installed from a deployment other than kinu.run signs in, updates and reports against that deployment.
export KINU_LAUNCHER_ORIGIN="${origin}"

# In the caller's directory, which is the session's project.
exec "$KINU_BUN" "\${KINU_BUN_ISOLATED[@]}" run "$CLI_DIR/cli.js" "$@"
`;

  return new Response(head ? null : script, {
    headers: {
      'content-type': 'text/x-shellscript; charset=utf-8',
      'x-content-type-options': 'nosniff',
      'cache-control': 'no-store',
    },
  });
}

/** Rate limits are 429, caller-correctable code failures are 400, a platform failure of an object that outlasted the
 *  store's retries is 503 (try again), and everything else (KV outage, a UserDO refusal, …) is a real 500. */
function cliAuthError(e: Error): Effect.Effect<Response, KinuError> {
  if (e instanceof RateLimitError) return Effect.succeed(err(429, e.message));

  if (e instanceof CliAuthCodeError) return Effect.succeed(err(400, e.message));
  const transient = classifyDoCall(e);

  return Effect.fail(toKinuError({
    doing: 'answering a CLI sign-in request', cause: e, otherwise: isRetryableDoCall(transient) || transient === 'overloaded' ? 'unavailable' : 'io',
  }));
}


function html(title: string, body: string, status = 200, init: ResponseInit = {}): Response {
  const headers = new Headers(publicHtmlHeaders());

  for (const [name, value] of new Headers(init.headers)) headers.set(name, value);

  return new Response(approvalDocument(title, body), { ...init, status, headers });
}

function toError(thrown: { cause: unknown }): Error {
  return thrown.cause instanceof Error ? thrown.cause : new Error(renderThrownChain(thrown));
}

/** A file under a text field's name reads as absent. */
function textField(form: FormData, name: string): string {
  const raw = form.get(name);

  return raw === null || raw instanceof Blob ? '' : raw;
}

const CLI_APPROVAL_CSRF_LIFE_MS = 600_000;

const CSRF_COOKIE_SCOPE = { path: '/cli/auth', sameSite: 'Strict' } as const;

function csrfCookie(value: string): string {
  return setCookie(CLI_APPROVAL_CSRF_COOKIE_NAME, value, CLI_APPROVAL_CSRF_LIFE_MS, CSRF_COOKIE_SCOPE);
}

function clearCsrfCookie(): string {
  return setCookie(CLI_APPROVAL_CSRF_COOKIE_NAME, '', 0, CSRF_COOKIE_SCOPE);
}

