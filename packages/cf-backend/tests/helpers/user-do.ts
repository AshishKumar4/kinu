// A real UserDO over bun:sqlite: the class only needs `ctx`/`env` from its DO base,
// so capability tests exercise the actual credential-guarding methods.
import { AwaitedList } from '@kinu.run/test-utils';
import { boundAsTheObjectBinds } from './platform-context';
import { Database, type SQLQueryBindings } from 'bun:sqlite';
import type { AgentContext } from 'agents';
import { joinHarnessFibers, mockAgentsSdk } from './agents-sdk';
import { sha256Hex, DEVICE_PROTOCOL_VERSION, DEVICE_FEATURES, deviceIdFromSocket, type WorkspaceEntry } from '@kinu.run/core';
import { isJsonObject } from '../../../core/src/utils/json';
import { ownerCaller, type UserCaller } from '@kinu.run/core';
import type { IndexFeedSink } from '../../src/control-plane/index-feed';
import type { OrchestratorAgent } from '../../src/orchestrator';
import type { KvStore } from '@kinu.run/agent-utils';
import type { ControlPlaneDO } from '../../src/control-plane/control-plane-do';
import type { MailboxDO } from '../../src/mail/mailbox-do';
import { BUILTIN_ACCOUNTS_OBJECT } from '@kinu.run/core/identity';
import type { WorkspaceRegistration } from '../../src/user/workspaces';
import {
  DeviceConsentRegistry,
  DeviceConsentStore,
  initWorkspaceActorTable,
  InvocationSurfaceSchema,
  JsonValueSchema,
  RESUMED_SURFACE,
  type DeviceConsentRequest,
  type InvocationSurface,
  type DeviceConsentVerdict,
  type JsonValue,
  type SqlExec,
  type MossaicVfs,
  type SqlExecRow,
  type SqlValue,
} from '@kinu.run/core';
import { makeExecRaw, makeSql } from '../../../core/tests/helpers';
import { initOwnerRequestsTable } from '../../../core/src/safety/owner-requests';
import { Effect } from 'effect';
import * as v from 'valibot';
import type { PictureBucket } from '../../src/slates/pictures';
import type { ShareCardRecipient } from '../../src/user/share-cards';
import { kvOf } from './platform-context';
import { platformGatewayEnv, type StubbedAiBinding } from './platform-gateway';
import type { WorkersAIBinding } from '@kinu.run/core';

mockAgentsSdk();

const { UserDO } = await import('../../src/user/user-do');

function daemonError(input: { cause: unknown }) {
  const parsed = v.safeParse(v.object({ code: v.string() }), input.cause);

  return { code: parsed.success ? parsed.output.code : 'io', message: input.cause instanceof Error ? input.cause.message : String(input.cause) };
}

type UserDOInstance = InstanceType<typeof UserDO>;

/** The real UserDO with only its SDK-constructed Drive plane faked. */
class DriveHarnessUserDO extends UserDO {
  constructor(ctx: AgentContext, env: Env, private readonly drives: (tenant: string) => MossaicVfs | null) {
    super(ctx, env);
  }

  protected override driveFor(tenant: string): MossaicVfs | null {
    return this.drives(tenant);
  }
}

export function sqlExec(db: Database): SqlExec {
  return {
    exec(query: string, ...bindings: SqlValue[]) {
      boundAsTheObjectBinds(bindings);

      type NativeSqlValue = string | number | boolean | null | Uint8Array;

      type NativeSqlRow = Record<string, NativeSqlValue>;

      const bound: SQLQueryBindings[] = bindings.map((value) =>
        value instanceof ArrayBuffer ? new Uint8Array(value) : value);

      const statement = db.prepare<NativeSqlRow, SQLQueryBindings[]>(query);

      if (statement.columnNames.length === 0) {
        statement.run(...bound);

        return cursorOf([]);
      }

      const rows: SqlExecRow[] = statement.all(...bound).map((row) => Object.fromEntries(
        Object.entries(row).map(([column, value]) => {
          if (!(value instanceof Uint8Array)) return [column, value];
          const copy = new Uint8Array(value.byteLength);
          copy.set(value);

          return [column, copy.buffer];
        }),
      ));

      return cursorOf(rows);
    },
  };
}

/** A cursor as the platform's is: its rows by `toArray()` and by iteration, which the SDK's job queue spreads. */
function cursorOf(rows: SqlExecRow[]) {
  const cursor = { toArray: () => rows, [Symbol.iterator]: () => rows[Symbol.iterator]() };

  return cursor;
}

