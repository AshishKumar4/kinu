/** `/api/user/*`, behind the session gate. `GET /credentials` never returns a secret. */
import { Cause, Effect } from 'effect';
import { Hono, type Context } from 'hono';
import type { UserDO } from './user-do';
import { accountObject } from './roster-socket';
import { pictureKey, PictureAddressSchema, readPictureInMode, type PictureBucket } from '../slates/pictures';
import { connectedPath, GOOGLE_OAUTH_CRED_KEY, FILES_VIEW_CONFIG_KEY, filesViewNamed, PROFILE_CATALOG_CONFIG_KEY, THEME_CONFIG_KEY, THEME_NAMES, themeNamed, USER_WEB_SEARCH_TEST_PATH } from '@kinu.run/core';
import { BOX_SIZE_ORDER } from '@kinu.run/devbox/sizes';
import { accountComputerSize, COMPUTER_SIZE_CONFIG_KEY } from '../computer-size';
import { DEVICE_TIERS, ImportedFactsSchema, JsonValueSchema, MCP_OAUTH_CALLBACK_PATH, PLATFORM_LIMITS, readBounded } from '@kinu.run/core';
import { AccountImportSourceSchema } from './account-memory';
import { diagnostics, authoredRefusal, renderThrownChain, settle, KinuError } from '@kinu.run/core/obs';
import { isEvalServiceIdentity } from '../eval/abort-route';
import { buildCliAuthCommand, buildCliInstallCommand, buildCliSetupCommand, normalizeCliOrigin } from '@kinu.run/core';
import { listProviderCatalog } from './available-models';
import { notifyWorkspacesModelSettingsChanged, type CreateWorkspaceEnv } from './workspace-access';
import type { CloudWorkspaceRegistry } from './workspace-create';
import type { ObjectNamespace } from '@kinu.run/core';
import { displayNameProblem, err, json, safeJson, safeJsonParse } from '@kinu.run/core';
import type { UserCaller } from '@kinu.run/core';
import { isControlPlaneOperator, isListedOperator, type AdminGateEnv } from '../control-plane/admin-caller';
import { completeGoogleConnect, GOOGLE_CONNECT_STATE_PREFIX, googleConnectable, startGoogleConnect, type GoogleConnectEnv } from './google-connect';
import { controlPlaneStub, hasControlPlane } from '../control-plane/stub';
import type { IndexFeedSink } from '../control-plane/index-feed';
import type { ControlPlaneDO } from '../control-plane/control-plane-do';
import { internalCaller } from '@kinu.run/core/control-plane';
import { ownerGate, rawParam, type ApiVariables, type FamilyEnv } from '../api/context';
import { accountApi, type AccountApiVariables } from './account-api';
import { searchAsAccount, type WebSearchEnv } from './web-search-route';
import * as v from 'valibot';

const DeviceJoinRequestSchema = v.object({ label: v.optional(v.string()), workspace: v.optional(v.string()) });

const CheckpointSchema = v.array(v.object({ key: v.string(), sealed: v.string() }));

/** Every UserDO call `/api/user/*` makes: one gate holds one stub. */
export type UserRoutesAuthority = CloudWorkspaceRegistry & Pick<
  UserDO,
  'ensureProfile' | 'getProfile' | 'setDisplayName' | 'getProfileCatalog' | 'putProfileCatalog'
  | 'fetch' | 'listWorkspaces' | 'touchWorkspace' | 'removeWorkspace' | 'requestWorkspaceRemoval' | 'hasWorkspace'
  | 'listDevices' | 'issueDeviceJoin' | 'acknowledgeUnstoppedDevice' | 'revokeDevice' | 'renameDevice' | 'listDeviceConsents'
  | 'setDeviceTier' | 'grantDeviceConsent' | 'revokeDeviceConsent'
  | 'listCredentials' | 'setCredential' | 'testModel' | 'cancelModelTest' | 'deleteCredential' | 'googleConnection' | 'checkpointCredentials' | 'restoreCredentials' | 'listActiveWorkspaces' | 'getAuthHeaders' | 'getAuth'
  | 'limits' | 'limits_ownWorkersAi' | 'limits_inviteRedeemed'
  | 'getCodexStatus' | 'disconnectCodex' | 'startClaudeSignIn' | 'finishClaudeSignIn'
  | 'chatgptPlan' | 'startChatGptSignIn' | 'cancelChatGptSignIn' | 'startChatGptPasteSignIn' | 'finishChatGptPasteSignIn' | 'signOutChatGpt'
  | 'getConfig' | 'setConfig' | 'claimConfig' | 'wornTheme'
  | 'listCloudflareAccounts' | 'selectCloudflareAccount' | 'listAIGateways' | 'selectAIGateway' | 'readGatewayCredits'
  | 'userMcp_list' | 'userMcp_presets' | 'userMcp_add' | 'userMcp_remove' | 'userMcp_connectedPresets'
  | 'userMcp_handleOAuthCallback'
  | 'userMcp_beginConnect' | 'userMcp_reconnect' | 'evalAbortActivation'
  | 'accountMemory_view' | 'accountMemory_decide' | 'accountMemory_put' | 'accountMemory_forget' | 'accountMemory_forgetNote'
  | 'accountMemory_import' | 'accountMemory_retryImport' | 'accountMemory_documentText'
  | 'slateAiSpend'
  | 'listSecrets' | 'putSecrets' | 'setSecretDestination' | 'deleteSecret' | 'grantSecret' | 'revokeSecretGrant'
