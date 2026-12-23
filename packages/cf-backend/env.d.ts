// Generated from wrangler.jsonc bindings.
import type { OrchestratorAgent } from "./src/orchestrator";
import type { KinuDevbox } from "./src/kinu-devbox";
import type { UserDO } from "./src/user/user-do";
import type { AppAgentDO } from "./src/app-agent-do";
import type { MonitorDO } from "./src/monitor/monitor-do";
import type { ControlPlaneDO } from "./src/control-plane/control-plane-do";
import type { DeployRunDO } from "./src/deploy/deploy-do";
import type { MailNameDO } from "./src/mail/mailname-do";
import type { MailboxDO } from "./src/mail/mailbox-do";
import type { CliAuthDO } from "./src/cli/auth-do";
import type { CodemodeEgress } from "./src/codemode-egress";
import type { CodemodeLauncher } from "./src/codemode-sandbox";
import type { KinuEgress } from "./src/server";
import type { AgentIsolateTail, AgentWorkspaceRPC } from "./src/agent-facets";
import type { SlateBinding } from "./src/slates/bindings";
import type { PartBinding } from "./src/slates/part-binding";
import type { MossaicShardDO, MossaicUserDO } from "./src/drive/mossaic-objects";
import type { PictureBucket } from "./src/slates/pictures";