export interface TestUserDO {
  userDO: UserDOInstance;
  db: Database;
  sql: SqlExec;
  /** Capability tokens the UserDO delivered, per workspace. */
  installed: Map<string, string>;
  destroyedWorkspaces: string[];
  /** Each workspace a deletion read again after its destroy, which starts the emptied object (`confirmedDeletion`). */
  destroyReads: string[];
  /** What the account's delete reached beyond its own object: its mailbox and labels, its control-plane forget. */
  accountDeleted: string[];
  /** Each workspace a teardown retired the boxes of in the account's mailbox. */
  mailRetired: string[];
  /** Reasons passed to `ctx.abort`: an account delete completes only once `destroy()` raises 'destroyed'. */
  aborted: string[];
  abortRaised: () => Promise<void>;
  /** Socket-revocation pushes fanned out, as `workspace:generation`. */
  revokedSocketPushes: string[];
  /** Browser-session revocations, as `workspace:tokenHash`: a logout must reach a listening-only socket. */
  revokedSessionPushes: string[];
  /** Each `connectionsChanged` the account sent a workspace: `<workspace>:<presets, comma-joined>`. */
  connectionsChanged: string[];
  /** Workspaces the owner's object asked for their first tile, in order. */
  overviewNudges: string[];
  /** Workspaces told their secrets moved, in order. */
  secretsMoved: string[];
  /** Workspaces told GitHub went (`gone:<workspace>`) or came back (`back:<workspace>`), in order. */
  githubPush: string[];
  consentPrompts: Array<{
    workspace: string;
    method: string;
    command: string;
    workspaceName?: string;
  }>;
  /** Ids of cards actually raised; an identical re-ask adds no entry. */
  raisedConsentIds: string[];
  unavailableNotices: Array<{ workspace: string; devices: Array<{ id: string; label: string; lastSeenAt: number | null }> }>;
  availableNotices: Array<{ workspace: string; device: { id: string; label: string } }>;
  deviceFrames: DeviceFrame[];
  /** Non-call frames pushed to a device (the UPDATE a HELLO earns). */
  devicePushes: DevicePush[];
  /** The owner's answer to each card as it is raised. Default: refuse. `hold` leaves the card waiting, so an
   *  identical second ask joins it. */
  consentDecision: 'once' | 'always' | 'deny' | 'hold';
  /** Runs while a workspace's answer to an ask is on its way back to the owner's object, as a revocation can. */
  whileAskAnswers: ((verdict: DeviceConsentVerdict) => Promise<void>) | null;
  answerConsent(answer: 'once' | 'always' | 'deny'): Promise<void>;
  pendingConsents(workspace: string): Array<{ consentId: string }>;
  /** The owner's click, as `resolveDeviceConsent` runs it over RPC. */
  resolveConsent(workspace: string, consentId: string, answer: 'once' | 'always' | 'deny'): Promise<{ ok: boolean }>;
  /** The agents an owner's answer woke, with what it told them and the surface their turn opens on, if it named one. */
  consentWakes: Array<{ workspace: string; actorId: string; text: string; surface: InvocationSurface | null }>;
  /** The binding an owner's `always` leaves, for tests whose subject is not consent: the workspace was granted the
   *  device before the test began. */
  grantDevice(agentName: string, deviceId: string): void;
  /** A device call as an agent makes it: when it parks on a card, the owner's answer wakes the agent, which re-issues
   *  it once. A call that parks with nobody answering stays NOT RUN. */
  deviceCall(...call: Parameters<UserDOInstance['deviceRpc']>): ReturnType<UserDOInstance['deviceRpc']>;
  /** A device socket open, as its connect leaves it: with the served build that connect read. */
  attachDevice(deviceId: string | null): void;
  /** Deliver a HELLO through the real socket handler, unvalidated so unknown fields can be tested.
   *  `deviceId` targets an `attachDaemon` socket; absent, the harness's own. */
  sendDeviceHello(hello: JsonValue, deviceId?: string): Promise<void>;
  /** Another fake daemon bound to one machine, with its own socket and frame log; `close()`
   *  runs the real `webSocketClose`. */
  attachDaemon(deviceId: string): FakeDaemon;
  /** Sockets accepted through the UserDO's upgrade path, with what it wrote to each. `drop`
   *  closes one from the far end: the hub refuses a second claimant while a socket is live. */
  acceptedSockets: AcceptedSocket[];
  /** Join device responder fibers before inspecting asynchronous effects. */
  joinFibers(): Promise<void>;
  close(): void;
}

/** What a current daemon reports on connect, every field it sends: a sandbox it proved and where agent homes live. */
export const CAPABLE_HELLO = {
  type: 'HELLO',
  protocolVersion: DEVICE_PROTOCOL_VERSION,
  features: [...DEVICE_FEATURES],
  os: 'linux',
  arch: 'x64',
  hostname: 'studio',
  root: '/home/ashish/project',
  home: '/home/ashish',
  updateCheck: true,
  runtime: 'Bun 1.4.2',
  agentRoot: '/home/ashish/.kinu/agents',
  sandbox: { capability: 'sandboxed', reason: null, gpu: [] },
  desktop: { state: 'none' },
} satisfies JsonValue;

export const TEST_CREDENTIAL_ENCRYPTION_KEY = 'test-credential-encryption-key-0123456789';

export const TEST_USER_ENV = { CREDENTIAL_ENCRYPTION_KEY: TEST_CREDENTIAL_ENCRYPTION_KEY };

export function testOwner(): Promise<UserCaller> {
  return ownerCaller(TEST_USER_ENV);
}

