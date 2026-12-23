import { createTestUserDO, TEST_CREDENTIAL_ENCRYPTION_KEY } from './helpers/user-do';
import { nimbusPreviewUrl } from '../src/nimbus-route';
import { VIEWER_COOKIE_NAME } from '../src/viewer-pass';
import { present } from '@kinu.run/test-utils';
import { afterEach, describe, expect, test } from 'bun:test';
import { Effect } from 'effect';
import * as v from 'valibot';
import { testOwner } from './helpers/user-do';
import { generateText } from 'ai';
import {
  createMockFetch, createTestActors, createTestSql, unobservedSpend, unpricedLedger, OPENAI_RESPONSES_BODY, WORKERS_AI_MODELS_DEV,
} from '@kinu.run/test-utils';
import { OwnedModelServices, type OwnedModelEnv } from '../src/owned-model-services';
import type { ModelRelayHub } from '../src/egress/model-relay-route';
import { NO_RELAY_MACHINE } from './helpers/user-credentials';
import {
  BUILTIN_PROFILE_CATALOG, CLOUDFLARE_WEB_SEARCH_CRED_KEY, DEFAULT_WEB_SEARCH_CHAIN, DEFAULT_WORKERS_AI_MODEL_ID, DEFAULT_WORKERS_AI_MODEL_SPEC, asFetchFunction, profileCatalogDigest,
  resolveTurnProfile, RunEventRecorder, initRunEventTables,
  type ProfileCatalogEnvelope, type ProviderCatalogSnapshot,
} from '@kinu.run/core';
import type { LanguageModel } from 'ai';
import type { CredentialHeaders } from '@kinu.run/core';
import type { UserCaller } from '@kinu.run/core';
import { platformGatewayEnv, stubAiBinding } from './helpers/platform-gateway';
import type { ProviderEnv } from '@kinu.run/core';

/** `LanguageModel` is `string | LanguageModelV3`; resolvers hand back the object half. */
const ResolvedModelSchema = v.object({ provider: v.string(), modelId: v.string() });

/** These cases resolve models; none searches. */
const NO_CHAIN = async (): Promise<never> => { throw new Error('this case searches nothing'); };

function resolved(model: LanguageModel): v.InferOutput<typeof ResolvedModelSchema> {
  return v.parse(ResolvedModelSchema, model);
}

interface FakeUserDO extends ModelRelayHub {
  getAuth(caller: UserCaller, key: string): Promise<{ headers: CredentialHeaders } | null>;
  listCredentials(caller: UserCaller): Promise<Array<{ key: string; kind: 'bearer'; createdAt: number; updatedAt: number }>>;
}

function fakeUserDO(credentials: Readonly<Record<string, CredentialHeaders>> = {}): FakeUserDO {
  return {
    ...NO_RELAY_MACHINE,
    async getAuth(_caller, key) {
      const headers = credentials[key];

      return headers === undefined ? null : { headers };
    },
    async listCredentials() {
      return Object.keys(credentials).map((key) => ({ key, kind: 'bearer' as const, createdAt: 0, updatedAt: 0 }));
    },
  };
}

function fakeEnv(stub: FakeUserDO = fakeUserDO(), extra: Partial<ProviderEnv> = {}): OwnedModelEnv<string> {
  return {
    UserDO: {
      idFromName: (name) => name,
      get: () => stub,
    },
    BROWSER: { quickAction: async () => new Response('this suite renders no page', { status: 500 }) },
    ...extra,
  };
}

const realFetch = globalThis.fetch;

afterEach(() => { globalThis.fetch = realFetch; });

