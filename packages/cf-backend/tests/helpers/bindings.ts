/**
 * Platform bindings a route's env declares but the path under test never reaches, as refusals:
 * the first reach names the binding and fails, so "this path reads no binding" stays checked.
 */
import { type UserProfile } from '@kinu.run/core';
import type { KvStore } from '@kinu.run/agent-utils';
import type { Connection } from 'agents';
import type { CliAgentTarget, CliRoutesAuthority, CliRoutesEnv } from '../../src/cli/routes';
import type { UserRoutesAuthority } from '../../src/user/routes';
import type { McpAuthority } from '../../src/mcp-server';
import type { AssetFetcher } from '@kinu.run/core';
import type { ObjectNamespace } from '@kinu.run/core';

export function unreachableNamespace<Stub>(binding: string): ObjectNamespace<string, Stub> {
  return {
    idFromName: (name) => { throw new Error(`${binding}.idFromName(${name}): not reachable in this test`); },
    get: (id) => { throw new Error(`${binding}.get(${id}): not reachable in this test`); },
  };
}

export function unreachableKv(binding: string): KvStore {
  const refuse = (verb: string) => (key: string): never => {
    throw new Error(`${binding}.${verb}(${key}): not reachable in this test`);
  };

  return { get: refuse('get'), put: refuse('put'), delete: refuse('delete') };
}

/** `ctx.exports` of a script exporting no entrypoint; a case binds the ones it reaches. */
export function noEntrypoints(): Cloudflare.Exports {
  // `Object.create(null)` has no members, as such a script's exports have none.
  const entrypoints: Cloudflare.Exports = Object.create(null);

  return entrypoints;
}

/** Browser Run, every member of which refuses by name. */
export function unreachableBrowser(): BrowserRun {
  // `Object.create(null)` has no members to type; the proxy answers every read.
  const members: BrowserRun = Object.create(null);

  return new Proxy(members, {
    get: (_target, member) => () => { throw new Error(`BROWSER.${String(member)}: not reachable in this test`); },
  });
}

export function unreachableAssets(): AssetFetcher {
  return {
    fetch: (input) => { throw new Error(`ASSETS.fetch(${input.url}): not reachable in this test`); },
  };
}

/**
 * A fake account object's `fetch`, answering a page open's requests as the real one does (user/account-pages.ts): the
 * account's pages over `env`, whose `UserDO` hands back this same fake for the account. Imported at the first request,
 * after a suite's module mocks.
 */
export function accountPagesFetch(env: () => Env, ctx: ExecutionContext): (request: Request) => Promise<Response> {
  return async (request) => {
    const { accountPages } = await import('../../src/user/account-pages');

    return await accountPages().fetch(request, env(), ctx);
  };
}

/** The whole deployment `Env` the Worker entry takes; bindings not in `reached` refuse on first touch. */
export function workerEnv(reached: Partial<Env> = {}): Env {
  return {
    LOADER: {
      get: (name) => { throw new Error(`LOADER.get(${String(name)}): not reachable in this test`); },
      load: () => { throw new Error('LOADER.load: not reachable in this test'); },
    },
    OrchestratorAgent: unreachableObjects('OrchestratorAgent'),
    UserDO: unreachableObjects('UserDO'),
    APP_AGENT: unreachableObjects('APP_AGENT'),
    MonitorDO: unreachableObjects('MonitorDO'),
    ControlPlaneDO: unreachableObjects('ControlPlaneDO'),
    KinuDevbox: unreachableObjects('KinuDevbox'),
    DeployRunDO: unreachableObjects('DeployRunDO'),
    MAILNAME: unreachableObjects('MAILNAME'),
    MAILBOX: unreachableObjects('MAILBOX'),
    CliAuthDO: unreachableObjects('CliAuthDO'),
    AUTH_KV: unreachableKvNamespace('AUTH_KV'),
    BROWSER: unreachableBrowser(),
    ASSETS: unreachableFetcher('ASSETS'),
    AI_GATEWAY_URL: 'https://gateway.invalid/unreachable',
    PREVIEW_HOST_SUFFIX: '',
    SIGN_IN_PROVIDERS: '',
    ...reached,
  };
}