>;

export interface UserRoutesEnv<Id> extends CreateWorkspaceEnv<Id>, AdminGateEnv, GoogleConnectEnv {
  /** The control plane, as the index feed and an invite link's spending reach it. */
  ControlPlaneDO?: ObjectNamespace<Id, IndexFeedSink & Pick<ControlPlaneDO, 'redeemInvite'>>;
  /** The deployment's binding, whose `websearch` Settings' Test reaches for an account with no Cloudflare login. */
  readonly AI?: CreateWorkspaceEnv<Id>['AI'] & WebSearchEnv['AI'];
  UserDO: ObjectNamespace<Id, UserRoutesAuthority>;
  SLATE_PICTURES?: PictureBucket;
  CLI_PUBLIC_ORIGIN?: string;
}

interface UserVariables extends ApiVariables, AccountApiVariables {
  stub: UserRoutesAuthority;
  key: string;
}

type UserContext = Context<FamilyEnv<UserRoutesEnv<unknown>, UserVariables>>;

const RosterBucketSchema = v.optional(v.picklist(['needs', 'working', 'idle']));

/** GET /api/user/workspaces: one roster page; a garbage cursor maps to 400. */
function listWorkspaceRoster(c: UserContext): Effect.Effect<Response, KinuError> {
  const url = new URL(c.req.url);
  const cursor = url.searchParams.get('cursor');
  const limitRaw = url.searchParams.get('limit');
  const limit = limitRaw === null || limitRaw.trim() === '' ? undefined : Number(limitRaw);
  const bucket = v.safeParse(RosterBucketSchema, url.searchParams.get('bucket') ?? undefined);
  const query = url.searchParams.get('q') ?? undefined;

  if (limit !== undefined && (!Number.isSafeInteger(limit) || limit < 1)) {
    return Effect.succeed(err(400, 'Workspace roster limit must be a positive integer.'));
  }

  if (!bucket.success) return Effect.succeed(err(400, 'Workspace roster bucket must be needs, working or idle.'));

  return Effect.catchCause(Effect.gen(function* () {
    return json({ body: yield* Effect.promise(() => c.get('stub').listWorkspaces(c.get('owner'), { cursor, limit, bucket: bucket.output, query })) });
  }), (failed) => Effect.fail(authoredRefusal({ doing: 'listing your workspaces', cause: Cause.squash(failed) })));
}

function cliOriginFor(c: UserContext): string {
  const configured = c.env.CLI_PUBLIC_ORIGIN ?? '';

  return normalizeCliOrigin(configured === '' ? new URL(c.req.url).origin : configured);
}

/** Workers preserves the visitor's scheme and host in `request.url` for proxied requests. */
function publicOrigin(c: UserContext): string {
  return new URL(c.req.url).origin;
}

/** Credential and profile writes reach live workspaces via waitUntil. */
function modelSettingsChanged(c: UserContext): void {
  notifyWorkspacesModelSettingsChanged(c.env, c.get('stub'), c.executionCtx);
}

type CatalogWrite = (
  catalog: Parameters<UserDO['putProfileCatalog']>[1], expectedVersion: number,
) => ReturnType<UserDO['putProfileCatalog']>;

/** A profile-catalog `PUT`, from the browser or the CLI; `changed` tells the owner's workspaces once it landed. */
export async function answerCatalogPut(request: Request, write: CatalogWrite, changed: () => void): Promise<Response> {
  const body = await safeJson(request, v.object({ catalog: JsonValueSchema, expectedVersion: v.number() }));

  if (!body) return err(400, 'Body must be { catalog, expectedVersion }.');
  const result = await write(body.catalog, body.expectedVersion);

  if (result.ok) {
    changed();

    return json({ body: result.envelope });
  }

  if (result.kind === 'conflict') {
    return json({
      body: {
        error: `Version conflict: the stored catalog is at version ${result.currentVersion}.`,
        currentVersion: result.currentVersion,
        currentDigest: result.currentDigest,
      },
    }, { status: 409 });
  }

  return err(400, result.reason);
}

function mcpRead<Body>(read: (stub: UserRoutesAuthority, owner: UserCaller) => Promise<Body>) {
  return async (c: UserContext): Promise<Response> => json({ body: await read(c.get('stub'), c.get('owner')) });
}

