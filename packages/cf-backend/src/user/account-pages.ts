/**
 * A page open's routes as the account's object answers them (front-routes.ts), its own session check, theme and profile
 * read in-process: the landing page for a cookie that no longer holds, the app's page in the account's theme, a
 * workspace's page, which wakes the workspace, the roster socket, and an agent socket's admission. The main Worker
 * answers the account's other pages with the same shell.
 */
import { Hono, type Context } from 'hono';
import { Effect, Result } from 'effect';
import {
  APP_ROUTES, err, extractOrchestratorAgentName, ownerCaller, themeNamed,
  THEME_CONFIG_KEY, serveApp, type ObjectNamespace, type OwnerCapabilityEnv, type ThemeName, type UserCaller,
} from '@kinu.run/core';
import { settle, settleLogged, type KinuError } from '@kinu.run/core/obs';
import { sessionRouteGate } from '../auth/request-gate';
import { crossSiteRejection, sessionGate } from '../auth/session';
import { authenticateCliAgentTicketRequest, type CliAgentTicketEnv } from '../auth/cli-agent-ticket';
import { observeIdentity, observeWorkspaceUse } from '../control-plane/index-feed';
import { addressedWorkspace } from '../api/workspace';
import { claimOwnedWorkspace, workspaceAdmissionOf, type WorkspaceOwnershipEnv } from './workspace-ownership';
import { ROSTER_SOCKET_ROUTE, rosterSocket, type RosterSocketEnv } from './roster-socket';
import { landingRoutes, type LandingEnv } from '../landing-route';
import { appShell, type AgentSocketAdmission } from '../front-routes';
import { familyMount, ownerGate, rawPath, routeError, type FamilyEnv } from '../api/context';
import type { AuthEnv, AuthIdentity } from '../auth/session';
import type { ObserveIdentityEnv } from '../control-plane/index-feed';
import type { OrchestratorAgent } from '../orchestrator';
import type { UserDO } from './user-do';
import { accountNamed } from './workspace-placement';

type AccountShellEnv<Id> = Pick<Env, 'ASSETS' | 'AUTH_KV' | 'PREVIEW_HOST_SUFFIX' | 'PREVIEW_HOST_PORT'> & LandingEnv & OwnerCapabilityEnv & {
  readonly UserDO: ObjectNamespace<Id, Pick<UserDO, 'getConfig'>>;
};

/**
 * Behind sign-in: the page names the theme its account picked, so it paints in it on any device it opens on. The theme is
 * only a look: a read that fails is logged and the page is served as one with no pick, never refused.
 */
export const accountShell = async <Id, E extends FamilyEnv<AccountShellEnv<Id>, { identity: AuthIdentity }>>(c: Context<E>): Promise<Response> => serveApp(c.req.raw, c.env, {
  theme: async () => {
    let theme: ThemeName | null = null;

    await settleLogged('app.theme_read_failed', { doing: "reading the account's theme for its page", otherwise: 'unavailable' }, async () => {
      const account = accountNamed(c.env.UserDO, c.get('identity').userId);

      theme = themeNamed(await account.getConfig(await ownerCaller(c.env), THEME_CONFIG_KEY));
    });

    return theme;
  },
});

export type AccountPagesEnv = AuthEnv<DurableObjectId> & ObserveIdentityEnv<DurableObjectId> & AccountShellEnv<DurableObjectId>
  & RosterSocketEnv<DurableObjectId> & CliAgentTicketEnv<DurableObjectId>
  & WorkspaceOwnershipEnv<DurableObjectId, Pick<OrchestratorAgent, 'claimOwner' | 'resolveHostedActorRoute' | 'openMainIsolate'>>;

interface AccountPagesVariables {
  identity: AuthIdentity;
  owner: UserCaller;
}

type AccountPagesContext = Context<FamilyEnv<AccountPagesEnv, AccountPagesVariables>>;