describe('OwnedModelServices', () => {
  test('successive model calls reach the model after a dropped auth read broke a stub', async () => {
    let dropped = false;
    const account = fakeUserDO({ 'openai.bearer': { Authorization: 'Bearer fresh-auth' } });
    const env = fakeEnv();
    env.UserDO.get = () => {
      let broken = false;

      return {
        ...account,
        [Symbol.dispose]() { broken = true; },
        async getAuth(caller, key) {
          if (broken) throw new Error('Network connection lost.');

          if (!dropped) {
            dropped = true;
            broken = true;
            throw new Error('Network connection lost.');
          }

          return await account.getAuth(caller, key);
        },
        async listCredentials(caller) {
          if (broken) throw new Error('disposed credential stub');

          return await account.listCredentials(caller);
        },
      };
    };

    const requests = createMockFetch([{ match: 'api.openai.com', respond: { body: OPENAI_RESPONSES_BODY } }]);
    globalThis.fetch = requests.fetch;

    const services = new OwnedModelServices({
      env, agentName: () => 'actor', workspaceId: () => 'workspace', workspaceName: () => 'workspace', appTitle: 'Kinu', ownerRequired: true,
      getOwnerUserId: () => 'owner', getUserCaller: testOwner, getCredentialsRevision: async () => 0,
      reportModelCall: unobservedSpend, webSearchChain: NO_CHAIN,
    });

    const model = services.resolveModel('openai/gpt-5.5');

    await generateText({ model, prompt: 'first' });
    await generateText({ model, prompt: 'second' });
    // Each call reaches the model with the account's credential, though a stub broke under the first.
    expect(requests.requests.map((request) => request.headers.authorization)).toEqual(['Bearer fresh-auth', 'Bearer fresh-auth']);
  });

  test('required owners fail with OrchestratorAgent\'s established error', () => {
    const services = new OwnedModelServices({
      env: fakeEnv(),
      agentName: () => 'actor',
      workspaceId: () => 'workspace', workspaceName: () => 'workspace',
      appTitle: 'Kinu',
      ownerRequired: true,
      getOwnerUserId: () => null,
      getUserCaller: async () => await testOwner(),
      getCredentialsRevision: async () => 0,
      reportModelCall: unobservedSpend, webSearchChain: NO_CHAIN,
    });

    expect(() => services.providerRegistry()).toThrow(
      'Agent has no owner_user_id yet: Worker must call claimOwner before any model use.',
    );
  });

  test('optional owners retain env-only registry behavior and provider order', () => {
    const services = new OwnedModelServices({
      env: fakeEnv(fakeUserDO(), platformGatewayEnv()),
      agentName: () => 'head',
      workspaceId: () => 'workspace', workspaceName: () => 'workspace',
      appTitle: 'Kinu (exploration)',
      ownerRequired: false,
      getOwnerUserId: () => null,
      getUserCaller: async () => await testOwner(),
      getCredentialsRevision: async () => 0,
      reportModelCall: unobservedSpend, webSearchChain: NO_CHAIN,
    });

    const model = resolved(services.resolveModel(`ai-gateway/${DEFAULT_WORKERS_AI_MODEL_SPEC}`));
    expect(model.provider).toBe('ai-gateway.chat');
    expect(model.modelId).toBe(DEFAULT_WORKERS_AI_MODEL_SPEC);
  });

  test('resolves explicit specs and supplies the stable per-agent affinity key', () => {
    const services = new OwnedModelServices({
      env: fakeEnv(),
      agentName: () => 'research-head',
      workspaceId: () => 'workspace', workspaceName: () => 'workspace',
      appTitle: 'Kinu (exploration)',
      ownerRequired: false,
      getUserCaller: async () => ({ workspaceToken: 'wt' }),
      getOwnerUserId: () => 'owner-1',
      getCredentialsRevision: async () => 0,
      reportModelCall: unobservedSpend, webSearchChain: NO_CHAIN,
    });

    const model = resolved(services.resolveModel('openrouter/anthropic/claude-sonnet-4'));
    expect(model.provider).toBe('openrouter.chat');
    expect(model.modelId).toBe('anthropic/claude-sonnet-4');
    expect(services.affinityKey).toBe('kinu-research-head');
  });

  test.each([
    ['Kinu', 'actor'],
    ['Kinu (exploration)', 'head'],
  ])('preserves OpenRouter X-Title %s', async (appTitle, agentName) => {
    const mock = createMockFetch([
      { match: 'openrouter.ai', respond: { status: 200, body: { choices: [] } } },
    ]);

    globalThis.fetch = mock.fetch;

    const services = new OwnedModelServices({
      env: fakeEnv(fakeUserDO({
        'openrouter.bearer': { Authorization: 'Bearer openrouter-token' },
      })),
      agentName: () => agentName,
      workspaceId: () => 'workspace', workspaceName: () => 'workspace',
      appTitle,
      ownerRequired: true,
      getUserCaller: async () => ({ workspaceToken: 'wt' }),
      getOwnerUserId: () => 'owner-1',
      getCredentialsRevision: async () => 0,
      reportModelCall: unobservedSpend, webSearchChain: NO_CHAIN,
    });

    // The mock response fails the AI SDK decoder; asserted so a mock that decodes cleanly fails
    // here.
    await expect(generateText({
      model: services.resolveModel('openrouter/anthropic/claude-sonnet-4'),
      prompt: 'hello',
      maxOutputTokens: 16,
    })).rejects.toThrow();

    expect(mock.requests[0]?.headers['x-title']).toBe(appTitle);
  });

  test('invalidate rebuilds owner-bound registry while the cached web provider resolves auth per call', async () => {
    const mock = createMockFetch([
      {
        match: 'api.cloudflare.com',
        respond: {
          status: 200,
          body: { items: [{ url: 'https://developers.cloudflare.com/workers/', title: 'Workers', description: 'Owner result.' }] },
          headers: { 'content-type': 'application/json' },
        },
      },
    ]);

    globalThis.fetch = mock.fetch;
    let owner: string | null = null;

    // The owner's Cloudflare login, granting web search on their account.
    const login: FakeUserDO = {
      ...fakeUserDO(),
      async getAuth(_caller, key) {
        return key === CLOUDFLARE_WEB_SEARCH_CRED_KEY
          ? { headers: { Authorization: 'Bearer cf-login', 'cf-aig-gateway-id': 'default' }, baseURL: 'https://api.cloudflare.com/client/v4/accounts/0123456789abcdef0123456789abcdef/ai/v1' }
          : null;
      },
    };

    const services = new OwnedModelServices({
      env: fakeEnv(login),
      agentName: () => 'head',
      workspaceId: () => 'workspace', workspaceName: () => 'workspace',
      appTitle: 'Kinu (exploration)',
      ownerRequired: false,
      getUserCaller: async () => ({ workspaceToken: 'wt' }),
      getOwnerUserId: () => owner,
      getCredentialsRevision: async () => 0,
      reportModelCall: unobservedSpend, webSearchChain: async () => ({ routes: DEFAULT_WEB_SEARCH_CHAIN, retries: 0 }),
    });

    const web = services.getWebSearchProvider();
    const beforeRegistry = services.providerRegistry();

    // No AI binding that searches in this env, and no owner's login yet: it says so instead of answering nothing.
    await expect(web.search('before claim')).rejects.toThrow('no connected Cloudflare account allows it');
    owner = 'owner-1';
    services.invalidate();
    expect(services.providerRegistry()).not.toBe(beforeRegistry);
    expect(services.getWebSearchProvider()).toBe(web);
    expect((await web.search('after claim')).results[0]?.snippet).toBe('Owner result.');
  });

  // The security review of the owner-only preview: a share's viewer's `web.screenshot` reached the owner's private
  // preview as the owner. The owner's screenshot of its own preview carries the workspace's pass; a viewer's carries none.
  test("the owner's browser carries a pass to the workspace's own preview, and a share viewer's carries none", async () => {
    const sent: Array<readonly string[]> = [];

    const env: OwnedModelEnv<string> = {
      ...fakeEnv(),
      PREVIEW_HOST_SUFFIX: 'previews.example',
      CREDENTIAL_ENCRYPTION_KEY: TEST_CREDENTIAL_ENCRYPTION_KEY,
      BROWSER: { quickAction: async (_action, options) => {
        sent.push(v.parse(v.optional(v.array(v.object({ name: v.string() })), []), options.cookies).map((cookie) => cookie.name));

        return new Response(new Uint8Array([1]));
      } },
    };

    const services = new OwnedModelServices({
      env, agentName: () => 'actor', workspaceId: () => 'workspace', workspaceName: () => 'hello', appTitle: 'Kinu', ownerRequired: false,
      getOwnerUserId: () => null, getUserCaller: testOwner, getCredentialsRevision: async () => 0, reportModelCall: unobservedSpend, webSearchChain: NO_CHAIN,
    });

    const preview = present((await nimbusPreviewUrl(env, 'hello', 4321, '0123456789abcdef01234567')).url, 'the preview');

    await services.getWebSearchProvider().screenshot(preview);
    await services.getViewerWebSearchProvider().screenshot(preview);
    await services.getWebSearchProvider().screenshot('https://example.test/');

    expect(sent).toEqual([[VIEWER_COOKIE_NAME], [], []]);
  });

  test('a page the web provider converts through Workers AI lands in the workspace ledger as platform spend', async () => {
    const mock = createMockFetch([
      { match: 'example.test', respond: { status: 200, body: '<html><body><h1>Raw</h1></body></html>', headers: { 'content-type': 'text/html' } } },
    ]);

    globalThis.fetch = mock.fetch;
    const store = createTestSql();
    initRunEventTables(store.execRaw);
    const ledger = new RunEventRecorder(store.sql, createTestActors(store.sql, store.execRaw).main);

    const services = new OwnedModelServices({
      env: {
        ...fakeEnv(),
        AI: { ...stubAiBinding().binding, toMarkdown: async () => [{ format: 'markdown', data: '# Converted' }] },
      },
      agentName: () => 'actor',
      workspaceId: () => 'workspace', workspaceName: () => 'workspace',
      appTitle: 'Kinu',
      ownerRequired: false,
      getOwnerUserId: () => null,
      getUserCaller: async () => await testOwner(),
      getCredentialsRevision: async () => 0,
      reportModelCall: unpricedLedger(ledger), webSearchChain: NO_CHAIN,
    });

    const page = await services.getWebSearchProvider().fetch('https://example.test/');

    expect(page.markdown).toContain('# Converted');
    // The binding returns no usage: one call, counted and unmeasured, never free.
    expect(ledger.spendByProducer().get('platform')).toMatchObject({ calls: 1, callsWithoutUsage: 1 });
  });
});

