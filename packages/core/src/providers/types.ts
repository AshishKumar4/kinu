// Provider abstraction: providers get ready-to-attach headers from a resolver, never raw
// secrets; createModel is sync, with auth resolved inside customFetch.
import * as v from 'valibot';
import { Effect } from 'effect';
import { settleSync } from '../obs/effect';
import type { LanguageModel } from 'ai';
import { isAccountName, splitAccount } from '../credentials/accounts';
import type { CountableRequest, InputTokenCount } from './input-tokens';
import type { ReasoningEffort } from './reasoning-effort';
import type { JsonObject } from '../utils/json';
import type { Usage } from '../usage';
import type { CallAccount } from './quota';

/** Parsed `<provider>[@<account>]/<modelId>`. */
export interface ModelSpec { provider: string; modelId: string; account?: string; }

/** USD per 1M tokens, the models.dev `cost` block verbatim. It publishes one cache-write
 *  rate per model, so a 1h-retention write prices at that rate and `priceCall` is a floor. */
/** USD per million tokens, as a catalog prices a model; read off the wire through this one schema. */
export const ModelPricingSchema = v.object({
  input: v.number(),
  output: v.number(),
  cacheRead: v.optional(v.number()),
  cacheWrite: v.optional(v.number()),
});

export type ModelPricing = v.InferOutput<typeof ModelPricingSchema>;

/**
 * How long a provider should keep the prefix a request writes.
 *   none   no breakpoints or cache key at all.
 *   short  the provider's default TTL.
 *   long   the extended TTL; costlier writes.
 */
export type CacheRetention = 'none' | 'short' | 'long';

/** The default every caller gets: cache normally, at the provider's own TTL. */
export const DEFAULT_CACHE_RETENTION: CacheRetention = 'short';

export function isCacheRetention(value: string | null): value is CacheRetention {
  return value === 'none' || value === 'short' || value === 'long';
}

export interface ModelInfo {
  id: string;
  label?: string;
  capabilities?: ModelCapability[];
  contextWindow?: number;
  /** models.dev `limit.output`: a per-request maximum inside `contextWindow`, not beside it. */
  modelOutputLimit?: number;
  /** Absent means unknown, never zero (a free model is `input: 0`). */
  cost?: ModelPricing;
  /** Absent when the catalog doesn't know; consumers fall back to a provider-class default. */
  inputModalities?: ModelInputModality[];
  /** Levels this model accepts, low to high. Empty: takes none; absent: unknown. */
  reasoningEfforts?: readonly ReasoningEffort[];
}

/** models.dev `modalities.input` vocabulary, as a runtime const for narrowing. */
export const MODEL_INPUT_MODALITIES = ['text', 'image', 'pdf', 'audio', 'video'] as const;

export type ModelInputModality = (typeof MODEL_INPUT_MODALITIES)[number];

/** The capability vocabulary, as a runtime const so trust boundaries can narrow. */
export const MODEL_CAPABILITIES = [
  'tools',
  'vision',
  'reasoning',
  'json-mode',
  'streaming',
  'structured-outputs',
  'computer-use',
  'prompt-caching',
] as const;

export type ModelCapability = (typeof MODEL_CAPABILITIES)[number];

export interface ProviderInfo {
  id: string;
  label?: string;
  available: boolean;
  unavailableReason?: string;
}

/** baseURL is set when the endpoint is part of the credential (openai-compat). */
export interface AuthResolution {
  headers: Record<string, string>;
  baseURL?: string;
  /** The window the owner declared on a custom endpoint's credential: every model it lists has it. */
  contextWindow?: number;
  /** The stored key that answered. */
  credentialKey?: string;
  /** The account lends this login to no call that spends before its owner agrees: what to tell them. No header comes with it. */
  withheld?: string;
}

/** `rejected`: the headers an upstream just refused. The resolver refreshes only while its login still yields them,
 *  so a caller refused on a token another caller already rotated gets the rotated one, and nothing refreshes twice.
 *  `spends`: the login signs a call its account is billed for. */
export interface AuthRequest {
  readonly rejected?: Readonly<Record<string, string>>;
  readonly spends?: boolean;
}

/** Returns null when no credential is configured for `key`. */
export type AuthResolver = (key: string, opts?: AuthRequest) => Promise<AuthResolution | null>;