// A workspace's page wakes its object and main's isolate while the document, the app and its socket are still on the
// way: the socket's claim and its chat's seed then find both loaded. Cold, the object's construction measured 725 ms
// of a 3.2 s load (cmp-kinu-ux1, 2026-10-13), and the seed waited 751 ms on main's isolate (production, 2026-10-30).
// The socket's own claim, so a name the account does not hold wakes nothing; a refusal or failure is the socket's to
// answer, and here is only logged.
async function workspacePage(c: AccountPagesContext): Promise<Response> {
  const workspace = c.req.param('agentId');

  if (workspace !== undefined) {
    c.executionCtx.waitUntil(settleLogged('workspace.page_wake_failed', { doing: "waking a workspace for its page", otherwise: 'unavailable' },
      async () => {
        const claimed = await claimOwnedWorkspace(c.env, c.get('identity').userId, workspace, c.get('identity').workspace);

        if (Result.isSuccess(claimed)) await claimed.success.openMainIsolate();
      }));
  }

  return await accountShell(c);
}

/**
 * An agent socket's gate, asked by the Worker that passes the socket on: a CLI's connect ticket or the browser session,
 * the cross-site rule, then what the account's registry holds of the workspace. The answer is who asks and that
 * admission: the Worker claims the workspace and finds its hosted actor (`front-routes.ts`), since this object may run
 * an ocean from the workspace and the person both (production, 2026-12-29: 160 ms a call). A refusal is its answer too.
 */
function admitAgentSocket(c: AccountPagesContext): Effect.Effect<Response, KinuError> {
  return Effect.gen(function* () {
    const request = c.req.raw;
    const cliAgentTicket = yield* authenticateCliAgentTicketRequest(request, c.env);

    if (cliAgentTicket instanceof Response) return cliAgentTicket;
    // A CLI ticket is its own credential; the cross-site rule still holds over it.
    const identity = cliAgentTicket === null ? yield* sessionGate(request, c.env, addressedWorkspace(request)) : (crossSiteRejection(request) ?? cliAgentTicket.identity);

    if (identity instanceof Response) return identity;
    // After CSRF so cross-site requests never feed the index; workspaces are indexed only once the registry holds them.
    observeIdentity(c.env, identity, { retain: c.executionCtx });
    const name = extractOrchestratorAgentName(c.req.path);

    if (name === null) return err(404, 'Not found');

    const workspace = identity.workspace?.name === name
      ? identity.workspace.admission
      : yield* Effect.promise(async () => workspaceAdmissionOf(c.env, identity.userId, name));

    if (workspace !== null) observeWorkspaceUse(c.env, identity, name, { retain: c.executionCtx });

    const admission: AgentSocketAdmission = {
      userId: identity.userId, sessionTokenHash: identity.sessionTokenHash, cliScopes: identity.cliScopes, cliBearer: identity.cliBearer, workspace,
    };

    return Response.json(admission);
  });
}

/** Registration order is dispatch order. */
export function accountPages() {
  const pages = new Hono<FamilyEnv<AccountPagesEnv, AccountPagesVariables>>({ getPath: rawPath });

  familyMount(pages)(landingRoutes);

  // The trailing wildcard matches the workspace's page itself as well, so one gate covers it and every path under it.
  for (const path of ['/', `${APP_ROUTES.workspace}/*`]) pages.use(path, sessionRouteGate());

  pages.get('/', accountShell);

  pages.get(APP_ROUTES.workspace, workspacePage);

  pages.get(`${APP_ROUTES.workspace}/*`, workspacePage);

  // HEAD is the app shell's once the session holds, as on every `/api` path (api/app.ts).
  pages.get(ROSTER_SOCKET_ROUTE, sessionRouteGate(), async (c, next) => (c.req.method === 'HEAD' ? appShell(c) : next()), ownerGate(), rosterSocket());

  pages.all('/agents/*', (c) => settle(admitAgentSocket(c)));

  pages.onError(routeError);

  return pages;
}
