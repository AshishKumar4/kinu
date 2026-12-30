/**
  * Kinu's workspace container. The lifecycle lives in `@kinu.run/devbox` in exactly one copy; this
  * adds only the store, the preview zone, the owning workspace's answers, and Kinu's egress plane.
  */

import {
  Devbox, type BoxSize, type DevboxState, type StartAdmission,
  type DesktopColours, type DevboxIncident, type OutboundPolicy,
  type IncidentDisposition, type RestoreClockPhase,
} from "@kinu.run/devbox";
import { getAgentByName } from "agents";
import { settleLogged } from "@kinu.run/core/obs";
import { computerStartAnswer, DEFAULT_THEME, desktopColours, markDocument, ownerCaller, previewHostSuffix, workspaceHostLabel, type ComputerSize, type ThemeName, type UserCaller, type WornTheme } from '@kinu.run/core';
import type { OrchestratorAgent } from "./orchestrator";
import { lifecycleIncident, restoreNotices } from "./sandbox-lifecycle";
import {
  CONTAINER_EVENT_HOST,
  type KinuEgressParams,
} from "./egress/outbound";
import { revealedForJob } from './egress/send-out';
import type { KinuEgress, KinuEvents } from './server';
import { accountNamed } from './user/workspace-placement';


/** The owning workspace's egress configuration, and its name: without it no root agent hears the box's notices. */
const EGRESS_CONFIG_KEY = 'kinu:egress-config';

interface KinuState extends DevboxState {
  readonly exports: DevboxState['exports'] & {
    readonly KinuEgress: (options: { readonly props: KinuEgressParams }) => Pick<Service<KinuEgress>, keyof Fetcher>;
    readonly KinuEvents: (options: { readonly props: KinuEgressParams }) => Pick<Service<KinuEvents>, keyof Fetcher>;
  };
}

/** Type-only, so nothing here reaches orchestrator code at runtime. */
type SandboxRootClient = Pick<OrchestratorAgent, "acceptSandboxLifecycleIncident" | "sandboxStopped" | "sandboxRestore" | "workspaceTitle">;

/** What the box asks its owner's account, as narrow as the egress's vault client: its start, its running time, its stop,
 *  and the theme its desktop wears. */
interface OwnerAccountClient {
  wornTheme(caller: UserCaller): Promise<WornTheme>;
  limits_admitComputerStart(caller: UserCaller, workspace: string, size: ComputerSize): Promise<ComputerSize>;
  limits_computerTick(caller: UserCaller, workspace: string, size: ComputerSize): Promise<void>;
  limits_computerStopped(caller: UserCaller, workspace: string): Promise<void>;
}

export class KinuDevbox extends Devbox<Env> {
  readonly #nativeExports: KinuState['exports'];
  constructor(ctx: KinuState, env: Env) {
    super(ctx, env);
    this.#nativeExports = ctx.exports;
  }
  /**
   * Raw TCP and UDP go straight out (D82): git over SSH, database and mail sockets, DNS, and HTTP or TLS on any port
   * but 80 and 443. HTTP and HTTPS on 80 and 443 still enter `outboundPolicy`'s routes first, so the vault sees those
   * requests and their placeholders.
   */
  enableInternet = true;


  /** A mount records its binding as its bucket, so the name stays what the deployed containers recorded (D47). */
  protected override get store(): string { return 'BACKUP_BUCKET'; }