/** A Durable Object namespace whose every entry point refuses, naming the binding. */
export function unreachableObjects<T extends Rpc.DurableObjectBranded>(binding: string): DurableObjectNamespace<T> {
  const refuse = (verb: string, arg: string): never => {
    throw new Error(`${binding}.${verb}(${arg}): not reachable in this test`);
  };

  return {
    idFromName: (name) => refuse('idFromName', name),
    idFromString: (id) => refuse('idFromString', id),
    newUniqueId: () => refuse('newUniqueId', ''),
    jurisdiction: (where) => refuse('jurisdiction', where),
    get: (id) => refuse('get', id.toString()),
    getByName: (name) => refuse('getByName', name),
  };
}

/** The platform KV namespace, refusing (`unreachableKv` is the narrow `KvStore` port). */
function unreachableKvNamespace(binding: string): KVNamespace {
  const refuse = (verb: string, key: string): never => {
    throw new Error(`${binding}.${verb}(${key}): not reachable in this test`);
  };

  return {
    get: (key: string | string[]) => refuse('get', String(key)),
    getWithMetadata: (key: string | string[]) => refuse('getWithMetadata', String(key)),
    put: (key: string) => refuse('put', key),
    delete: (key: string) => refuse('delete', key),
    list: () => refuse('list', ''),
  };
}

function unreachableFetcher(binding: string): Fetcher {
  return {
    fetch: () => { throw new Error(`${binding}.fetch: not reachable in this test`); },
    connect: () => { throw new Error(`${binding}.connect: not reachable in this test`); },
  };
}

/** `ExecutionContext` whose `waitUntil` promises are collected in `retained`. */
export function workerContext(): ExecutionContext & { readonly retained: Promise<unknown>[] } {
  const retained: Promise<unknown>[] = [];

  return {
    retained,
    waitUntil(promise: Promise<unknown>) { retained.push(promise); },
    passThroughOnException() {},
    props: {},
    exports: noEntrypoints(),
    abort: () => { throw new Error('ctx.abort: not reachable in this test'); },
    tracing: {
      enterSpan: (_name, callback, ...args) => callback(new UntracedSpan(), ...args),
      startActiveSpan: (_name, callback, ...args) => callback(new UntracedSpan(), ...args),
      startSpan: () => new UntracedSpan(),
      getActiveSpan: () => undefined,
      Span: UntracedSpan,
    },
  };
}

class UntracedSpan {
  get isTraced(): boolean { return false; }
  setAttribute(): this { return this; }
  setAttributes(): this { return this; }
  recordException(): void {}
  updateName(): this { return this; }
  setStatus(): this { return this; }
  end(): void {}
}

/** A `Connection` whose unbuilt members refuse by name; `readyState` is OPEN unless a case asks otherwise. */
export function socketConnection(built: Partial<Connection> = {}): Connection {
  const refuse = (member: string) => unreached('Connection', member);

  return {
    id: 'test-connection',
    uri: 'wss://test.invalid/',
    state: null,
    tags: [],
    setState: refuse('setState'),
    accept: refuse('accept'),
    send: refuse('send'),
    close: refuse('close'),
    serializeAttachment: refuse('serializeAttachment'),
    deserializeAttachment: refuse('deserializeAttachment'),
    addEventListener: refuse('addEventListener'),
    removeEventListener: refuse('removeEventListener'),
    dispatchEvent: refuse('dispatchEvent'),
    readyState: WebSocket.OPEN,
    url: 'wss://test.invalid/',
    protocol: '',
    extensions: '',
    binaryType: 'arraybuffer',
    bufferedAmount: 0,
    onclose: null,
    onerror: null,
    onmessage: null,
    onopen: null,
    CONNECTING: 0,
    OPEN: 1,
    CLOSING: 2,
    CLOSED: 3,
    ...built,
  };
}