/** Whether `current`'s every header is what the upstream refused: the login is the one it refused. */
export function refusedLogin(current: Readonly<Record<string, string>>, rejected: Readonly<Record<string, string>>): boolean {
  return Object.entries(current).every(([name, value]) => rejected[name] === value);
}

/** One AI Gateway universal request, as the Workers AI binding accepts it. */
export interface GatewayRunRequest {
  provider: string;
  endpoint: string;
  headers: Record<string, string>;
  query: unknown;
}

/** Structural `env.AI`: the one call a platform-billed transport makes. */
export interface WorkersAIBinding {
  gateway(id: string): {
    run(data: GatewayRunRequest, options?: { signal?: AbortSignal }): Promise<Response>;
  };
}

export interface WorkersAIRunOptions {
  signal?: AbortSignal;
  extraHeaders?: Record<string, string>;
  returnRawResponse?: boolean;
}

/** Structural `env.AI.run`. The answer's shape depends on binding state a concurrent call also writes, so every arm is reachable. */
export interface WorkersAIRunBinding {
  run(model: string, inputs: JsonObject, options?: WorkersAIRunOptions): Promise<Response | ReadableStream<Uint8Array> | JsonObject>;
}

/** Structurally compatible with wrangler-generated `Env` types. */
export interface ProviderEnv {
  AI?: WorkersAIBinding;
  AI_GATEWAY_URL?: string;
  WORKERS_AI_VIA_BINDING?: string;
}

/** A provider-imposed wait, emitted as a request is told to sleep. `source`: `header`
 *  (Retry-After), `backoff`, or `cooldown` (a sibling's; no `status`). */
export interface ProviderWaitInfo {
  readonly provider: string;
  readonly modelId?: string;
  /** How long the request will sleep, in ms. */
  readonly waitMs: number;
  /** 1-based refused attempt; 0 for a `cooldown` join. */
  readonly attempt: number;
  /** Which of the call's `retries` this wait comes before; absent for a `cooldown` join. */
  readonly retry?: number;
  readonly retries?: number;
  readonly status?: number;
  readonly source: (typeof PROVIDER_WAIT_SOURCES)[number];
}

export const PROVIDER_WAIT_SOURCES = ['header', 'stated', 'backoff', 'cooldown', 'stall'] as const;

/** One request to a provider, told as it ends: when it was sent, and how long after that its answer's headers, first
 *  output part and last arrived, each absent where the attempt never got that far. A measurement: nothing bounds a call
 *  by it. `outcome` is `answered` (its stream closed), `broken` (it failed or was cancelled after output began),
 *  `refused` (an error before any answer), `cut` (an error before output), `stall` (silent past the provider's bound)
 *  or `failed` (a final failure before output). */
export interface ModelAttemptInfo {
  readonly provider: string;
  readonly modelId?: string;
  /** 1-based, among the call's attempts. */
  readonly attempt: number;
  readonly sentAt: string;
  readonly headersMs?: number;
  readonly firstOutputMs?: number;
  readonly lastOutputMs?: number;
  readonly outcome: (typeof MODEL_ATTEMPT_OUTCOMES)[number];
}

export const MODEL_ATTEMPT_OUTCOMES = ['answered', 'broken', 'refused', 'cut', 'stall', 'failed'] as const;

/** Text kept under a key for a while, readable by every isolate the host runs nearby: on a Worker, the colo's cache. */
export interface CatalogShelf {
  read(key: string): Promise<string | null>;
  write(key: string, body: string, ttlSeconds: number): Promise<void>;
}

export interface ProviderDeps {

  env: ProviderEnv;
  getAuth: AuthResolver;
  hasCredential: (key: string) => Promise<boolean>;
  /** Stored credential keys; without it the dynamic source lists nothing. */
  listCredentialKeys?: () => Promise<string[]>;
  fetch?: typeof fetch;
  /** Where models.dev's per-provider slices are kept for the isolates beside this one (`models-dev.ts`). */
  catalogShelf?: CatalogShelf;
  /** Called before each rate-limit sleep, including joined sibling cooldowns. */
  onProviderWait?: (info: ProviderWaitInfo) => void;
  /** Called as each request to the provider ends (`ModelAttemptInfo`). */
  onModelAttempt?: (info: ModelAttemptInfo) => void;
  accountFor?: (providerId: string) => string | undefined;
}