export const userRoutes = new Hono<FamilyEnv<UserRoutesEnv<unknown>, UserVariables>>();

userRoutes.use('/api/user/*', ownerGate(), async (c, next) => {
  const identity = c.get('identity');
  const stub = await accountObject(c.env.UserDO, identity, c.get('owner'));

  c.set('stub', stub);
  c.set('account', { stub, userId: identity.userId });
  await next();
});

/** The profile as every profile route answers it: the account's own, plus whether to show the control-plane link.
 *  Uses the same allowlist as `authorizeAdmin` so the nav link and gate agree. Not authorization: Access covers
 *  only `/control*` and `/api/control*`, so the gate still checks both halves. */
function accountProfile(c: UserContext, profile: Awaited<ReturnType<UserRoutesAuthority['getProfile']>>) {
  return json({ body: profile === null ? null : { ...profile, controlPlane: isControlPlaneOperator(c.env, c.get('identity')) } });
}

const ProfilePatch = v.object({ displayName: v.string() });

userRoutes.get('/api/user/profile', async (c) => accountProfile(c, await c.get('stub').getProfile(c.get('owner'))));

/** The account's class and each limit read now, for Settings → Usage and the near-limit banner (core limits/). */
userRoutes.get('/api/user/limits', async (c) => json({ body: await c.get('stub').limits(c.get('owner')) }));

/** The person says Workers AI may run on their own Cloudflare account, which releases the work that waited on it;
 *  answers their limits as they stand after. */
userRoutes.post('/api/user/limits/workers-ai', async (c) => {
  await c.get('stub').limits_ownWorkersAi(c.get('owner'));
  modelSettingsChanged(c);

  return json({ body: await c.get('stub').limits(c.get('owner')) });
});

/**
 * An invite link opened by the signed-in person: spent once, for them, at the control plane; their account is then
 * invited, with no limits. The link's maker (an operator's email) is the invitation's author.
 */
userRoutes.post('/api/user/invite/:token', async (c) => {
  if (!hasControlPlane(c.env)) return err(404, 'This deployment makes no invite links.');
  const { userId } = c.get('identity');
  const redeemed = await controlPlaneStub(c.env).redeemInvite(await internalCaller(c.env), rawParam(c, 'token'), userId);

  if (redeemed === 'unknown') return err(404, 'This invite link is not one of ours.');

  if (redeemed === 'spent') return err(409, 'This invite link was already used by another account.');

  if (redeemed === 'expired') return err(410, 'This invite link has expired; ask for a new one.');
  await c.get('stub').limits_inviteRedeemed(c.get('owner'), redeemed.createdBy);

  return json({ body: await c.get('stub').limits(c.get('owner')) });
});

userRoutes.patch('/api/user/profile', async (c) => {
  const body = await safeJson(c.req.raw, ProfilePatch);

  if (!body) return err(400, 'Body must be { displayName }');

  const problem = displayNameProblem(body.displayName);

  if (problem !== null) return err(400, problem);

  return accountProfile(c, await c.get('stub').setDisplayName(c.get('owner'), body.displayName));
});

userRoutes.get('/api/user/profile-catalog', async (c) => json({ body: await c.get('stub').getProfileCatalog(c.get('owner')) }));

userRoutes.post(USER_WEB_SEARCH_TEST_PATH, async (c) => {
  const stub = c.get('stub');
  const owner = c.get('owner');

  return json({ body: await searchAsAccount(c.env, { getAuth: (key, opts) => stub.getAuth(owner, key, opts), catalog: () => stub.getProfileCatalog(owner) }, c.req.raw) });
});

userRoutes.put('/api/user/profile-catalog', async (c) => answerCatalogPut(c.req.raw,
  (catalog, expectedVersion) => c.get('stub').putProfileCatalog(c.get('owner'), catalog, expectedVersion),
  () => { modelSettingsChanged(c); }));

userRoutes.get('/api/user/cli', async (c) => {
  const cliOrigin = cliOriginFor(c);

  return json({
    body: {
      publicOrigin: cliOrigin,
      installCommand: buildCliInstallCommand({ origin: cliOrigin }),
      setupCommand: buildCliSetupCommand(cliOrigin),
      authCommand: buildCliAuthCommand(cliOrigin),
    },
  });
});

userRoutes.get('/api/user/workspaces', (c) => settle(listWorkspaceRoster(c)));

// The owner's own pictures: admitted by the roster. Their private preview's, so never a Gallery card's.
userRoutes.get('/api/user/pictures/:workspace/:slate/:digest', async (c) => {
  const picture = v.safeParse(PictureAddressSchema, c.req.param());
  const bucket = c.env.SLATE_PICTURES;

  if (!picture.success || bucket === undefined) return err(404, 'No such picture.');

  const { workspace, slate, digest } = picture.output;

  if (!await c.get('stub').hasWorkspace(c.get('owner'), workspace)) return err(404, 'No such picture.');

  return await readPictureInMode(bucket, (version) => pictureKey(workspace, slate, version), digest, 'private') ?? err(404, 'No such picture.');
});