/** `ensureProfile`'s answer from a bootstrap that stores nothing: no onboarding stamp, no workspaces. */
export function bootstrappedProfile(email: string, displayName: string | null = null): UserProfile {
  return { email, displayName, createdAt: 1, lastSeenAt: 1, onboardedAt: null, workspaceCount: 0 };
}

/** An all-refusing CLI env for public static routes, which return before reading a binding. */
export function staticRouteCliEnv(): CliRoutesEnv<string> {
  return {
    AUTH_KV: unreachableKv('AUTH_KV'),
    CliAuthDO: unreachableNamespace('CliAuthDO'),
    ASSETS: unreachableAssets(),
    UserDO: unreachableNamespace('UserDO'),
    OrchestratorAgent: unreachableNamespace('OrchestratorAgent'),
  };
}

function unreached(object: string, member: string) {
  return (): never => { throw new Error(`${object}.${member}: not reachable in this test`); };
}

/** The CLI plane's account object, with unbuilt calls refusing. */
export function cliAccount<Built extends Partial<CliRoutesAuthority>>(built: Built): CliRoutesAuthority & Built {
  const refuse = (member: string) => unreached('UserDO', member);

  return {
    signIn: refuse('signIn'),
    getProfile: refuse('getProfile'),
    getConfig: refuse('getConfig'),
    setConfig: refuse('setConfig'),
    claimConfig: refuse('claimConfig'),
    wornTheme: refuse('wornTheme'),
    userMcp_connectedPresets: refuse('userMcp_connectedPresets'),
    mintCliToken: refuse('mintCliToken'),
    verifyCliToken: refuse('verifyCliToken'),
    verifyAccessToken: refuse('verifyAccessToken'),
    registerBrowserSession: refuse('registerBrowserSession'),
    verifyBrowserSession: refuse('verifyBrowserSession'),
    revokeBrowserSession: refuse('revokeBrowserSession'),
    getAuth: refuse('getAuth'),
    getAuthHeaders: refuse('getAuthHeaders'),
    getCredentialEndpoint: refuse('getCredentialEndpoint'),
    // An account's own AI in other people's slates: none in these tests.
    slateAiSpend: async () => [],
    // The owner's limits as a deployment with no free tier answers them: every call admitted, nothing to count.
    limits_admitTurn: async () => undefined,
    relayDevice: refuse('relayDevice'),
    relayModelCall: refuse('relayModelCall'),
    cancelModelRelay: refuse('cancelModelRelay'),
    listSecrets: refuse('listSecrets'),
    putSecrets: refuse('putSecrets'),
    setSecretDestination: refuse('setSecretDestination'),
    deleteSecret: refuse('deleteSecret'),
    grantSecret: refuse('grantSecret'),
    revokeSecretGrant: refuse('revokeSecretGrant'),
    listCredentials: refuse('listCredentials'),
    setCredential: refuse('setCredential'),
    testModel: refuse('testModel'),
    cancelModelTest: refuse('cancelModelTest'),
    deleteCredential: refuse('deleteCredential'),
    getProfileCatalog: refuse('getProfileCatalog'),
    getWorkspaceProfileCatalog: refuse('getWorkspaceProfileCatalog'),
    putProfileCatalog: refuse('putProfileCatalog'),
    registerWorkspace: refuse('registerWorkspace'),
    removeWorkspace: refuse('removeWorkspace'),
    requestWorkspaceRemoval: refuse('requestWorkspaceRemoval'),
    releaseWorkspaceReservation: refuse('releaseWorkspaceReservation'),
    ensureWorkspaceCapability: refuse('ensureWorkspaceCapability'),
    hasWorkspace: refuse('hasWorkspace'),
    workspaceAdmission: refuse('workspaceAdmission'),
    listActiveWorkspaces: refuse('listActiveWorkspaces'),
    revokeCliTokenHash: refuse('revokeCliTokenHash'),
    listCliTokens: refuse('listCliTokens'),
    revokeAllCliTokens: refuse('revokeAllCliTokens'),
    listAccessTokens: refuse('listAccessTokens'),
    mintAccessToken: refuse('mintAccessToken'),
    revokeAccessToken: refuse('revokeAccessToken'),
    issueCliAgentConnectTicket: refuse('issueCliAgentConnectTicket'),
    registerDevice: refuse('registerDevice'),
    listDevices: refuse('listDevices'),
    ...built,
  };
}