/**
 * Only 503s are mocked: `models-dev.ts` memoizes a healthy catalog module-wide, which would leak
 * into later tests; a 503 is not cached. Owner-bound and unowned registries differ by exactly
 * the failure set.
 */
function snapshotServices(
  owner: string | null,
  credentials: Readonly<Record<string, CredentialHeaders>> = {},
  getCredentialsRevision: () => Promise<number> = async () => 0,
): OwnedModelServices<string> {
  return new OwnedModelServices({
    env: fakeEnv(fakeUserDO(credentials), platformGatewayEnv()),
    agentName: () => 'snapshot',
    workspaceId: () => 'workspace', workspaceName: () => 'workspace',
    appTitle: 'Kinu',
    ownerRequired: false,
    getOwnerUserId: () => owner,
    getUserCaller: async () => ({ workspaceToken: 'wt' }),
    getCredentialsRevision,
    reportModelCall: unobservedSpend, webSearchChain: NO_CHAIN,
  });
}

/** A catalog-backed credential: enumerating it needs models.dev, so a 503 is a failed listing. */
function degradedServices(): OwnedModelServices<string> {
  return snapshotServices('owner-1', { 'groq.bearer': { Authorization: 'Bearer gsk' } });
}

function catalogDown() {
  const mock = createMockFetch([
    { match: 'models.dev/api.json', respond: { status: 503, body: 'upstream down' } },
  ]);

  globalThis.fetch = mock.fetch;

  return mock;
}