/** A model is made for one conversation: providers route and cache on it, and OpenCode Go refuses a call without it. */
export interface ModelCallDeps extends ProviderDeps {
  /** Stable conversation identity (`actorAffinity`). */
  readonly sessionAffinity: string;
  /** The workspace whose conversations share a static prompt prefix: ChatGPT's backend caches them under one session. */
  readonly workspaceAffinity: string;
}

/** What routes one actor's model calls (`actorAffinity`). */
export type ModelAffinity = Pick<ModelCallDeps, 'sessionAffinity' | 'workspaceAffinity'>;

export interface ModelProvider {
  readonly id: string;
  readonly label?: string;
  readonly credentialKey?: string;
  readonly defaultModel?: string;
  /** The vendor's cheap tier for mechanical work, same credential; omitted where no
   *  meaningful smaller tier exists. */
  readonly fastModel?: string;

  isAvailable(deps: ProviderDeps): Promise<boolean> | boolean;
  unavailableReason?(deps: ProviderDeps): Promise<string | undefined> | string | undefined;
  listModels(deps: ProviderDeps): Promise<ModelInfo[]> | ModelInfo[];

  createModel(modelId: string, deps: ModelCallDeps): LanguageModel;

  /** Where a model's waits are shared, beside its account; the provider by default. */
  laneOf?(modelId: string): string;

  /** Its wire streams every call, a generate included, so the stack collects a generate from the stream. */
  readonly streamsGenerate?: boolean;

  /** Pre-request token count via the provider's documented endpoint; absent means none.
   *  Report `unsupported` rather than drop an unrepresentable part. */
  countInputTokens?(
    modelId: string,
    deps: ProviderDeps,
    request: CountableRequest,
  ): Promise<InputTokenCount>;

  /** Re-send a frozen body with no completion to keep its cache entry alive; only direct
   *  Anthropic implements it. Failure throws. */
  warmCache?(modelId: string, deps: ProviderDeps, body: JsonObject): Promise<{ usage: Usage; account?: CallAccount | undefined }>;
}

/** Split on the FIRST slash so slashful ids such as `@cf/deepseek-ai/deepseek-v4-pro-0813` survive
 *  intact. A leading `@` is a bare Workers AI id, not an account. */
/** A spec's provider, account and model, or null for one with no provider; nothing about the account is checked. */
export function splitSpec(spec: string): { provider: string; account: string | null; modelId: string } | null {
  const i = spec.indexOf('/');

  if (i < 1) return null;
  const head = spec.slice(0, i);
  const { base, account } = splitAccount(head);
  const modelId = spec.slice(i + 1);

  return account === null || base === ''
    ? { provider: head, account: null, modelId }
    : { provider: base, account, modelId };
}

export function parseModelSpec(spec: string): ModelSpec {
  return settleSync(modelSpec(spec));
}

function modelSpec(spec: string): Effect.Effect<ModelSpec> {
  const s = (spec ?? '').trim();

  if (!s) return Effect.die(new Error('Empty model spec'));
  const parts = splitSpec(s);

  if (parts === null) return Effect.die(new Error(`Invalid model spec ${JSON.stringify(spec)}: expected "<provider>/<modelId>".`));

  if (parts.account === null) return Effect.succeed({ provider: parts.provider, modelId: parts.modelId });

  if (!isAccountName(parts.account)) {
    return Effect.die(new Error(`Invalid model spec ${JSON.stringify(spec)}: "${parts.account}" is not an account name.`));
  }

  return Effect.succeed({ provider: parts.provider, modelId: parts.modelId, account: parts.account });
}

export function modelSpecHead(spec: Pick<ModelSpec, 'provider' | 'account'>): string {
  return spec.account === undefined ? spec.provider : `${spec.provider}@${spec.account}`;
}

export function formatModelSpec(spec: ModelSpec): string {
  return `${modelSpecHead(spec)}/${spec.modelId}`;
}

export function specProvider(spec: string): string | null {
  return splitSpec(spec)?.provider ?? null;
}

/** `idOrSpec` as a spec of `provider`: kept when it already names that provider, else the whole of it is the model id. */
export function specOn(provider: string, idOrSpec: string): string {
  return specProvider(idOrSpec) === provider ? idOrSpec : `${provider}/${idOrSpec}`;
}

export function specWithoutAccount(spec: string): string {
  const parts = splitSpec(spec);

  return parts === null || parts.account === null ? spec : `${parts.provider}/${parts.modelId}`;
}