// A visit the roster did not take is a 404: the workspace is gone, or not visitable while it is created or torn down,
// and a client that keeps a workspace alive by its visits must hear that rather than an `ok`.
userRoutes.post('/api/user/workspaces/:name/touch', (c) => settle(Effect.tryPromise({
  try: async () => {
    const touched = await c.get('stub').touchWorkspace(c.get('owner'), decodeURIComponent(rawParam(c, 'name')));

    return touched ? json({ body: { ok: true } }) : err(404, 'No such workspace.');
  },
  catch: (cause) => authoredRefusal({ doing: 'recording this workspace visit', cause }),
})));

// The device is issued here, so the page that asked watches the one row the machine registers as. The command carries
// the ticket that registers it, so the machine needs no sign-in; asked from a workspace, the device is granted it.
userRoutes.post('/api/user/devices', (c) => settle(Effect.tryPromise({
  try: async () => {
    const body = await safeJson(c.req.raw, DeviceJoinRequestSchema);
    const cliOrigin = cliOriginFor(c);
    const { deviceId, ticket } = await c.get('stub').issueDeviceJoin(c.get('owner'), body?.workspace ?? null);

    const installCommand = buildCliInstallCommand({
      origin: cliOrigin,
      setup: false,
      connect: true,
      label: body?.label,
      device: deviceId,
      join: ticket,
    });

    return json({ body: { origin: cliOrigin, installCommand, deviceId } }, { status: 201 });
  },
  catch: (cause) => authoredRefusal({ doing: 'issuing a connect command', cause }),
})));

userRoutes.delete('/api/user/devices/:id/unstopped', (c) => settle(Effect.tryPromise({
  try: async () => {
    const result = await c.get('stub').acknowledgeUnstoppedDevice(c.get('owner'), decodeURIComponent(rawParam(c, 'id')));

    if (!result.ok) return err(404, 'No incident matched this revoked device');

    return json({ body: { ok: true } });
  },
  catch: (cause) => authoredRefusal({ doing: 'acknowledging this device', cause }),
})));

// `/devices/:id` also matches `/devices/consents`.
userRoutes.delete('/api/user/devices/:id', (c) => settle(Effect.tryPromise({
  try: async () => {
    const result = await c.get('stub').revokeDevice(c.get('owner'), decodeURIComponent(rawParam(c, 'id')));

    return json({ body: result });
  },
  catch: (cause) => authoredRefusal({ doing: 'revoking this device', cause }),
})));

userRoutes.patch('/api/user/devices/:id', async (c) => {
  const body = await safeJson(c.req.raw, v.object({ name: v.optional(v.string()) }));
  const name = body?.name?.trim();

  if (!name) return err(400, 'Body must be { name }');
  const result = await c.get('stub').renameDevice(c.get('owner'), decodeURIComponent(rawParam(c, 'id')), name);

  if (!result.ok) return err(404, 'device not found');

  return json({ body: { ok: true } });
});

userRoutes.get('/api/user/devices/consents', async (c) => json({ body: await c.get('stub').listDeviceConsents(c.get('owner')) }));

// Owner session only: the UserDO refuses a workspace caller, which could otherwise disable its own sandbox.
userRoutes.put('/api/user/devices/:id/sandbox', async (c) => {
  const body = await safeJson(c.req.raw, v.object({ tier: v.optional(v.picklist(DEVICE_TIERS)) }));
  const tier = body?.tier;

  if (!tier) return err(400, `Body must be { tier: ${DEVICE_TIERS.map((t) => `'${t}'`).join(' | ')} }`);
  const result = await c.get('stub').setDeviceTier(c.get('owner'), decodeURIComponent(rawParam(c, 'id')), tier);

  if (!result.ok) return err(404, 'device not found');

  return json({ body: { ok: true } });
});

/** One workspace's binding to one machine, named by the path's device and the query's `agentName`. */
function bindingAsked(c: UserContext): { readonly agentName: string; readonly deviceId: string } | null {
  const agentName = new URL(c.req.url).searchParams.get('agentName')?.trim();

  return agentName ? { agentName, deviceId: decodeURIComponent(rawParam(c, 'id')) } : null;
}

// The owner gives this workspace this machine from the workspace's Env tab; the answer is the binding recorded.
userRoutes.post('/api/user/devices/:id/consent', (c) => settle(Effect.tryPromise({
  try: async () => {
    const asked = bindingAsked(c);

    return asked === null
      ? err(400, 'Query must carry ?agentName=')
      : json({ body: await c.get('stub').grantDeviceConsent(c.get('owner'), asked.agentName, asked.deviceId) });
  },
  catch: (cause) => authoredRefusal({ doing: 'giving this workspace the machine', cause }),
})));

