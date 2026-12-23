/**
 * Whose account runs Workers AI (2026-12-23). Until then every account's calls ran on the deployment's binding. A person
 * whose calls did is asked once before any runs on their own Cloudflare account, and only their own page can say yes.
 */
import { expect, test } from 'bun:test';
import { ownerCaller } from '@kinu.run/core';
import { renderThrownChain } from '@kinu.run/core/obs';
import { createTestUserDO, provisionTestWorkspace, TEST_USER_ENV, type TestUserDOOptions } from './helpers/user-do';

const KINU_RUN = { ACCOUNT_LIMITS: '{"computerHoursPerMonth": 0}', WORKERS_AI_VIA_BINDING: 'off', CONTROL_PLANE_ADMINS: 'operator@example.com' };

/** An account, and whether the deployment's binding once ran its Workers AI, as its object then counted. */
async function account(email: string, ran: boolean, vars: NonNullable<TestUserDOOptions['vars']> = KINU_RUN) {
  const user = createTestUserDO({ vars });
  const owner = await ownerCaller(TEST_USER_ENV);

  await user.userDO.ensureProfile(owner, email);

  if (ran) user.db.run("INSERT INTO account_model_usage (day, tokens, steps) VALUES ('2026-12-22', 61000000, 90)");

  const turn = async (workersAi: boolean) => {
    const [asked] = await Promise.allSettled([user.userDO.limits_admitTurn(owner, workersAi)]);

    return asked.status === 'fulfilled' ? 'runs' : renderThrownChain({ cause: asked.reason });
  };

  return { user, owner, turn };
}

test('a person whose Workers AI ran on the deployment is asked once; only their own page answers, and other models never wait', async () => {
  const { user, owner, turn } = await account('person@example.com', true);

  expect(await turn(true)).toContain('your own Cloudflare account');
  expect(await turn(false)).toBe('runs');
  expect((await user.userDO.limits(owner)).asksWorkersAi).toBe(true);

  // An agent of the account cannot say yes to spending for the person.
  const agent = { workspaceToken: await provisionTestWorkspace(user, 'research') };

  await expect(user.userDO.limits_ownWorkersAi(agent)).rejects.toThrow();
  expect(await turn(true)).toContain('your own Cloudflare account');

  await user.userDO.limits_ownWorkersAi(owner);
  expect(await turn(true)).toBe('runs');
  expect((await user.userDO.limits(owner)).asksWorkersAi).toBe(false);
  user.close();
});

test('nobody else is asked: a new account, an operator, or a deployment that pays for its own people', async () => {
  const accounts = await Promise.all([
    account('new@example.com', false),
    account('operator@example.com', true),
    account('person@example.com', true, { ...KINU_RUN, WORKERS_AI_VIA_BINDING: 'on' }),
  ]);

  for (const { user, owner, turn } of accounts) {
    expect(await turn(true)).toBe('runs');
    expect((await user.userDO.limits(owner)).asksWorkersAi).toBe(false);
    user.close();
  }
});