/** The MCP account object; bearer and cookie auth share it because one server serves CLI and browser. */
export function mcpAccount<Built extends Partial<McpAuthority>>(built: Built): McpAuthority & Built {
  const refuse = (member: string) => unreached('UserDO', member);

  return {
    signIn: refuse('signIn'),
    mintCliToken: refuse('mintCliToken'),
    verifyCliToken: refuse('verifyCliToken'),
    verifyAccessToken: refuse('verifyAccessToken'),
    registerBrowserSession: refuse('registerBrowserSession'),
    verifyBrowserSession: refuse('verifyBrowserSession'),
    revokeBrowserSession: refuse('revokeBrowserSession'),
    hasWorkspace: refuse('hasWorkspace'),
    workspaceAdmission: refuse('workspaceAdmission'),
    ensureWorkspaceCapability: refuse('ensureWorkspaceCapability'),
    ...built,
  };
}

/** The workspace object a Worker route addresses, typed at the CLI plane's (widest) reach; unbuilt calls refuse. */
export function workspaceObject<Built extends Partial<CliAgentTarget>>(built: Built): CliAgentTarget & Built {
  const refuse = (member: string) => unreached('OrchestratorAgent', member);

  return {
    claimOwner: refuse('claimOwner'),
    setInitialDisplayName: refuse('setInitialDisplayName'),
    setSoul: refuse('setSoul'),
    seedBlueprint: refuse('seedBlueprint'),
    resetWorkspaceBaseline: refuse('resetWorkspaceBaseline'),
    setModel: refuse('setModel'),
    setReasoningEffort: refuse('setReasoningEffort'),
    setRole: refuse('setRole'),
    beginGenesisTurn: refuse('beginGenesisTurn'),
    readOwnerMail: refuse('readOwnerMail'),
    onModelSettingsChanged: refuse('onModelSettingsChanged'),
    accountSpend: refuse('accountSpend'),
    createDurableWebhook: refuse('createDurableWebhook'),
    requestOverviewPush: refuse('requestOverviewPush'),
    previewAccess: refuse('previewAccess'),
    // A create reaches every new workspace first with this read, to place it: none is stored yet.
    storedWorkspace: async () => 0,
    ...built,
  };
}