userRoutes.delete('/api/user/devices/:id/consent', async (c) => {
  const asked = bindingAsked(c);

  if (asked === null) return err(400, 'Query must carry ?agentName=');

  const result = await c.get('stub').revokeDeviceConsent(c.get('owner'), asked.agentName, asked.deviceId);

  if (!result.ok) return err(400, 'grant not revoked');

  return json({ body: { ok: true } });
});

/** The eval identity's own credentials, carried across a reset by scripts/credential-checkpoint.ts; no other identity's. */
userRoutes.on(['GET', 'POST'], '/api/user/credential-checkpoint', async (c) => {
  const { provider, userId } = c.get('identity');

  if (provider !== 'dev') return err(404, 'No such user route');

  if (c.req.method === 'GET') return json({ body: await c.get('stub').checkpointCredentials(c.get('owner'), userId) });
  const checkpoint = await safeJson(c.req.raw, CheckpointSchema);

  if (checkpoint === null) return err(400, 'Body must be a credential checkpoint');

  return json({ body: { restored: await c.get('stub').restoreCredentials(c.get('owner'), userId, checkpoint) } });
});

userRoutes.get('/api/user/codex', async (c) => json({ body: await c.get('stub').getCodexStatus(c.get('owner')) }));

userRoutes.delete('/api/user/codex', async (c) => {
  const outcome = await c.get('stub').disconnectCodex(c.get('owner'), c.req.query('revoke') === '1');
  modelSettingsChanged(c);

  return json({ body: { ok: true, ...outcome } });
});

async function answerSettingsRead<T>(c: UserContext, read: Promise<T>, moved: (value: T) => boolean): Promise<Response> {
  const value = await read;

  if (moved(value)) modelSettingsChanged(c);

  return json({ body: value });
}

userRoutes.get('/api/user/chatgpt', async (c) => answerSettingsRead(c, c.get('stub').chatgptPlan(c.get('owner')), (plan) => plan.changed));

userRoutes.post('/api/user/chatgpt/sign-in', async (c) => json({ body: await c.get('stub').startChatGptSignIn(c.get('owner')) }));

userRoutes.delete('/api/user/chatgpt/sign-in', async (c) => {
  await c.get('stub').cancelChatGptSignIn(c.get('owner'));

  return json({ body: { cancelled: true } });
});

/**
 * A subscription sign-in's start: the account its body names (empty, or `{ account }`; the main one when none), handed
 * to `start`. A refusal from the account across RPC keeps its own words, as a bad name's.
 */
function signInStarted<Body>(
  c: UserContext, doing: string, start: (stub: UserRoutesAuthority, owner: UserCaller, account: string | undefined) => Promise<Body>,
): Effect.Effect<Response, KinuError> {
  return Effect.tryPromise({
    try: async () => {
      const body = await c.req.text();
      const named = v.safeParse(v.object({ account: v.optional(v.string()) }), body === '' ? {} : safeJsonParse(body));

      return named.success ? json({ body: await start(c.get('stub'), c.get('owner'), named.output.account) }) : err(400, 'Body must be empty or { account }');
    },
    catch: (cause) => authoredRefusal({ doing, cause }),
  });
}

userRoutes.post('/api/user/chatgpt/paste/start', (c) => settle(signInStarted(c, 'starting the ChatGPT sign-in', (stub, owner, account) => stub.startChatGptPasteSignIn(owner, account))));

// A paste the account refuses says why in its own words: across RPC its refusal is no KinuError, so `routeError`
// would answer only its class's ("The request is not valid.", production 2026-10-23).
userRoutes.post('/api/user/chatgpt/paste/finish', (c) => settle(Effect.tryPromise({
  try: async () => {
    const body = await safeJson(c.req.raw, v.object({ url: v.string() }));

    if (body === null) return err(400, 'Body must be { url }');
    const finished = await c.get('stub').finishChatGptPasteSignIn(c.get('owner'), body.url);

    if (finished.outcome === 'signed_in') modelSettingsChanged(c);

    return json({ body: finished });
  },
  catch: (cause) => authoredRefusal({ doing: 'finishing the ChatGPT sign-in', cause }),
})));

userRoutes.delete('/api/user/chatgpt', async (c) => {
  const signedOut = await c.get('stub').signOutChatGpt(c.get('owner'), c.req.query('revoke') === '1');
  modelSettingsChanged(c);

  return json({ body: signedOut });
});

userRoutes.post('/api/user/claude/start', (c) => settle(signInStarted(c, 'starting the Claude sign-in', (stub, owner, account) => stub.startClaudeSignIn(owner, account))));

