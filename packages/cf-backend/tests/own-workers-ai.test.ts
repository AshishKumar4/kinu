/**
 * Whose account runs Workers AI (2026-12-23). Until then every account's calls ran on the deployment's binding. A person
 * whose calls did is asked once before any runs on their own Cloudflare account, and only their own page can say yes. Its
 * first release asked as a chat turn began, and a background call reached a person's account unasked: what is asked here
 * is the account itself, for the login every call signs with.
 */
import { afterEach, expect, test } from 'bun:test';
import { generateText } from 'ai';
import { CLOUDFLARE_OAUTH_CRED_KEY, DEFAULT_WORKERS_AI_MODEL_SPEC, ownerCaller, refusedFor } from '@kinu.run/core';
import { renderThrownChain } from '@kinu.run/core/obs';
import { answerChat, holdFetch, OK_CHAT_ANSWER } from '@kinu.run/test-utils';
import { createAgentProviderRegistry, decisionRunOf, userCredentials } from '../src/providers/agent-registry';
import { createTestUserDO, provisionTestWorkspace, TEST_USER_ENV, type TestUserDOOptions } from './helpers/user-do';

const KINU_RUN = { ACCOUNT_LIMITS: '{"computerHoursPerMonth": 0}', WORKERS_AI_VIA_BINDING: 'off', CONTROL_PLANE_ADMINS: 'operator@example.com' };

const network = holdFetch();

afterEach(network.restore);

/** An account signed in with Cloudflare, and whether the deployment's binding once ran its Workers AI, as its object then
 *  counted. `calls` holds each request that reached its Cloudflare account to run a model. */
async function account(email: string, ran: boolean, vars: NonNullable<TestUserDOOptions['vars']> = KINU_RUN) {
  const user = createTestUserDO({ vars });
  const owner = await ownerCaller(TEST_USER_ENV);
  const calls: string[] = [];

  network.stub(async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);

    // The sign-in lists the account's gateways as it is kept.
    if (url.includes('/ai-gateway/')) return Response.json({ success: true, result: [] });
    calls.push(url);

    return url.includes('/run/') ? Response.json({ result: { response: 'ok' }, success: true }) : answerChat(OK_CHAT_ANSWER, init);
  });

  await user.userDO.ensureProfile(owner, email);
  await user.userDO.setCredential(owner, CLOUDFLARE_OAUTH_CRED_KEY, {
    kind: 'oauth', accessToken: 'cf-access', refreshToken: 'cf-refresh', expiresAt: Date.now() + 3_600_000,
    metadata: { accountId: 'aaa111aaa111aaa111aaa111aaa111aa', accounts: [{ id: 'aaa111aaa111aaa111aaa111aaa111aa', name: 'Personal' }] },
  });

  if (ran) user.db.run("INSERT INTO account_model_usage (day, tokens, steps) VALUES ('2026-12-22', 61000000, 90)");

  const agent = { workspaceToken: await provisionTestWorkspace(user, 'research') };
  const providers = { env: { WORKERS_AI_VIA_BINDING: vars.WORKERS_AI_VIA_BINDING }, userDO: userCredentials(() => user.userDO, agent) };

  /** What an agent's call answers: `ok`, or its refusal. */
  const said = async (call: Promise<unknown>) => {
    const [answer] = await Promise.allSettled([call]);

    return answer.status === 'fulfilled' ? 'ok' : renderThrownChain({ cause: answer.reason });
  };

  return {
    user, owner, agent, calls,
    model: async () => await said(generateText({
      model: createAgentProviderRegistry(providers).resolveModel(DEFAULT_WORKERS_AI_MODEL_SPEC, { sessionAffinity: 's', workspaceAffinity: 'w' }),
      prompt: 'hi', maxRetries: 0,
    })),
    decision: async () => await said(decisionRunOf(providers)('@cf/cloudflare/clef', { prompt: 'hi' })),
    listed: async () => {
      const { registry, deps } = createAgentProviderRegistry(providers);

      return await registry.get('workers-ai')?.isAvailable(deps);
    },
  };
}

test('no call of an agent reaches the person\'s Cloudflare account before they say yes, and only their own page says it', async () => {
  const { user, owner, agent, calls, model, decision, listed } = await account('person@example.com', true);

  expect(refusedFor(await model())).toBe('own_workers_ai');
  expect(refusedFor(await decision())).toBe('own_workers_ai');
  expect(calls).toEqual([]);
  // Asked, not absent: the menu still offers Workers AI, so a tier set to it asks rather than moving to another model.
  expect(await listed()).toBe(true);
  expect((await user.userDO.limits(owner)).asksWorkersAi).toBe(true);

  await expect(user.userDO.limits_ownWorkersAi(agent)).rejects.toThrow();
  expect(refusedFor(await model())).toBe('own_workers_ai');

  await user.userDO.limits_ownWorkersAi(owner);
  expect(await model()).toBe('ok');
  expect(calls).toHaveLength(1);
  expect((await user.userDO.limits(owner)).asksWorkersAi).toBe(false);
  user.close();
});

test('a new account and an operator are not asked', async () => {
  for (const [email, ran] of [['new@example.com', false], ['operator@example.com', true]] as const) {
    const { user, owner, model } = await account(email, ran);

    expect(await model()).toBe('ok');
    expect((await user.userDO.limits(owner)).asksWorkersAi).toBe(false);
    user.close();
  }
});