/** The `/api/user/*` account object: one stub serves every route family, so unbuilt calls refuse. */
export function userAccount<Built extends Partial<UserRoutesAuthority>>(
  built: Built,
): UserRoutesAuthority & Built {
  const refuse = (member: string) => unreached('UserDO', member);

  return {
    fetch: refuse('fetch'),
    hasWorkspace: refuse('hasWorkspace'),
    ensureProfile: refuse('ensureProfile'),
    getProfile: refuse('getProfile'),
    limits: refuse('limits'),
    limits_inviteRedeemed: refuse('limits_inviteRedeemed'),
    limits_ownWorkersAi: refuse('limits_ownWorkersAi'),
    setDisplayName: refuse('setDisplayName'),
    getProfileCatalog: refuse('getProfileCatalog'),
    getWorkspaceProfileCatalog: refuse('getWorkspaceProfileCatalog'),
    putProfileCatalog: refuse('putProfileCatalog'),
    accountMemory_view: refuse('accountMemory_view'),
    accountMemory_decide: refuse('accountMemory_decide'),
    accountMemory_documentText: refuse('accountMemory_documentText'),
    accountMemory_put: refuse('accountMemory_put'),
    accountMemory_forget: refuse('accountMemory_forget'),
    accountMemory_forgetNote: refuse('accountMemory_forgetNote'),
    accountMemory_import: refuse('accountMemory_import'),
    accountMemory_retryImport: refuse('accountMemory_retryImport'),
    // An account's own AI in other people's slates: none in these tests.
    slateAiSpend: async () => [],
    userMcp_list: refuse('userMcp_list'),
    userMcp_presets: refuse('userMcp_presets'),
    userMcp_add: refuse('userMcp_add'),
    userMcp_remove: refuse('userMcp_remove'),
    userMcp_handleOAuthCallback: refuse('userMcp_handleOAuthCallback'),
    userMcp_beginConnect: refuse('userMcp_beginConnect'),
    userMcp_reconnect: refuse('userMcp_reconnect'),
    evalAbortActivation: refuse('evalAbortActivation'),
    listWorkspaces: refuse('listWorkspaces'),
    listActiveWorkspaces: refuse('listActiveWorkspaces'),
    touchWorkspace: refuse('touchWorkspace'),
    registerWorkspace: refuse('registerWorkspace'),
    removeWorkspace: refuse('removeWorkspace'),
    requestWorkspaceRemoval: refuse('requestWorkspaceRemoval'),
    releaseWorkspaceReservation: refuse('releaseWorkspaceReservation'),
    ensureWorkspaceCapability: refuse('ensureWorkspaceCapability'),
    listDevices: refuse('listDevices'),
    issueDeviceJoin: refuse('issueDeviceJoin'),
    acknowledgeUnstoppedDevice: refuse('acknowledgeUnstoppedDevice'),
    revokeDevice: refuse('revokeDevice'),
    renameDevice: refuse('renameDevice'),
    listDeviceConsents: refuse('listDeviceConsents'),
    setDeviceTier: refuse('setDeviceTier'),
    grantDeviceConsent: refuse('grantDeviceConsent'),
    revokeDeviceConsent: refuse('revokeDeviceConsent'),
    listSecrets: refuse('listSecrets'),
    putSecrets: refuse('putSecrets'),
    setSecretDestination: refuse('setSecretDestination'),
    deleteSecret: refuse('deleteSecret'),
    grantSecret: refuse('grantSecret'),
    revokeSecretGrant: refuse('revokeSecretGrant'),
    listCredentials: refuse('listCredentials'),
    setCredential: refuse('setCredential'),
    testModel: refuse('testModel'),
    cancelModelTest: refuse('cancelModelTest'),
    deleteCredential: refuse('deleteCredential'),
    googleConnection: refuse('googleConnection'),
    checkpointCredentials: refuse('checkpointCredentials'),
    restoreCredentials: refuse('restoreCredentials'),
    getAuth: refuse('getAuth'),
    getAuthHeaders: refuse('getAuthHeaders'),
    relayDevice: refuse('relayDevice'),
    relayModelCall: refuse('relayModelCall'),
    cancelModelRelay: refuse('cancelModelRelay'),
    getCodexStatus: refuse('getCodexStatus'),
    disconnectCodex: refuse('disconnectCodex'),
    startClaudeSignIn: refuse('startClaudeSignIn'),
    finishClaudeSignIn: refuse('finishClaudeSignIn'),
    chatgptPlan: refuse('chatgptPlan'),
    startChatGptSignIn: refuse('startChatGptSignIn'),
    cancelChatGptSignIn: refuse('cancelChatGptSignIn'),
    startChatGptPasteSignIn: refuse('startChatGptPasteSignIn'),
    finishChatGptPasteSignIn: refuse('finishChatGptPasteSignIn'),
    signOutChatGpt: refuse('signOutChatGpt'),
    getConfig: refuse('getConfig'),
    setConfig: refuse('setConfig'),
    claimConfig: refuse('claimConfig'),
    wornTheme: refuse('wornTheme'),
    userMcp_connectedPresets: refuse('userMcp_connectedPresets'),
    listCloudflareAccounts: refuse('listCloudflareAccounts'),
    selectCloudflareAccount: refuse('selectCloudflareAccount'),
    listAIGateways: refuse('listAIGateways'),
    selectAIGateway: refuse('selectAIGateway'),
    readGatewayCredits: refuse('readGatewayCredits'),
    ...built,
  };
}