export interface TestUserDOOptions {
  /** The platform gateway the account's own model calls reach (an import's reading); absent, none is bound. */
  aiGateway?: StubbedAiBinding;
  /** The accounts this one writes to by id, as `env.UserDO` resolves them: a share's recipients. */
  accounts?: (userId: string) => ShareCardRecipient;
  /** Without a connected device every device call short-circuits before the consent path. */
  connectedDeviceId?: string;
  /** Build stamp and CLI checksums served via `ASSETS` under `/downloads/`; absent, the hub pushes no UPDATE. */
  servedBuild?: { version: string; checksums?: Record<string, string>; signature?: string };
  /** Answer device RPC frames like the daemon; a returned promise answers later, so one frame
   *  can be held open across another. `say` sends a frame first, as the daemon sends live output. */
  deviceResponder?: (frame: DeviceFrame, say: (frame: JsonValue) => Promise<void>) => JsonValue | Promise<JsonValue>;
  credentialEncryptionKey?: string;
  /** Lets a stored Cloudflare login renew; absent, its refresh fails for want of a client. */
  cloudflareOAuthClientId?: string;
  cloudflareOAuthClientSecret?: string;
  durableObjectId?: string;
  /** In-memory Mossaic per tenant id; absent, the Drive is unbound. */
  drive?: (tenant: string) => MossaicVfs | null;
  destroyWorkspaceError?: string;
  /** Whether a destroy that failed with `destroyWorkspaceError` had wiped the workspace first, as the Agents SDK's
   *  destroy does before its activation's end cuts the answer; by default only a `destroyed` failure had. */
  destroyWorkspaceWiped?: boolean;
  /** Hold workspace teardown open to observe the in-flight destroy window, or route the call to a real workspace object. */
  destroyWorkspaceGate?: (name: string, ownerUserId: string) => Promise<void>;
  /** What the workspace's quiet before its deletion does; nothing when unset. */
  quietWorkspaceGate?: (name: string, ownerUserId: string) => Promise<void>;
  /** Revive over storage a retired DO wrote (eviction). The caller owns the handle; `close` leaves it open. */
  storage?: Database;
  /** How many `connectionsChanged` notices fail before one is answered. */
  connectionsChangedFails?: number;
  /** `oauth-app` preset ids the deployment carries a registered app for (fixed values under `MCP_APP_ENV` keys). */
  mcpAppCredentials?: readonly string[];
  /** How a workspace answers the owner's ask for its first tile; absent, the ask is only recorded. */
  overviewNudge?: (name: string) => Promise<void>;
  /** Deliver a minted identity to a real workspace, or hold its RPC before delivery. */
  installWorkspaceCapability?: (name: string, token: string) => Promise<void>;
  /** Notify an open workspace roster; its answer says whether the page is still watching. */
  deviceRosterMoved?: (name: string) => Promise<boolean>;
  /** The slate-picture bucket; absent, a teardown has no pictures to delete. */
  slatePictures?: PictureBucket;
  /** Whether the deployment keeps mail (its MAIL_BUCKET); absent, a teardown has no boxes to retire. `refuses-once`: its
   *  Mailbox refuses the first retirement asked of it, as one cut by a restart does. */
  mailBucket?: true | 'refuses-once';
  /** The deployment's eval identity, whose accounts lease their `eval-` workspaces; absent, no account is an eval's. */
  devUserEmail?: string;
  /** The deployment's vars that decide who is limited and whose account runs Workers AI; absent, none is set. */
  vars?: Pick<TestUserEnvironment, 'ACCOUNT_LIMITS' | 'WORKERS_AI_VIA_BINDING' | 'CONTROL_PLANE_ADMINS'>;
  /** The control plane the account's index feed reaches; absent, the deployment has none and the registry feeds nothing. */
  controlPlane?: IndexFeedSink;
  /** What a page open's requests reach through the account (account-pages.ts): the deployment's sign-in store, and its
   *  workspaces' claim and hosted routes; absent, the account answers no page. */
  pages?: {
    readonly AUTH_KV: KvStore;
    readonly workspace: (name: string) => Pick<OrchestratorAgent, 'claimOwner' | 'resolveHostedActorRoute'>;
  };
}

/** The control plane's namespace, binding `sink` for every name; none when there is no sink. */
function controlPlaneNamespace(sink: IndexFeedSink | undefined, deleted: string[]): TestUserEnvironment['ControlPlaneDO'] {
  if (sink === undefined) return undefined;

  const forgetUser: ControlPlaneDO['forgetUser'] = async (_caller, person) => {
    deleted.push(`control-plane:${person.userId}`);

    return { feedback: 0 };
  };

  return { idFromName: (name: string) => name, get: () => ({ ...sink, forgetUser }) };
}

export interface FakeDaemon {
  readonly deviceId: string;
  readonly frames: DeviceFrame[];
  close(): Promise<void>;
}

export interface DeviceFrame {
  id: string;
  method: string;
  params: JsonValue[];
  /** Set for `attachDaemon` sockets; absent on the harness's own socket. */
  device?: string;
  /** The id the hub stamped on the frame. */
  deviceId?: string;
  /** The proven workspace the hub stamped on the frame, which the daemon keys a workspace's terminal sessions on. */
  workspace?: string;
  /** Sandbox frame the daemon enforces; rides beside id/method/params because `DeviceTunnel` spreads `extra`. */
  sandbox?: JsonValue;
  /** The checkpoint hint the daemon snapshots under, on a mutating frame. */
  checkpoint?: JsonValue;
  /** The hub asked for the command's output while it runs. */
  output?: boolean;
}

const DeviceFrameSchema = v.object({
  id: v.string(),
  method: v.string(),
  params: v.optional(v.array(JsonValueSchema)),
  sandbox: v.optional(JsonValueSchema),
  checkpoint: v.optional(JsonValueSchema),
  deviceId: v.optional(v.string()),
  workspace: v.optional(v.string()),
  output: v.optional(v.boolean()),
});

const DevicePushSchema = v.looseObject({ type: v.string() });

export interface DevicePush extends v.InferOutput<typeof DevicePushSchema> {
  device: string | null;
}

/** The stamp the deploy publishes for `build`. */
function servedStamp(build: NonNullable<TestUserDOOptions['servedBuild']>): JsonValue {
  return {
    version: build.version, sha: 'sha', builtAt: '2026-09-15T00:00:00Z',
    ...(build.checksums !== undefined && { checksums: build.checksums }),
    ...(build.signature !== undefined && { signature: build.signature }),
  };
}

/** The `ASSETS` binding: build stamp and checksums, else the SPA shell (what an unpublished file returns). */
function servedAsset(pathname: string, build: TestUserDOOptions['servedBuild']): Response {
  if (build && pathname === '/downloads/kinu-version.json') return Response.json(servedStamp(build));

  const checksum = build?.checksums?.[pathname.replace(/\.sha256$/, '')];

  if (build && pathname.endsWith('.sha256') && checksum !== undefined) {
    return new Response(`${checksum}  ${pathname.slice('/downloads/'.length, -'.sha256'.length)}\n`);
  }

  return new Response('<!doctype html><html lang="en"><head><title>Kinu</title></head><body></body></html>', { status: 200, headers: { 'content-type': 'text/html' } });
}