userRoutes.post('/api/user/claude/finish', (c) => settle(Effect.tryPromise({
  try: async () => {
    const body = await safeJson(c.req.raw, v.object({ code: v.string() }));

    if (body === null) return err(400, 'Body must be { code }');
    const status = await c.get('stub').finishClaudeSignIn(c.get('owner'), body.code);

    if (status.connected) modelSettingsChanged(c);

    return json({ body: status });
  },
  catch: (cause) => authoredRefusal({ doing: 'finishing the Claude sign-in', cause }),
})));

// Refused whatever the method.
userRoutes.all('/api/user/config/:key', async (c, next) => {
  const key = decodeURIComponent(rawParam(c, 'key'));

  if (key === PROFILE_CATALOG_CONFIG_KEY) return err(400, 'Profile catalogs use /api/user/profile-catalog.');
  c.set('key', key);
  await next();
});

userRoutes.get('/api/user/config/:key', async (c) => {
  const key = c.get('key');

  return json({ body: { key, value: await c.get('stub').getConfig(c.get('owner'), key) } });
});

userRoutes.put('/api/user/config/:key', async (c) => {
  const body = await safeJson(c.req.raw, v.object({ value: v.string() }));

  if (!body) return err(400, 'value (string) required');

  if (c.get('key') === COMPUTER_SIZE_CONFIG_KEY && accountComputerSize(body.value) === null) {
    return err(400, `${COMPUTER_SIZE_CONFIG_KEY} must be one of ${BOX_SIZE_ORDER.join(', ')}.`);
  }

  if (c.get('key') === THEME_CONFIG_KEY && themeNamed(body.value) === null) return err(400, `${THEME_CONFIG_KEY} must be one of ${THEME_NAMES.join(', ')}.`);

  if (c.get('key') === FILES_VIEW_CONFIG_KEY && filesViewNamed(body.value) === null) {
    return err(400, `${FILES_VIEW_CONFIG_KEY} must be JSON: { layout: "list" | "tiles", hidden: boolean }.`);
  }

  await c.get('stub').setConfig(c.get('owner'), c.get('key'), body.value);

  return json({ body: { ok: true } });
});

userRoutes.get('/api/user/providers/catalog', async (c) => json({
  body: await listProviderCatalog(c.env, c.get('identity').userId, c.get('owner')),
}));

userRoutes.get('/api/user/cloudflare/accounts', async (c) => json({ body: await c.get('stub').listCloudflareAccounts(c.get('owner')) }));

// What searches through Cloudflare are paid from: the deployment's own credits are its operators' to see.
userRoutes.get('/api/user/cloudflare/credits', async (c) => json({
  body: await c.get('stub').readGatewayCredits(c.get('owner'), isListedOperator(c.env, c.get('identity').email)),
}));

userRoutes.put('/api/user/cloudflare/account', (c) => {
  return settle(Effect.gen(function* () {
    const body = yield* Effect.promise(async () => safeJson(c.req.raw, v.object({ id: v.string() })));

    if (!body) return err(400, 'id (string) required');

    yield* Effect.tryPromise({
      try: async () => {
        await c.get('stub').selectCloudflareAccount(c.get('owner'), body.id);
      },
      catch: (cause) => authoredRefusal({ doing: 'selecting this Cloudflare account', cause }),
    });

    modelSettingsChanged(c);

    return json({ body: { ok: true } });
  }));
});

userRoutes.get('/api/user/cloudflare/gateways', async (c) => json({ body: await c.get('stub').listAIGateways(c.get('owner')) }));

userRoutes.put('/api/user/cloudflare/gateway', (c) => {
  return settle(Effect.gen(function* () {
    const body = yield* Effect.promise(async () => safeJson(c.req.raw, v.object({ id: v.nullable(v.string()) })));

    if (!body) {
      return err(400, 'id (string | null) required');
    }

    yield* Effect.tryPromise({
      try: async () => {
        await c.get('stub').selectAIGateway(c.get('owner'), body.id);
      },
      catch: (cause) => authoredRefusal({ doing: 'selecting this AI Gateway', cause }),
    });

    modelSettingsChanged(c);

    return json({ body: { ok: true } });
  }));
});

userRoutes.get('/api/user/mcp/servers', mcpRead((stub, owner) => stub.userMcp_list(owner)));

userRoutes.get('/api/user/mcp/presets', mcpRead((stub, owner) => stub.userMcp_presets(owner)));

userRoutes.post('/api/user/mcp/servers', (c) => {
  return settle(Effect.gen(function* () {
    const body = yield* Effect.promise(async () => safeJson(c.req.raw, JsonValueSchema));

    if (body === null) return err(400, 'Body must be JSON');

    return yield* Effect.tryPromise({
      try: async () => {
        return json({ body: await c.get('stub').userMcp_add(c.get('owner'), body, publicOrigin(c)) }, { status: 201 });
      },
      catch: (cause) => authoredRefusal({ doing: 'adding this MCP server', cause }),
    });
  }));
});