// Top-level imports make this a module, so `Env` is declared global explicitly.
declare global {
  interface Env {
    /** Workers AI (in-account, no token). Absent ⇒ `ai-gateway` and the memory embedder report unavailable. */
    AI?: Ai;
    /** Cloudflare Images: fits a chat's images to what a model reads (image-fitter.ts). Absent ⇒ images are shown as attached. */
    IMAGES?: ImagesBinding;
    /** Worker version recorded on builtin-loop turn claims; absent (old deploys, `wrangler dev`) ⇒ unknown. */
    CF_VERSION_METADATA?: { id: string; tag: string; timestamp: string };
    /** R2 store for hosted Nimbus runtimes (runtime-catalog.ts:117 calls `.get()`); absent ⇒ hosted
     *  `python3`/`ruby`/`clang` exit 127. */
    NIMBUS_RUNTIME_CACHE?: R2Bucket;
    /** The digest of the catalog NIMBUS_RUNTIME_CACHE holds (wrangler.jsonc); absent, `nimbus install` refuses. */
    NIMBUS_RUNTIME_CATALOG_SHA256?: string;
    LOADER: WorkerLoader;
    OrchestratorAgent: DurableObjectNamespace<OrchestratorAgent>;
    /** Per-user DO: profile + agent registry + credentials + defaults. */
    UserDO: DurableObjectNamespace<UserDO>;
    /** One app agent's conversation, named by `appAgentKey` (app-agent-do.ts). */
    APP_AGENT: DurableObjectNamespace<AppAgentDO>;
    /** Singleton DO: synthetic monitoring incidents and alert outbox. */
    MonitorDO: DurableObjectNamespace<MonitorDO>;
    /** Singleton admin control-plane index and audit log; reachable only via a capability derived from
     *  CREDENTIAL_ENCRYPTION_KEY (control-plane/admin-caller.ts). */
    ControlPlaneDO: DurableObjectNamespace<ControlPlaneDO>;
    /** Native workspace container owner. */
    KinuDevbox: DurableObjectNamespace<KinuDevbox>;
    /** One guided self-deployment per run (docs/SELF-DEPLOY.md § The Cloudflare door). */
    DeployRunDO: DurableObjectNamespace<DeployRunDO>;
    /** One per address label: the claim, and the one-hop lookup inbound mail makes (mail/mailname-do.ts). */
    MAILNAME: DurableObjectNamespace<MailNameDO>;
    /** One per account: every box it has (mail/mailbox-do.ts). */
    MAILBOX: DurableObjectNamespace<MailboxDO>;
    /** One per CLI sign-in and one per its code, each deleting itself: what a second device approves (cli/auth-do.ts). */
    CliAuthDO: DurableObjectNamespace<CliAuthDO>;
    /** Mossaic Drive tenant objects (SDK-fixed names); optional, the `/shared` mount then states its absence. */
    MOSSAIC_USER?: DurableObjectNamespace<MossaicUserDO>;
    MOSSAIC_SHARD?: DurableObjectNamespace<MossaicShardDO>;
    /** Mossaic signs listing cursors with this inside its DO, so it is a Wrangler secret on this Worker;
     *  without it every Drive listing answers 500 (measured 2026-09-21, `tests/first-run/drive`). */
    JWT_SECRET?: string;
    /** Sessions, OAuth state, CLI sign-in rate limits; all self-expiring, never a source of truth. */
    AUTH_KV: KVNamespace;
    /** Durable workspace payloads; the container reaches them through `DevboxGateway`. */
    BACKUP_BUCKET?: R2Bucket;
    /** Feedback screenshots; absent ⇒ note-only feedback lands and screenshots are refused. */
    FEEDBACK_BUCKET?: R2Bucket;
    /** Worker release artifacts; absent ⇒ downloads answer 404 and self-deploy stops at the artifact. */
    RELEASES_BUCKET?: R2Bucket;
    /** Slate pictures; absent, a tile keeps its placeholder. */
    SLATE_PICTURES?: PictureBucket;
    /** Mail's bytes under mail/<user_id>/ (mail/store.ts). */
    MAIL_BUCKET?: R2Bucket;
    /** Browser Run: the `web` tool's rendered fetches and screenshots, agents' browser sessions, and slate pictures. */
    BROWSER: BrowserRun;
    /** Analytics Engine datasets, optional; user-authored names are digested before indexing. */
    readonly AGENT_METRICS?: AnalyticsEngineDataset;
    readonly FEEDBACK_MARKERS?: AnalyticsEngineDataset;
    readonly CONTROL_PLANE_OPS?: AnalyticsEngineDataset;
    /** Analytics SQL API account (var) and token (secret); either absent ⇒ metrics view unconfigured. */
    CLOUDFLARE_ACCOUNT_ID?: string;
    ANALYTICS_SQL_API_TOKEN?: string;
    /** What this deployment appends to a dataset NAME on the read path: '' in production, `_staging` under `env.staging`. */
    ANALYTICS_DATASET_SUFFIX?: string;
    /** Workers Observability read token (secret) for the monitor's platform-kill signal. */
    KINU_OBS_TOKEN?: string;
    /** Containers-scoped token (secret) a box deletes its dead snapshots with (D65). */
    DEVBOX_REGISTRY_TOKEN?: string;
    AI_GATEWAY_URL: string;
    /** Zone for per-port preview hostnames; empty disables previews. */
    PREVIEW_HOST_SUFFIX: string;
    /** The zone's port when it is not 443; only `vite dev` sets it (vite-preview-zone.ts). */
    PREVIEW_HOST_PORT?: string;
    /** Static assets; needed for SPA fallback under `run_worker_first`. */
    ASSETS: Fetcher;
    /** Google OAuth client settings. Client secret must be a Wrangler secret. */
    GOOGLE_OAUTH_CLIENT_ID?: string;
    GOOGLE_OAUTH_CLIENT_SECRET?: string;
    GOOGLE_OAUTH_SCOPES?: string;
    /** GitHub OAuth client settings. Client secret must be a Wrangler secret. */
    GITHUB_OAUTH_CLIENT_ID?: string;
    GITHUB_OAUTH_CLIENT_SECRET?: string;
    GITHUB_OAUTH_SCOPES?: string;
    /** The OAuth app for the GitHub `oauth-app` MCP preset (secrets); absent ⇒ token fallback. */
    MCP_GITHUB_CLIENT_ID?: string;
    MCP_GITHUB_CLIENT_SECRET?: string;
    /** The Google client for the Google connection (secrets); absent ⇒ not offered. */
    MCP_GOOGLE_CLIENT_ID?: string;
    MCP_GOOGLE_CLIENT_SECRET?: string;
    /** Root user-plane secret: seals credentials and derives the owner capability; without it no
     *  signed-in user can be served. Generate with `openssl rand -base64 32`. */
    CREDENTIAL_ENCRYPTION_KEY?: string;
    /** One-time first-owner link digest, expiry and email; absent leaves manual setup or sign-in. */
    KINU_FIRST_OWNER_LINK?: string;
    /** Retired keys for reading only during rotation (user/credential-envelope.ts). */
    /** Signs webhook delivery URLs (secret); without it creation answers 503 and URLs 404. Rotation
     *  revokes every URL (events/webhook-route.ts). */
    WEBHOOK_ROUTE_SECRET?: string;
    /** Cloudflare account OAuth client settings. Client secret must be a Wrangler secret. */
    CLOUDFLARE_OAUTH_CLIENT_ID?: string;
    /** Comma-separated provider ids /login must offer (`cloudflare`, `google`, `github`); empty on staging. */
    SIGN_IN_PROVIDERS: string;
    CLOUDFLARE_OAUTH_CLIENT_SECRET?: string;
    CLOUDFLARE_OAUTH_SCOPES?: string;
    CLOUDFLARE_OAUTH_TOKEN_AUTH_METHOD?: string;
    /** AI Gateway id used with the user's Cloudflare OAuth token for Workers AI. */
    CLOUDFLARE_AI_GATEWAY_ID?: string;
    /** Public PKCE client for the self-deploy door (a var: no secret); absent ⇒ /deploy is not configured. */
    CLOUDFLARE_DEPLOY_CLIENT_ID?: string;
    /** This deployment's self-deploy record (JSON); absent ⇒ `/updates` offers nothing. */
    KINU_DEPLOYMENT_RECORD?: string;
    /** This deployment's own Cloudflare refresh token, so updates are pulls; absent ⇒ install nothing. */
    KINU_SELF_DEPLOY_REFRESH_TOKEN?: string;
    /** Mail on a subdomain: the zone its domain sits in, where each address routes by a rule; empty on an apex. */
    KINU_MAIL_ZONE?: string;
    /** Mail on a subdomain: the token that may edit that zone's routing rules, minted by the deploy run. */
    KINU_MAIL_ROUTING_TOKEN?: string;
    /** AI Gateway Read on its own account, minted by every self-deploy (core deploy/credits-token.ts). */
    KINU_AI_CREDITS_TOKEN?: string;
    /** The one identity usable without OAuth; off localhost it also needs `DEV_IDENTITY_SECRET`. */
    DEV_USER_EMAIL?: string;
    /** `on`: this deployment pays for its people's models and searches, on its `AI` binding (core `deploymentPays`). */
    WORKERS_AI_VIA_BINDING?: string;
    /** Presented in core's `DEV_IDENTITY_HEADER` to act as `DEV_USER_EMAIL` off localhost. */
    DEV_IDENTITY_SECRET?: string;
    /** Email Sending (`send_email`); optional, outbound email skips without it. */
    EMAIL?: SendEmail;
    /** The mail domain every address sits on; needs Email Routing's catch-all and Email Sending (docs/MAIL.md §5). */
    EMAIL_DOMAIN?: string;
    /** Origin for unauthenticated CLI install/auth endpoints and synthetic monitoring. */
    CLI_PUBLIC_ORIGIN?: string;
    OPS_ALERT_EMAIL?: string;
    /** CLI approval origin; in production the app origin, so the browser session is used. */
    CLI_APPROVAL_ORIGIN?: string;
    /** Admin email allowlist (a var, auditable); unset ⇒ control plane unreachable; `dev` identities are
     *  refused. Inner half of the gate with `CONTROL_PLANE_ACCESS_*`. */
    CONTROL_PLANE_ADMINS?: string;
    /** `operators` (the default): only CONTROL_PLANE_ADMINS may claim a mail address; `everyone`: any account may. */
    MAIL_ACCOUNTS?: string;
    /** The deployment's own addresses, JSON `{ "privacy": "<username>" }`: each delivered to that account's own box,
     *  and no one's to claim (docs/MAIL.md §1). */
    MAIL_ALIASES?: string;
    /** The free tier's numbers, JSON overriding any of core's `DEFAULT_FREE_TIER` (limits/policy.ts), `{}` its
     *  defaults; unset, no free tier and nobody bounded. A free account is bounded by it; an operator, an invited or an
     *  eval account is not. */
    ACCOUNT_LIMITS?: string;
    /** Cloudflare Access org for `/control*`: JWKS origin and pinned `iss`, else any org is a valid signer.
     *  Unset ⇒ 404 to everyone; `scripts/infra-verify.ts` requires it (control-plane/access-gate.ts). */
    CONTROL_PLANE_ACCESS_TEAM_DOMAIN?: string;
    /** Access application AUD, pinned as `aud`: same-org tokens for other apps share signing keys. Unset ⇒ 404. */
    CONTROL_PLANE_ACCESS_AUD?: string;
  }

  namespace Cloudflare {
    /** `enable_ctx_exports` loopback types; only read entrypoints, to avoid a recursive DO type. */
    interface GlobalProps {
      mainModule: {
        AgentIsolateTail: typeof AgentIsolateTail;
        AgentWorkspaceRPC: typeof AgentWorkspaceRPC;
        CodemodeEgress: typeof CodemodeEgress;
        CodemodeLauncher: typeof CodemodeLauncher;
        KinuEgress: typeof KinuEgress;
        SlateBinding: typeof SlateBinding;
        PartBinding: typeof PartBinding;
        default: ExportedHandler<Env>;
      };
    }
  }
}

export {};