/** models.dev answering with the Workers AI list only: a complete listing for an account with no catalog credential.
 *  The catalog memo is keyed by the fetch it came through, so it does not outlive this mock. */
function catalogUp() {
  const mock = createMockFetch([
    { match: 'models.dev/api.json', respond: { status: 200, body: WORKERS_AI_MODELS_DEV } },
  ]);

  globalThis.fetch = mock.fetch;

  return mock;
}

describe('OwnedModelServices — the provider snapshot', () => {
  // Assert the reported cache outcome (what core writes into `profile_resolution`), not object
  // identity.
  test('a failed provider listing is preserved, never dropped into model absence', async () => {
    catalogDown();

    const { snapshot } = await degradedServices().profileProviderSnapshot();

    expect(snapshot.unavailableProviders).toContainEqual({
      provider: 'catalog',
      label: 'models.dev catalog',
      reason: 'models.dev returned HTTP 503',
    });
  });

  test('a failed catalog lists no guessed models, and its revision is not a clean one\'s', async () => {
    catalogDown();
    const degraded = (await degradedServices().profileProviderSnapshot()).snapshot;

    catalogUp();
    const clean = (await snapshotServices(null).profileProviderSnapshot()).snapshot;

    expect(degraded.availableModels.filter((spec) => spec.startsWith('ai-gateway/'))).toEqual([]);
    expect(clean.availableModels.length).toBeGreaterThan(0);
    expect(clean.unavailableProviders).toEqual([]);
    // Different revisions: nothing keyed on revision may serve a partial picture as complete.
    expect(degraded.revision).not.toBe(clean.revision);
  });

  test("a stored effort a listed model lacks is sent as one it declares, read off the snapshot's listing", async () => {
    catalogUp();
    const { snapshot } = await snapshotServices(null).profileProviderSnapshot();
    // GLM 5.3 as models.dev lists it on the platform gateway; it declares low, high and max.
    const glm = snapshot.availableModels.find((spec) => spec.endsWith(`/${DEFAULT_WORKERS_AI_MODEL_ID}`));

    if (glm === undefined) throw new Error('the platform gateway lists no GLM 5.3');
    const catalog = { ...BUILTIN_PROFILE_CATALOG, tiers: { default: { model: glm } } };

    const profile = resolveTurnProfile({
      envelope: { authority: { kind: 'account', accountId: 'acct-1' }, version: 1, digest: profileCatalogDigest(catalog), catalog },
      provider: snapshot, roleId: 'task', workMode: 'build', availableTools: [], activeSkills: [], explicitEffort: 'xhigh',
    });

    expect(profile.tier).toMatchObject({ model: glm, reasoningEffort: 'high' });
  });

  test('a tier model moves only when its own provider lists models and leaves it out; a provider listing nothing proves nothing', async () => {
    // A complete listing: a failed catalog read is recorded, and rule B then moves nothing.
    catalogUp();
    const { snapshot } = await snapshotServices(null).profileProviderSnapshot();
    const glm = snapshot.availableModels.find((spec) => spec.endsWith(`/${DEFAULT_WORKERS_AI_MODEL_ID}`));

    if (glm === undefined) throw new Error('the platform gateway lists no GLM 5.3');

    // The platform gateway lists its Workers AI models; no OpenAI-compatible endpoint is connected, so it lists nothing.
    const tiers = { default: { model: glm }, fast: { model: `${glm.slice(0, glm.indexOf('/'))}/@cf/retired/model` }, deep: { model: 'openai-compatible/house-model' } };
    const catalog = { ...BUILTIN_PROFILE_CATALOG, tiers };

    const profile = resolveTurnProfile({
      envelope: { authority: { kind: 'account', accountId: 'acct-1' }, version: 1, digest: profileCatalogDigest(catalog), catalog },
      provider: snapshot, roleId: 'task', workMode: 'build', availableTools: [], activeSkills: [],
    });

    expect(profile.tiers.fast.model).toBe(glm);
    expect(profile.tiers.deep.model).toBe('openai-compatible/house-model');
  });

  // 180 workspaces of one account each listed providers at once on staging (2026-10-01 01:07Z); a read per
  // question overloaded that account's object, and its capability tokens failed.
  test('a listing asks the account for its credentials once', async () => {
    catalogUp();
    const account = fakeUserDO({ 'openai.bearer': { Authorization: 'Bearer o' }, 'groq.bearer': { Authorization: 'Bearer g' } });
    let reads = 0;

    const counted: FakeUserDO = {
      ...account,
      async listCredentials(caller) {
        reads += 1;

        return await account.listCredentials(caller);
      },
    };

    const services = new OwnedModelServices({
      env: fakeEnv(counted, platformGatewayEnv()),
      agentName: () => 'snapshot',
      workspaceId: () => 'workspace', workspaceName: () => 'workspace',
      appTitle: 'Kinu',
      ownerRequired: false,
      getOwnerUserId: () => 'owner-1',
      getUserCaller: async () => ({ workspaceToken: 'wt' }),
      getCredentialsRevision: async () => 0,
      reportModelCall: unobservedSpend, webSearchChain: NO_CHAIN,
    });

    await services.profileProviderSnapshot();

    expect(reads).toBe(1);
  });

  test('a complete listing is memoized, and only a change expires it', async () => {
    catalogUp();
    const services = snapshotServices(null);

    const first = await services.profileProviderSnapshot();
    expect(first.cache).toBe('miss');
    expect((await services.profileProviderSnapshot()).cache).toBe('hit');

    services.invalidate();
    const afterChange = await services.profileProviderSnapshot();
    // Nothing here expires on a clock.
    expect(afterChange.cache).toBe('miss');
    expect(afterChange.snapshot.revision).toBe(first.snapshot.revision);
  });

  test('a degraded listing is never memoized, so recovery lands on the next turn', async () => {
    catalogDown();
    const services = degradedServices();

    const first = await services.profileProviderSnapshot();
    const second = await services.profileProviderSnapshot();

    expect(first.snapshot.unavailableProviders?.map((p) => p.provider)).toContain('catalog');
    // Caching this would hold the unverified-admission window open and freeze `revision` degraded.
    expect(first.cache).toBe('miss');
    expect(second.cache).toBe('miss');
  });

  test('concurrent callers share one sweep instead of racing their own', async () => {
    const mock = catalogDown();
    // One sweep issues several catalog requests, so the claim is "three callers cost one sweep".
    await degradedServices().profileProviderSnapshot();
    const oneSweep = mock.matching('models.dev/api.json').length;
    expect(oneSweep).toBeGreaterThan(0);
    mock.reset();

    const services = degradedServices();

    const [a, b, c] = await Promise.all([
      services.profileProviderSnapshot(),
      services.profileProviderSnapshot(),
      services.profileProviderSnapshot(),
    ]);

    expect([a.cache, b.cache, c.cache].filter((outcome) => outcome === 'miss')).toHaveLength(1);
    expect([a.cache, b.cache, c.cache].filter((outcome) => outcome === 'joined')).toHaveLength(2);
    expect(b.snapshot.revision).toBe(a.snapshot.revision);
    expect(c.snapshot.revision).toBe(a.snapshot.revision);
    expect(mock.matching('models.dev/api.json')).toHaveLength(oneSweep);
  });

  test('a sweep the change landed on top of is answered, and never becomes the next turn\'s answer', async () => {
    // The snapshot reads the credential revision before the listing: a change landing mid-sweep
    // must
    // never be cached.
    const mock = catalogUp();
    const upstream = globalThis.fetch;
    const held = Promise.withResolvers<void>();
    globalThis.fetch = asFetchFunction(async (input: RequestInfo | URL, init?: RequestInit) => {
      const response = await upstream(input, init);
      await held.promise;

      return response;
    });
    const services = snapshotServices(null);

    const inFlight = services.profileProviderSnapshot();

    while (mock.matching('models.dev/api.json').length === 0) await Promise.resolve();
    services.invalidate();
    held.resolve();
    const answered = await inFlight;

    expect(answered.snapshot.availableModels.length).toBeGreaterThan(0);
    expect((await services.profileProviderSnapshot()).cache).toBe('miss');
  });

  test('a credential change the fan-out never delivered is caught at the next use', async () => {
    // The notification can fail silently: the only signal here is the account's own revision,
    // compared before the cache is read.
    catalogUp();
    let revision = 7;
    const services = snapshotServices(null, {}, async () => revision);

    expect((await services.profileProviderSnapshot()).cache).toBe('miss');
    expect((await services.profileProviderSnapshot()).cache).toBe('hit');

    revision = 8;

    expect((await services.profileProviderSnapshot()).cache).toBe('miss');
    // The same revision twice is a hit again: the compare costs one round trip, not a sweep.
    expect((await services.profileProviderSnapshot()).cache).toBe('hit');
  });

  test('an authority that cannot answer leaves the cache alone rather than failing the turn', async () => {
    catalogUp();
    let refuse = false;

    const services = snapshotServices(null, {}, async () => {
      if (refuse) throw new Error('UserDO unreachable');

      return 1;
    });

    expect((await services.profileProviderSnapshot()).cache).toBe('miss');
    refuse = true;

    // An unanswerable freshness question must not cost the turn.
    const answered = await services.profileProviderSnapshot();
    expect(answered.cache).toBe('hit');
    expect(answered.snapshot.availableModels.length).toBeGreaterThan(0);
  });

  test('the account revision the compare reads rises with every credential mutation', async () => {
    const harness = createTestUserDO({ durableObjectId: 'owner-1' });
    const owner = await testOwner();

    const before = await harness.userDO.getCredentialsRevision(owner);
    await harness.userDO.setCredential(owner, 'openrouter.bearer', { kind: 'bearer', token: 'sk-or-1' });
    const afterConnect = await harness.userDO.getCredentialsRevision(owner);
    await harness.userDO.deleteCredential(owner, 'openrouter.bearer', false);
    const afterDisconnect = await harness.userDO.getCredentialsRevision(owner);

    expect(afterConnect).toBeGreaterThan(before);
    // A disconnect moves it too: a stale listing would offer a provider whose credential is gone.
    expect(afterDisconnect).toBeGreaterThan(afterConnect);
    harness.close();
  });
});