  /**
   * The workspace's own name, as a host label (D91, D96): read from the workspace at each start and each configure, so a
   * rename names the box at its next one and nothing here keeps a copy. The slug's label where the name is unread.
   */
  protected override async hostname(): Promise<string | undefined> {
    const workspaceName = (await this.ctx.storage.get<KinuEgressParams>(EGRESS_CONFIG_KEY))?.workspaceName;

    if (workspaceName === undefined) return undefined;
    let title: string | null = null;

    await settleLogged('computer.name_unread', { doing: "reading the workspace's name for its computer", otherwise: 'unavailable' }, async () => {
      title = await (await this.#rootAgent())?.workspaceTitle() ?? null;
    }, { workspace: workspaceName });

    return workspaceHostLabel(title, workspaceName);
  }

  /** The deploy this box runs, so a start refused under an older one is asked again (D94). */
  protected override get workerVersion(): string | undefined { return this.env.CF_VERSION_METADATA?.id; }

  /** The logo's own mark, so the desktop follows it when the mark changes. */
  protected override get desktopMark(): string { return markDocument(); }

  /** Its owner's theme, as their other surfaces wear it. A look: one that cannot be read leaves Kinu's own. */
  protected override async desktopColours(): Promise<DesktopColours> {
    let theme: ThemeName = DEFAULT_THEME;

    await settleLogged('computer.theme_unread', { doing: "reading the owner's theme for their computer's desktop", otherwise: 'unavailable' }, async () => {
      const account = await this.#ownerAccount();

      if (account !== null) theme = (await account.owner.wornTheme(account.caller)).theme;
    });

    return desktopColours(theme);
  }

  /** The zone the edge serves, read as the edge reads it; absent turns port publishing off, and exec and files keep
   *  working. */
  protected override get previewHost(): string | undefined {
    return previewHostSuffix(this.env) ?? undefined;
  }

  readonly #restoreNotice = restoreNotices(
    async () => { await (await this.#rootAgent())?.sandboxRestore(await this.restoreStatus()); },
  );

  protected override onRestorePhase(phase: RestoreClockPhase): void {
    this.#restoreNotice(phase);
  }

  /**
   * A start from stopped is the owning workspace's owner's to admit (core limits/): its answer is the size it starts at,
   * or a refusal in its words. Only the limits' own answer refuses; an owner's object that could not be asked does not
   * hold the box down.
   */
  protected override async admitStart(size: BoxSize): Promise<StartAdmission> {
    const limits = await this.#ownerAccount();

    if (limits === null) return { size };
    const { owner, caller, workspace } = limits;

    return await computerStartAnswer(() => owner.limits_admitComputerStart(caller, workspace, size), size);
  }

  /** Each heartbeat the box is seen running counts to its owner's month, told the owner and not the workspace, whose
   *  object a beat would otherwise start once a minute; an uncounted tick is logged, never the beat's. */
  protected override async onRunningTick(size: BoxSize): Promise<void> {
    await settleLogged('computer.tick_unrecorded', { doing: "counting the computer's running time", otherwise: 'unavailable' }, async () => {
      const limits = await this.#ownerAccount();

      await limits?.owner.limits_computerTick(limits.caller, limits.workspace, size);
    });
  }

  override async onStop(): Promise<void> {
    await super.onStop();

    // Its running time stops counting, and its place is free for another of the owner's computers.
    await settleLogged('computer.stop_uncounted', { doing: "telling the owner's limits the computer stopped", otherwise: 'unavailable' }, async () => {
      const limits = await this.#ownerAccount();

      await limits?.owner.limits_computerStopped(limits.caller, limits.workspace);
    });

    await settleLogged("computer.stop_notice_failed", { doing: "telling the workspace its computer stopped", otherwise: "unavailable" }, async () => {
      await (await this.#rootAgent())?.sandboxStopped();
    });
  }

  /** Devbox re-delivers until `queued`. `attempt` is Devbox's delivery count, which an evicted
   *  Worker cannot recount. */
  protected override async onIncident(
    incident: DevboxIncident, attempt: number,
  ): Promise<IncidentDisposition> {
    const root = await this.#rootAgent();

    if (root === null) return 'rejected';
    const result = await root.acceptSandboxLifecycleIncident(lifecycleIncident(incident, attempt));

    return result.status;
  }

  async configureEgress(params: KinuEgressParams): Promise<void> {
    await this.ctx.storage.put(EGRESS_CONFIG_KEY, params);

    await this.reconfigure();
  }

  protected override async outboundPolicy(): Promise<OutboundPolicy> {
    const params = await this.ctx.storage.get<KinuEgressParams>(EGRESS_CONFIG_KEY);

    if (params === undefined) return { routes: {} };

    return {
      routes: { [CONTAINER_EVENT_HOST]: this.#nativeExports.KinuEvents({ props: params }) },
      fallback: this.#nativeExports.KinuEgress({ props: params }),
    };
  }

  /** The values a supervised job its owner started may read, asked at each of its launches (`revealedForJob`). */
  protected override async revealedEnv(): Promise<Readonly<Record<string, string>>> {
    return await revealedForJob(this.env, await this.ctx.storage.get<KinuEgressParams>(EGRESS_CONFIG_KEY));
  }

  /** The owner's account as this box reaches it, by the owner capability its egress already holds (`send-out.ts`), and
   *  the workspace its configuration names; null before the owning workspace configured it. */
  async #ownerAccount(): Promise<{ readonly owner: OwnerAccountClient; readonly caller: UserCaller; readonly workspace: string } | null> {
    const params = await this.ctx.storage.get<KinuEgressParams>(EGRESS_CONFIG_KEY);

    if (params === undefined) return null;
    const owner: OwnerAccountClient = accountNamed(this.env.UserDO, params.ownerUserId);

    return { owner, caller: await ownerCaller(this.env), workspace: params.workspaceName };
  }

  async #rootAgent(): Promise<SandboxRootClient | null> {
    const workspaceName = (await this.ctx.storage.get<KinuEgressParams>(EGRESS_CONFIG_KEY))?.workspaceName;

    if (workspaceName === undefined || this.env.OrchestratorAgent === undefined) return null;

    return await getAgentByName<Env, OrchestratorAgent>(
      this.env.OrchestratorAgent, workspaceName,
    );
  }
}