userRoutes.all('/api/user/mcp/servers/:id', async (c, next) => {
  c.set('key', decodeURIComponent(rawParam(c, 'id')));
  await next();
});

// A sign-in begun from a page, for its run: the server's sign-in address, which its callback ends with that run.
userRoutes.post('/api/user/mcp/servers/:id/connect', (c) => settle(Effect.gen(function* () {
  const body = v.safeParse(v.object({ run: v.string() }), yield* Effect.promise(async () => safeJson(c.req.raw, JsonValueSchema)));

  if (!body.success) return err(400, 'Body must be { run }');

  return yield* Effect.tryPromise({
    // Its own id: the `:id` middleware above matches the server's path alone, not this one under it.
    try: async () => json({ body: await c.get('stub').userMcp_beginConnect(c.get('owner'), decodeURIComponent(rawParam(c, 'id')), body.output.run) }),
    catch: (cause) => authoredRefusal({ doing: 'beginning this MCP server\'s sign-in', cause }),
  });
})));

// Eval-only: ends the account object's activation, so the next request is a fresh wake that dials every MCP server again
// (the mcp-wake first-run row). `ctx.abort` rejects the call that asked for it: that rejection is the abort's receipt.
userRoutes.post('/api/user/eval/abort', (c) => {
  if (!isEvalServiceIdentity(c.get('identity'))) return Response.json({ error: 'Not found' }, { status: 404 });
  const aborted = Response.json({ aborted: true }, { status: 202 });

  return settle(Effect.tryPromise({ try: () => c.get('stub').evalAbortActivation(), catch: (cause) => renderThrownChain({ cause }) }).pipe(Effect.match({
    onFailure: (receipt) => {
      diagnostics.event('eval.account_activation_aborted', { receipt });

      return aborted;
    },
    onSuccess: () => {
      diagnostics.event('eval.account_activation_abort_returned', {});

      return aborted;
    },
  })));
});

// A failed or closed server dialled again at the person's ask (the row's Reconnect).
userRoutes.post('/api/user/mcp/servers/:id/reconnect', (c) => settle(Effect.tryPromise({
  try: async () => json({ body: await c.get('stub').userMcp_reconnect(c.get('owner'), decodeURIComponent(rawParam(c, 'id'))) }),
  catch: (cause) => authoredRefusal({ doing: 'reconnecting this MCP server', cause }),
})));

userRoutes.delete('/api/user/mcp/servers/:id', (c) => settle(Effect.tryPromise({
  try: async () => {
    await c.get('stub').userMcp_remove(c.get('owner'), c.get('key'));

    return json({ body: { ok: true } });
  },
  catch: (cause) => authoredRefusal({ doing: 'removing this MCP server', cause }),
})));

// The account's memory, owner only (`memory.account.manage`): every fact with its history, every note, what waits.
userRoutes.get('/api/user/memory', mcpRead((stub, owner) => stub.accountMemory_view(owner)));

// `facts`: an import's facts as the owner kept and edited them.
const MemoryDecisionSchema = v.object({ decision: v.picklist(['accept', 'decline']), facts: v.optional(ImportedFactsSchema) });

const MemoryFactSchema = v.object({ value: JsonValueSchema, workspace: v.optional(v.pipe(v.string(), v.nonEmpty())) });

userRoutes.post('/api/user/memory/proposals/:id', (c) => settle(Effect.gen(function* () {
  const body = yield* Effect.promise(async () => safeJson(c.req.raw, MemoryDecisionSchema));

  if (body === null) return err(400, 'Body must be JSON: { "decision": "accept" | "decline", "facts"?: [...] }');

  const decided = yield* Effect.tryPromise({
    try: async () => await c.get('stub').accountMemory_decide(c.get('owner'), decodeURIComponent(rawParam(c, 'id')), body.decision, body.facts),
    catch: (cause) => authoredRefusal({ doing: 'deciding this account memory proposal', cause }),
  });

  return decided ? json({ body: { ok: true } }) : err(404, 'No pending proposal has that id');
})));

// The owner's import: a document, or facts the account holds, read into one batch of short facts (`account-imports.ts`).
userRoutes.post('/api/user/memory/import', (c) => settle(Effect.gen(function* () {
  const body = yield* Effect.promise(async () => safeJson(c.req.raw, AccountImportSourceSchema));

  if (body === null) return err(400, 'Body must be JSON: { "document": string } or { "facts": [key, ...] }');

  return yield* Effect.tryPromise({
    try: async () => json({ body: { id: await c.get('stub').accountMemory_import(c.get('owner'), body) } }),
    catch: (cause) => authoredRefusal({ doing: 'importing into your account memory', cause }),
  });
})));

/** A file the account reads to text: one call's argument (`rpc.arg_bytes`), less a mebibyte for its name, type and caller. */
const DOCUMENT_TEXT_BYTES = PLATFORM_LIMITS['rpc.arg_bytes'].value - 1024 * 1024;