/** A snapshot's failure list is acted on by `profiles/resolve.ts`: asserted end to end. */
describe('a degraded listing versus a confirmed-missing model', () => {
  /** A catalog provider: on a models.dev outage its models vanish and the only failure row says
   *  `catalog`. */
  const PINNED = 'groq/llama-3.3-70b-versatile';

  function envelopeWithDeepPin(defaultModel: string, deep: string = PINNED): ProfileCatalogEnvelope {
    const catalog = {
      ...BUILTIN_PROFILE_CATALOG,
      tiers: {
        ...BUILTIN_PROFILE_CATALOG.tiers,
        default: { model: defaultModel },
        deep: { model: deep },
      },
    };

    return {
      authority: { kind: 'account', accountId: 'acct-1' },
      version: 1,
      digest: profileCatalogDigest(catalog),
      catalog,
    };
  }

  /** A degraded listing may name nothing, so the default tier falls to the built-in model. */
  function resolveWith(provider: ProviderCatalogSnapshot, deep: string = PINNED) {
    const defaultModel = provider.availableModels[0] ?? `ai-gateway/${DEFAULT_WORKERS_AI_MODEL_SPEC}`;

    return resolveTurnProfile({
      envelope: envelopeWithDeepPin(defaultModel, deep),
      provider,
      roleId: 'task',
      workMode: 'build',
      availableTools: [],
      activeSkills: [],
    });
  }

  test('one provider listing 503 does not classify its pinned tier as confirmed missing', async () => {
    catalogDown();
    const degraded = (await degradedServices().profileProviderSnapshot()).snapshot;
    expect(degraded.unavailableProviders?.map((p) => p.provider)).toContain('catalog');

    const profile = resolveWith(degraded);

    // Admitted unverified: the listing could not prove the model absent, and the signed catalog
    // stands.
    expect(profile.tiers.deep.model).toBe(PINNED);
    expect(profile.providerRevision).toBe(degraded.revision);
  });

  // Job 57 P2: with models.dev unreachable, Anthropic's built-in list came back as if live, and rule B moved a
  // sonnet-4-5 tier to glm-5.3. The listing is now a named failure, so the tier stays.
  test('an unreachable catalog keeps an Anthropic tier on its model and names Anthropic unavailable', async () => {
    globalThis.fetch = asFetchFunction(async () => {
      throw Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' }) });
    });

    const services = snapshotServices('owner-1', { 'anthropic.bearer': { 'x-api-key': 'sk-ant' } });
    const degraded = (await services.profileProviderSnapshot()).snapshot;

    expect(degraded.unavailableProviders?.map((p) => p.provider)).toContain('anthropic');

    const profile = resolveWith(degraded, 'anthropic/claude-sonnet-4-5');

    expect(profile.tiers.deep.model).toBe('anthropic/claude-sonnet-4-5');
  });

  test('a provider that answers without the model moves its tier to the account default', async () => {
    catalogUp();
    const clean = (await snapshotServices(null).profileProviderSnapshot()).snapshot;
    expect(clean.unavailableProviders).toEqual([]);

    // An empty failure set asserts the listing was complete, and Groq answering with another model is proof the
    // pinned one cannot serve.
    const profile = resolveWith({ ...clean, availableModels: [...clean.availableModels, 'groq/llama-3.1-8b-instant'] });
    expect(profile.tiers.deep.model).toBe(profile.tiers.default.model);
  });
});