interface TestUserEnvironment {
  UserDO?: { idFromName(name: string): string; get(id: string): ShareCardRecipient | Pick<UserDOInstance, 'builtinRemoveAccount'> | UserDOInstance };
  ControlPlaneDO?: { idFromName(name: string): string; get(id: string): IndexFeedSink & Pick<ControlPlaneDO, 'forgetUser'> };
  MAILBOX: { idFromName(name: string): string; get(id: string): Pick<MailboxDO, 'deleteBox' | 'retireWorkspace' | 'storedBytes'> };
  CREDENTIAL_ENCRYPTION_KEY: string;
  DEV_USER_EMAIL?: string;
  ACCOUNT_LIMITS?: string;
  WORKERS_AI_VIA_BINDING?: string;
  CONTROL_PLANE_ADMINS?: string;
  AI_GATEWAY_URL?: string;
  AI?: WorkersAIBinding;
  SLATE_PICTURES?: PictureBucket;
  /** Only whether it is bound is read here: the Mailbox keeps the bytes. */
  MAIL_BUCKET?: object;
  CLI_PUBLIC_ORIGIN?: string;
  ASSETS?: { fetch(input: Request): Promise<Response> };
  AUTH_KV?: KvStore;
  CLOUDFLARE_OAUTH_CLIENT_ID?: string;
  MCP_GITHUB_CLIENT_ID?: string;
  MCP_GITHUB_CLIENT_SECRET?: string;
  MCP_GOOGLE_CLIENT_ID?: string;
  MCP_GOOGLE_CLIENT_SECRET?: string;
  OrchestratorAgent: {
    idFromName(name: string): string;
    get(name: string): Pick<OrchestratorAgent, 'claimOwner' | 'resolveHostedActorRoute'> & {
      destroyAgent(ownerUserId: string): Promise<void>;
      installWorkspaceCapability(token: string): Promise<{ readonly ok: true }>;
      getWorkspaceCapabilityHash(): Promise<string | null>;
      askDeviceConsent(request: DeviceConsentRequest): Promise<DeviceConsentVerdict>;
      announceDeviceUnavailable(devices: Array<{ id: string; label: string; lastSeenAt: number | null }>): Promise<{ ok: boolean }>;
      announceDeviceAvailable(device: { id: string; label: string }): Promise<{ ok: boolean }>;
      closeRevokedCliSockets(generation: number): Promise<{ closed: number }>;
      closeRevokedSessionSockets(tokenHash: string): Promise<{ closed: number }>;
      requestOverviewPush(): Promise<void>;
      devicesMoved(): Promise<{ watching: boolean }>;
      secretsMoved(): Promise<void>;
      githubPushGone(): Promise<number>;
      githubPushBack(): Promise<number>;
    };
  };
}

export interface AcceptedSocket {
  readonly sent: string[];
  /** What the object sent as binary messages, each copied as it went: a screen's bytes (1014-t), a pane's output. */
  readonly binary: Uint8Array[];
  /** The code and reason the object closed it with; null while it has not. */
  closed(): { readonly code: number | undefined; readonly reason: string | undefined } | null;
  drop(): void;
  readonly ws: WebSocket;
  forward(far: (data: string) => void): void;
  /** Where the object's close of this socket goes: a bridge closes its real far end with the same code. */
  forwardClose(far: (code: number | undefined, reason: string | undefined) => void): void;
}

/**
 * workerd hands a DO a socket pair; bun has none. Reinstalled per harness because other suites
 * replace the global `WebSocketPair`; each harness reads only sockets accepted after it was built.
 */
const ACCEPTED_SOCKETS: AcceptedSocket[] = [];

/** Workspace object storages keyed on the harness database, so a revived harness meets the same consent stores. */
const CONSENT_STORES = new WeakMap<Database, Map<string, DeviceConsentStore>>();

function installRecordingSocketPair(): void {
  Object.defineProperty(globalThis, 'WebSocketPair', {
    configurable: true,
    writable: true,
    value: class {
      readonly 0: unknown;
      readonly 1: unknown;
      constructor() {
        const sent: string[] = [];
        const binary: Uint8Array[] = [];
        let closedWith: { code: number | undefined; reason: string | undefined } | null = null;
        let attachment: JsonValue = null;
        let far: ((data: string) => void) | null = null;
        let farClose: ((code: number | undefined, reason: string | undefined) => void) | null = null;

        const server = {
          readyState: 1,
          send: (data: string | ArrayBuffer | ArrayBufferView) => {
            if (typeof data !== 'string') {
              binary.push(data instanceof ArrayBuffer ? new Uint8Array(data.slice(0)) : new Uint8Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)));

              return;
            }

            sent.push(data);
            far?.(data);
          },
          close: (code?: number, reason?: string) => {
            const first = closedWith === null;

            server.readyState = 3;
            closedWith ??= { code, reason };

            if (first) farClose?.(code, reason);
          },
          serializeAttachment: (value: JsonValue) => { attachment = value; },
          deserializeAttachment: () => attachment,
        };

        // Delegates to `server` so `drop` is visible through it; the UserDO reads only
        // send, close, readyState and the attachment members.
        const ws: WebSocket = Object.create(server);
        ACCEPTED_SOCKETS.push({
          sent, binary, closed: () => closedWith, drop: () => { server.readyState = 3; }, ws, forward: (to) => { far = to; }, forwardClose: (to) => { farClose = to; },
        });
        this[0] = { readyState: 1 };
        this[1] = server;
      }
    },
  });
}