// A file to import that the browser cannot read (a PDF): its text, for the owner to see and import as a document.
userRoutes.post('/api/user/memory/import/text', (c) => settle(Effect.gen(function* () {
  const name = c.req.query('name') ?? 'document';
  const type = c.req.header('content-type') ?? 'application/octet-stream';
  const bytes = yield* Effect.promise(() => readBounded(c.req.raw, DOCUMENT_TEXT_BYTES));

  if (bytes === 'too_large') return err(413, `This file is over ${String(DOCUMENT_TEXT_BYTES / 1024 / 1024)} MiB, the most one call to the account carries (rpc.arg_bytes). Copy its text and paste it instead.`);

  if (bytes instanceof KinuError) return yield* bytes;

  if (bytes.byteLength === 0) return err(400, 'The file is empty.');

  return yield* Effect.tryPromise({
    try: async () => {
      const text = await c.get('stub').accountMemory_documentText(c.get('owner'), { name, type, bytes });

      return text === null || text.trim() === ''
        ? err(422, 'Kinu could not read text from this file. Copy its text and paste it instead.')
        : json({ body: { text } });
    },
    catch: (cause) => authoredRefusal({ doing: 'reading this file', cause }),
  });
})));

userRoutes.post('/api/user/memory/imports/:id/retry', (c) => settle(Effect.tryPromise({
  try: async () => json({ body: { retried: await c.get('stub').accountMemory_retryImport(c.get('owner'), decodeURIComponent(rawParam(c, 'id'))) } }),
  catch: (cause) => authoredRefusal({ doing: 'retrying this import', cause }),
})));

// An edit, or the owner promoting a workspace fact: `workspace` names where it came from.
userRoutes.put('/api/user/memory/facts/:key', (c) => settle(Effect.gen(function* () {
  const body = yield* Effect.promise(async () => safeJson(c.req.raw, MemoryFactSchema));

  if (body === null) return err(400, 'Body must be JSON: { "value": ..., "workspace"?: string }');

  return yield* Effect.tryPromise({
    try: async () => json({ body: { key: await c.get('stub').accountMemory_put(c.get('owner'), decodeURIComponent(rawParam(c, 'key')), body.value, body.workspace) } }),
    catch: (cause) => authoredRefusal({ doing: 'saving this account fact', cause }),
  });
})));

userRoutes.delete('/api/user/memory/facts/:key', (c) => settle(Effect.tryPromise({
  try: async () => json({ body: { existed: await c.get('stub').accountMemory_forget(c.get('owner'), decodeURIComponent(rawParam(c, 'key'))) } }),
  catch: (cause) => authoredRefusal({ doing: 'forgetting this account fact', cause }),
})));

userRoutes.delete('/api/user/memory/notes/:id', (c) => settle(Effect.tryPromise({
  try: async () => json({ body: { existed: await c.get('stub').accountMemory_forgetNote(c.get('owner'), decodeURIComponent(rawParam(c, 'id'))) } }),
  catch: (cause) => authoredRefusal({ doing: 'forgetting this account note', cause }),
})));

// The Google connection: whether this account may connect it here, and the one it holds.
userRoutes.get('/api/user/google', async (c) => json({ body: {
  available: googleConnectable(c.env, c.get('identity').email),
  connection: await c.get('stub').googleConnection(c.get('owner')),
} }));

userRoutes.get('/api/user/google/connect', async (c) => startGoogleConnect(c.req.raw, c.env, { account: c.get('identity').userId, email: c.get('identity').email }));

userRoutes.get(MCP_OAUTH_CALLBACK_PATH, async (c) => {
  // The Google connection's sign-in returns here too, its client's registered address; its state says so.
  if ((new URL(c.req.url).searchParams.get('state') ?? '').startsWith(GOOGLE_CONNECT_STATE_PREFIX)) {
    return completeGoogleConnect({
      request: c.req.raw, env: c.env, account: c.get('identity').userId,
      keep: async (credential) => { await c.get('stub').setCredential(c.get('owner'), GOOGLE_OAUTH_CRED_KEY, credential); },
    });
  }

  // `userMcp_handleOAuthCallback` validates the `<nonce>.<serverId>` state inside UserDO.
  const ended = await c.get('stub').userMcp_handleOAuthCallback(c.get('owner'), c.req.url);

  // The finish page every connect ends on: it tells the page that started it, never routing into the app.
  return new Response(null, { status: 302, headers: { Location: new URL(connectedPath(ended), publicOrigin(c)).toString() } });
});

// The account's routes the CLI's bearer reaches too, under `/api/cli`.
userRoutes.route('/api/user', accountApi);

userRoutes.all('/api/user/*', async (c) =>
  err(404, `No such user route: ${c.req.method} ${c.req.path.slice('/api/user'.length)}`));