/**
 * Staging rc25 and production rc22, 2026-10-20, 15 cold first turns each: a turn whose model was already chosen
 * waited on its workspace's provider sweep (ChatGPT's model list alone 470-790 ms) in 8 and 4 of them. A cold workspace
 * serves the account's last listing swept under the same credentials and accounts, and sweeps behind its turn.
 */
describe('OwnedModelServices — the listing kept at the account', () => {
  /** One account's store, as the user object keeps it, and the work its workspaces run behind their turns. */
  async function account() {
    const user = createTestUserDO({ durableObjectId: 'owner-1' });
    const caller = await testOwner();
    const behind: Promise<unknown>[] = [];

    const services = (accounts: Readonly<Record<string, string>> = {}) => new OwnedModelServices({
      env: fakeEnv(fakeUserDO(), platformGatewayEnv()),
      agentName: () => 'snapshot',
      workspaceId: () => 'workspace', workspaceName: () => 'workspace',
      appTitle: 'Kinu',
      ownerRequired: false,
      getOwnerUserId: () => null,
      getUserCaller: async () => ({ workspaceToken: 'wt' }),
      getCredentialsRevision: async () => await user.userDO.getCredentialsRevision(caller),
      accounts: () => accounts,
      storedListing: {
        read: async (key) => await user.userDO.storedProviderListing(caller, key),
        keep: async (revision, key, listing) => { await user.userDO.keepProviderListing(caller, revision, key, listing); },
        detach: (work) => { behind.push(Effect.runPromise(work)); },
      },
      reportModelCall: unobservedSpend, webSearchChain: NO_CHAIN,
    });

    const settled = async (): Promise<void> => {
      while (behind.length > 0) await Promise.all(behind.splice(0));
    };

    return { user, services, settled };
  }

  test('a cold workspace serves the listing another swept under the same keys, without waiting on its own sweep', async () => {
    const { services, settled } = await account();

    catalogUp();
    const first = await services().profileProviderSnapshot();

    await settled();
    // A cold object of the same account: served the kept listing, its own sweep behind it (the cache's own suite holds
    // that sweep to show the read never waits on it).
    const read = await services().profileProviderSnapshot();

    await settled();

    expect({ first: first.cache, cold: read.cache, models: read.snapshot.availableModels, revision: read.snapshot.revision })
      .toEqual({ first: 'miss', cold: 'stored', models: first.snapshot.availableModels, revision: first.snapshot.revision });
  });

  // An unset fast tier on a cold turn picks from the kept list, so the account keeps it whole.
  test("the account keeps a listing whole, its fast tier's candidates, efforts and windows with it, under the keys it was swept at", async () => {
    const { user } = await account();
    const caller = await testOwner();

    const listing = {
      models: ['openai/gpt-x', 'groq/llama-y'], failures: [], reasoningEfforts: { 'openai/gpt-x': ['low', 'high'] as const },
      fast: [{ model: 'groq/llama-y' }, { model: 'openai/gpt-x' }], contextWindows: { 'groq/llama-y': 131_072 },
    };

    const revision = await user.userDO.getCredentialsRevision(caller);

    await user.userDO.keepProviderListing(caller, revision, '{}', listing);
    await user.userDO.keepProviderListing(caller, revision - 1, '{}', { ...listing, models: ['stale/model'] });

    expect({ same: await user.userDO.storedProviderListing(caller, '{}'), otherAccounts: await user.userDO.storedProviderListing(caller, '{"openai":"work"}') })
      .toEqual({ same: listing, otherAccounts: null });
  });

  test('a listing swept under other credentials or other accounts is not served, and the turn waits on its sweep', async () => {
    const { user, services, settled } = await account();

    catalogUp();
    await services().profileProviderSnapshot();
    await settled();

    const otherAccounts = await services({ openai: 'work' }).profileProviderSnapshot();

    await settled();
    user.db.exec('UPDATE account_epochs SET credentials_revision = credentials_revision + 1 WHERE id = 1');
    const movedKeys = await services().profileProviderSnapshot();

    expect([otherAccounts.cache, movedKeys.cache]).toEqual(['miss', 'miss']);
  });
});