export function createTestUserDO(options: TestUserDOOptions = {}): TestUserDO {
  installRecordingSocketPair();
  const db = options.storage ?? new Database(':memory:');
  const sql = sqlExec(db);
  const installed = new Map<string, string>();
  const destroyedWorkspaces: string[] = [];
  const mailRetired: string[] = [];
  let refusedRetirement = false;
  /** Workspaces whose storage a destroy wiped, whatever its call answered. */
  const wipedWorkspaces = new Set<string>();
  const destroyReads: string[] = [];
  const accountDeleted: string[] = [];
  const accountOf = options.accounts;

  const directory: Pick<UserDOInstance, 'builtinRemoveAccount'> = {
    builtinRemoveAccount: async (_caller, person) => { accountDeleted.push(`sign-in:${person.userId}`); },
  };

  const aborts = new AwaitedList<string>();
  const aborted = aborts.items;
  const revokedSocketPushes: string[] = [];
  const revokedSessionPushes: string[] = [];
  const connectionsChanged: string[] = [];
  // The first of these notices a workspace is sent fail, as an unreachable one's do.
  let refusedNotices = options.connectionsChangedFails ?? 0;
  const overviewNudges: string[] = [];
  const secretsMoved: string[] = [];
  const githubPush: string[] = [];
  const consentPrompts: TestUserDO['consentPrompts'] = [];
  const raisedConsentIds: TestUserDO['raisedConsentIds'] = [];
  const unavailableNotices: TestUserDO['unavailableNotices'] = [];
  const availableNotices: TestUserDO['availableNotices'] = [];
  const deviceFrames: DeviceFrame[] = [];
  const devicePushes: DevicePush[] = [];

  const recordPush = (data: string, device: string | null): boolean => {
    const push = v.safeParse(DevicePushSchema, JSON.parse(data));

    if (!push.success) return false;
    devicePushes.push({ ...push.output, device });

    return true;
  };

  /** Late-bound: the socket answers through the object that owns it. */
  interface DOHub { current: UserDOInstance | null }

  const hub: DOHub = { current: null };

  let attached = options.connectedDeviceId ?? null;
  let socketAttachment: JsonValue = { protocolVersion: DEVICE_PROTOCOL_VERSION, features: [...DEVICE_FEATURES] };

  function daemonSocket(input: {
    readonly device: () => string | null;
    readonly readAttachment: () => JsonValue;
    readonly writeAttachment: (value: JsonValue) => void;
    readonly record: (call: DeviceFrame) => void;
  }) {
    const body = {
      readyState: 1,
      deserializeAttachment: input.readAttachment,
      serializeAttachment: input.writeAttachment,
      send: (data: string) => {
        if (recordPush(data, input.device())) return;
        const frame = v.safeParse(DeviceFrameSchema, JSON.parse(data));

        if (!frame.success) return;
        const call: DeviceFrame = { ...frame.output, params: frame.output.params ?? [] };

        input.record(call);
        const responder = options.deviceResponder;
        const owner = hub.current;

        if (!responder || !owner) return;

        // The daemon answers a throwing method with an error frame. Tests join the
        // harness fiber before inspecting a delayed answer's effects.
        return owner.runFiber('test:device-responder', async () => {
          try {
            const result = await responder(call, (said) => owner.webSocketMessage(ws, JSON.stringify(said)));
            await owner.webSocketMessage(ws, JSON.stringify({ id: call.id, result }));
          } catch (cause) {
            await owner.webSocketMessage(ws, JSON.stringify({
              id: call.id, error: daemonError({ cause }),
            }));
          }
        });
      },
      close: () => { body.readyState = 3; },
    };

    // Hibernatable sockets are workerd-only; the double rides the prototype like helpers/jsrpc-stub.ts.
    const ws: WebSocket = Object.create(body);

    return { ws, body };
  }

  const { ws: socket, body: socketBody } = daemonSocket({
    device: () => attached,
    readAttachment: () => isJsonObject(socketAttachment) ? { ...socketAttachment, device: attached } : { device: attached },
    writeAttachment: (value) => { socketAttachment = value; },
    record: (call) => { deviceFrames.push(call); },
  });

  let consentDecision: TestUserDO['consentDecision'] = 'deny';
  let whileAskAnswers: TestUserDO['whileAskAnswers'] = null;
  // The owner's answers given at the card, until the call they answer re-issues.
  const answering: Array<Promise<boolean>> = [];
  const consentWakes: TestUserDO['consentWakes'] = [];

  /** One registry per agent name, as at runtime: the real `DeviceConsentRegistry` decides whether an
   *  identical re-ask joins the existing card. `hold` leaves a card waiting. */
  const registries = new Map<string, DeviceConsentRegistry>();
  let mintedConsents = 0;

  /** Consent stores per workspace name, keyed on this object store's lifetime so a revived UserDO meets them. */
  const consentStores = CONSENT_STORES.get(db) ?? new Map<string, DeviceConsentStore>();
  CONSENT_STORES.set(db, consentStores);

  const storeFor = (name: string): DeviceConsentStore => {
    const existing = consentStores.get(name);

    if (existing) return existing;

    const storage = new Database(':memory:');
    // The workspace's own actors, which an ask's live-agent read joins: the harness's asks name none of them.
    initWorkspaceActorTable(makeExecRaw(storage));
    initOwnerRequestsTable(makeExecRaw(storage));
    const store = new DeviceConsentStore(makeSql(storage));
    consentStores.set(name, store);

    return store;
  };

  const registryFor = (name: string): DeviceConsentRegistry => {
    const existing = registries.get(name);

    if (existing) return existing;

    const registry: DeviceConsentRegistry = new DeviceConsentRegistry({
      store: storeFor(name),
      newId: () => `cons-${++mintedConsents}`,
      wake: (actorId, signal) => Effect.sync(() => {
        const surface = v.safeParse(InvocationSurfaceSchema, signal.metadata?.[RESUMED_SURFACE]);

        consentWakes.push({ workspace: name, actorId, text: signal.text, surface: surface.success ? surface.output : null });
      }),
      announce: (notice) => {
        if (notice.kind !== 'raised') return;
        const consent = notice.consent;
        raisedConsentIds.push(consent.consentId);

        const prompt: TestUserDO['consentPrompts'][number] = {
          workspace: name,
          method: consent.method,
          command: consent.command,
        };

        if (consent.workspaceName) prompt.workspaceName = consent.workspaceName;
        consentPrompts.push(prompt);

        if (consentDecision !== 'hold') answering.push(registry.resolve(consent.consentId, consentDecision));
      },
    });

    registries.set(name, registry);

    return registry;
  };

  const acceptedFrom = ACCEPTED_SOCKETS.length;
  const live: Array<{ ws: typeof socket; tags: string[] }> = [];
  const daemons: Array<{ deviceId: string; ws: WebSocket; frames: DeviceFrame[] }> = [];

  /** A socket's tags as the platform reports them; attachment-bound fakes imply the device tag. */
  const tagsOf = (ws: WebSocket): string[] => {
    const accepted = live.find((entry) => entry.ws === ws);

    if (accepted) return accepted.tags;

    // Every device socket's one tag (device-hub.ts).
    return deviceIdFromSocket(ws) === null ? [] : ['device'];
  };

  const kv = kvOf(db);

  const retained: Promise<unknown>[] = [];

  const ctx = {
    // Sealed values are bound to the DO id; fixed so a DB written in one test opens in another.
    id: {
      name: options.durableObjectId ?? 'test-user-do',
      toString: () => options.durableObjectId ?? 'test-user-do',
    },
    // Real, not a passthrough: `userMcp_add` claims a name inside one
    // `transactionSync`; a fake makes that claim torn.
    storage: {
      sql,
      kv: {
        get: (key: string): JsonValue | undefined => kv.get(key),
        put: (key: string, value: JsonValue): void => { kv.set(key, value); },
        delete: (key: string): boolean => kv.delete(key),
      },
      transactionSync: <T,>(closure: () => T): T => db.transaction(closure)(),
      // The asynchronous face of the same pairs, where the SDK's OAuth provider keeps an MCP server's login.
      get: async (key: string): Promise<JsonValue | undefined> => kv.get(key),
      put: async (key: string, value: JsonValue): Promise<void> => { kv.set(key, value); },
      // One key, or many as the platform's takes them, at most 128 (developers.cloudflare.com/durable-objects/api/
      // sqlite-storage-api/#delete): answered with what it deleted, as each answers.
      delete: async (key: string | readonly string[]): Promise<boolean | number> => {
        if (typeof key !== 'string' && key.length > 128) throw new RangeError(`storage.delete takes at most 128 keys; ${key.length} were given`);

        return typeof key === 'string' ? kv.delete(key) : key.filter((each) => kv.delete(each)).length;
      },
      list: async (listing: { prefix: string }): Promise<Map<string, JsonValue>> => new Map([...kv].filter(([key]) => key.startsWith(listing.prefix))),
      // The SDK's `destroy()` runs these before the abort; dropping every table matches `deleteAll`.
      deleteAlarm: async (): Promise<void> => {},
      // The SDK's Lifecycle arms its job queue's alarm; `UserDO.alarm()` runs the due jobs, as the platform's would.
      setAlarm: async (): Promise<void> => {},
      getAlarm: async (): Promise<number | null> => null,
      deleteAll: async (): Promise<void> => {
        // Virtual tables first: dropping an FTS table takes its shadows, and a lone dropped
        // shadow leaves the virtual table undroppable.
        const tables = db.query<{ name: string }, []>(
          `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
           ORDER BY CASE WHEN sql LIKE 'CREATE VIRTUAL%' THEN 0 ELSE 1 END, name`,
        ).all();

        for (const { name } of tables) db.exec(`DROP TABLE IF EXISTS "${name}"`);
        kv.clear();
      },
    },
    abort: (reason: string): void => { aborts.push(reason); },
    // The platform keeps the object alive for it; a test awaits it through `retained`.
    waitUntil: (work: Promise<unknown>): void => { retained.push(work); },
    // The SDK's Lifecycle starts inside it; nothing else runs concurrently in a test.
    blockConcurrencyWhile: <Result,>(fn: () => Promise<Result>): Promise<Result> => fn(),
    // Tag-filtered like the platform.
    getWebSockets: (tag?: string) => {
      const all = [...(attached === null ? [] : [socket]), ...live.map((entry) => entry.ws), ...daemons.map((d) => d.ws)];

      return tag === undefined ? all : all.filter((ws) => tagsOf(ws).includes(tag));
    },
    acceptWebSocket: (ws: typeof socket, tags: string[] = []) => { live.push({ ws, tags }); },
    getTags: tagsOf,
  };

  const env: TestUserEnvironment = {
    CREDENTIAL_ENCRYPTION_KEY: options.credentialEncryptionKey ?? TEST_CREDENTIAL_ENCRYPTION_KEY,
    ...(options.cloudflareOAuthClientId !== undefined && { CLOUDFLARE_OAUTH_CLIENT_ID: options.cloudflareOAuthClientId }),
    ...(options.cloudflareOAuthClientSecret !== undefined && { CLOUDFLARE_OAUTH_CLIENT_SECRET: options.cloudflareOAuthClientSecret }),
    CLI_PUBLIC_ORIGIN: 'https://kinu.example.com',
    ...(options.aiGateway !== undefined && platformGatewayEnv(options.aiGateway)),
    ...(options.devUserEmail !== undefined && { DEV_USER_EMAIL: options.devUserEmail }),
    ...options.vars,
    // The deployment's sign-in directory answers beside the accounts: a deleted account's sign-in is removed there.
    ...(accountOf !== undefined && { UserDO: { idFromName: (name: string) => name, get: (id: string) => (id === BUILTIN_ACCOUNTS_OBJECT ? directory : accountOf(id)) } }),
    // The account's own model calls read its credentials through its own name, as a deployed account's do.
    ...(accountOf === undefined && options.aiGateway !== undefined && { UserDO: { idFromName: (name: string) => name, get: (): UserDOInstance => userDO } }),
    ASSETS: { fetch: async (input: Request) => servedAsset(new URL(input.url).pathname, options.servedBuild) },
    ...(options.pages !== undefined && { AUTH_KV: options.pages.AUTH_KV }),
    SLATE_PICTURES: options.slatePictures,
    ...(options.mailBucket !== undefined && { MAIL_BUCKET: {} }),
    ControlPlaneDO: controlPlaneNamespace(options.controlPlane, accountDeleted),
    // No mail here: the box answers no labels, and its delete is recorded.
    MAILBOX: {
      idFromName: (name: string) => name,
      get: (name: string) => ({
        deleteBox: async () => {
          accountDeleted.push(`mailbox:${name}`);
        },
        storedBytes: async () => 0,
        retireWorkspace: async (workspace: string) => {
          if (options.mailBucket === 'refuses-once' && mailRetired.length === 0 && !refusedRetirement) {
            refusedRetirement = true;
            throw new Error('the Mailbox restarted mid-call');
          }

          mailRetired.push(workspace);

          return [];
        },
      }),
    },
    OrchestratorAgent: {
      idFromName: (name: string) => name,
      get: (name: string) => ({
        claimOwner: async (userId: string) => {
          if (options.pages === undefined) throw new Error(`${name}.claimOwner: the account answers no page in this test`);

          return await options.pages.workspace(name).claimOwner(userId);
        },
        resolveHostedActorRoute: async (target: string) => {
          if (options.pages === undefined) throw new Error(`${name}.resolveHostedActorRoute: the account answers no page in this test`);

          return await options.pages.workspace(name).resolveHostedActorRoute(target);
        },
        async quietForDeletion(ownerUserId: string) {
          await options.quietWorkspaceGate?.(name, ownerUserId);
        },
        async destroyAgent(ownerUserId: string) {
          if (options.destroyWorkspaceGate) await options.destroyWorkspaceGate(name, ownerUserId);

          if (options.destroyWorkspaceError) {
            if (options.destroyWorkspaceWiped ?? options.destroyWorkspaceError === 'destroyed') wipedWorkspaces.add(name);

            throw new Error(options.destroyWorkspaceError);
          }

          wipedWorkspaces.add(name);
          destroyedWorkspaces.push(name);
        },
        // A workspace stands until its destroy wiped it (`storedWorkspace`).
        storedWorkspace: async () => {
          destroyReads.push(name);

          return wipedWorkspaces.has(name) ? 0 : 1;
        },
        async installWorkspaceCapability(token: string) {
          await options.installWorkspaceCapability?.(name, token);
          installed.set(name, token);

          return { ok: true as const };
        },
        async getWorkspaceCapabilityHash() {
          const token = installed.get(name);

          return token ? sha256Hex(token) : null;
        },
        async askDeviceConsent(request: DeviceConsentRequest) {
          const verdict = registryFor(name).ask(request);

          await whileAskAnswers?.(verdict);

          return verdict;
        },
        async announceDeviceUnavailable(devices: TestUserDO['unavailableNotices'][number]['devices']) {
          unavailableNotices.push({ workspace: name, devices });

          return { ok: true };
        },
        async announceDeviceAvailable(device: { id: string; label: string }) {
          availableNotices.push({ workspace: name, device });

          return { ok: true };
        },
        async closeRevokedCliSockets(generation: number) {
          revokedSocketPushes.push(`${name}:${generation}`);

          return { closed: 0 };
        },
        async closeRevokedSessionSockets(tokenHash: string) {
          revokedSessionPushes.push(`${name}:${tokenHash}`);

          return { closed: 0 };
        },
        async connectionsChanged(connected: readonly string[]) {
          if (refusedNotices > 0) {
            refusedNotices -= 1;

            throw new Error(`the workspace ${name} did not answer`);
          }

          connectionsChanged.push(`${name}:${connected.join(',')}`);
        },
        async requestOverviewPush() {
          overviewNudges.push(name);
          await options.overviewNudge?.(name);
        },
        async devicesMoved() {
          return { watching: options.deviceRosterMoved === undefined ? false : await options.deviceRosterMoved(name) };
        },
        async secretsMoved() {
          secretsMoved.push(name);
        },
        async githubPushGone() {
          githubPush.push(`gone:${name}`);

          return 1;
        },
        async githubPushBack() {
          githubPush.push(`back:${name}`);

          return 0;
        },
      }),
    },
  };

  for (const preset of options.mcpAppCredentials ?? []) {
    if (preset === 'github') {
      env.MCP_GITHUB_CLIENT_ID = 'test-github-client-id';
      env.MCP_GITHUB_CLIENT_SECRET = 'test-github-client-secret';
    } else if (preset === 'google') {
      env.MCP_GOOGLE_CLIENT_ID = 'test-google-client-id';
      env.MCP_GOOGLE_CLIENT_SECRET = 'test-google-client-secret';
    }
  }

  const partialContext: Partial<AgentContext> = {};
  Object.assign(partialContext, ctx);
  // SAFETY: the Agent constructor contract stores this locally constructed
  // context, and UserDO only reads its provided id, SQL, and WebSocket members.
  const agentContext = partialContext as AgentContext;
  const partialEnv: Partial<Env> = {};
  Object.assign(partialEnv, env);
  // SAFETY: the UserDO dependency contract reads only the locally constructed
  // credential key and OrchestratorAgent binding in this harness.
  const userEnv = partialEnv as Env;
  const userDO = options.drive === undefined ? new UserDO(agentContext, userEnv) : new DriveHarnessUserDO(agentContext, userEnv, options.drive);
  hub.current = userDO;

  // The harness's sockets skip the connect, which keeps the served build its HELLO is pushed against (the
  // `devices.served_stamp` key in src/user/devices.ts); this does it. A renamed key stops every update push test.
  const connectRead = (): void => {
    if (options.servedBuild === undefined) kv.delete('devices.served_stamp');
    else kv.set('devices.served_stamp', servedStamp(options.servedBuild));
  };

  return {
    userDO, db, sql, installed, destroyedWorkspaces, destroyReads, accountDeleted, mailRetired, aborted, revokedSocketPushes,
    abortRaised: () => aborts.until((reasons) => reasons.length > 0),
    revokedSessionPushes, connectionsChanged, overviewNudges, secretsMoved, githubPush,
    pendingConsents: (workspace) => registryFor(workspace).list(),
    resolveConsent: async (workspace, consentId, answer) => ({ ok: await registryFor(workspace).resolve(consentId, answer) }),
    consentWakes,
    grantDevice: (agentName, deviceId) => {
      db.query(`INSERT INTO device_consent (agent_name, device_id, policy, updated_at) VALUES (?, ?, 'allow', ?)`).run(agentName, deviceId, Date.now());
    },
    deviceCall: async (...call) => {
      // Counted before the call: an answer the harness gives as the card is raised wakes the agent inside the call.
      const wakesBefore = consentWakes.length;

      try {
        return await userDO.deviceRpc(...call);
      } catch (parked) {
        if (!(parked instanceof Error) || !parked.message.startsWith('NOT RUN')) throw parked;
        // The answer, then the agent it woke re-issuing the call: the wake is the only way an agent learns of it, so an
        // agent's call is re-issued only once a wake reached that agent. The owner's own call (no agent) is re-issued
        // as the owner re-clicks it.
        const answered = answering.splice(0);

        if (answered.length === 0) throw parked;
        await Promise.all(answered);
        const asker = call[3]?.actorId;

        if (asker !== undefined && !consentWakes.slice(wakesBefore).some((wake) => wake.actorId === asker)) throw parked;

        return await userDO.deviceRpc(...call);
      }
    },
    consentPrompts, raisedConsentIds, unavailableNotices, availableNotices, deviceFrames, devicePushes,
    get consentDecision() { return consentDecision; },
    set consentDecision(decision) { consentDecision = decision; },
    get whileAskAnswers() { return whileAskAnswers; },
    set whileAskAnswers(run) { whileAskAnswers = run; },
    answerConsent: async (answer) => {
      for (const registry of registries.values()) {
        for (const waiting of registry.list()) await registry.resolve(waiting.consentId, answer);
      }
    },
    sendDeviceHello: (hello, deviceId) => {
      const target = deviceId === undefined ? socket : daemons.find((d) => d.deviceId === deviceId)?.ws;

      if (!target) throw new Error(`no fake daemon is attached for ${deviceId}`);

      // A test names the fields it is about; the rest are a current daemon's.
      const frame = isJsonObject(hello) ? { ...CAPABLE_HELLO, ...hello } : hello;

      return userDO.webSocketMessage(target, JSON.stringify(frame));
    },
    attachDevice: (deviceId) => {
      connectRead();
      attached = deviceId;
      socketBody.readyState = deviceId === null ? 3 : 1;
      socketAttachment = { protocolVersion: DEVICE_PROTOCOL_VERSION, features: [...DEVICE_FEATURES] };
    },
    attachDaemon: (deviceId) => {
      connectRead();
      const frames: DeviceFrame[] = [];
      // Bound to one machine via a fixed attachment. A real attachment, because the hub
      // caches the toolchain probe there; a no-op store would re-probe on every status read.
      let attachment: JsonValue = { device: deviceId, protocolVersion: DEVICE_PROTOCOL_VERSION, features: [...DEVICE_FEATURES] };

      const { ws, body } = daemonSocket({
        device: () => deviceId,
        readAttachment: () => attachment,
        writeAttachment: (value) => { attachment = value; },
        record: (call) => {
          call.device = deviceId;
          frames.push(call);
          deviceFrames.push(call);
        },
      });

      daemons.push({ deviceId, ws, frames });

      return {
        deviceId,
        frames,
        close: async () => {
          body.readyState = 3;
          const at = daemons.findIndex((d) => d.ws === ws);

          if (at !== -1) daemons.splice(at, 1);
          await userDO.webSocketClose(ws, 1000, 'daemon left', true);
        },
      };
    },
    get acceptedSockets() { return ACCEPTED_SOCKETS.slice(acceptedFrom); },
    joinFibers: joinHarnessFibers,
    close: () => { if (!options.storage) db.close(); },
  };
}

/** Register a workspace and provision its capability, as `claimOwnedWorkspace` does. */
export async function provisionTestWorkspace(harness: TestUserDO, name: string, displayName?: string): Promise<string> {
  await harness.userDO.registerWorkspace(await testOwner(), name, displayName ?? name);
  await harness.userDO.ensureWorkspaceCapability(name, null);
  const token = harness.installed.get(name);

  if (!token) throw new Error(`workspace ${name} was not provisioned`);

  return token;
}

/** The entry a register inserted; fails here on any status but `created`. */
export function createdWorkspace(registration: WorkspaceRegistration): WorkspaceEntry {
  if (registration.status !== 'created') {
    throw new Error(`expected registerWorkspace to insert a row, got "${registration.status}"`);
  }

  return registration.entry;
}
