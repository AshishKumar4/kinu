/**
 * FIRST RUN: a search nobody can pay for says what to connect, and bills no one.
 *
 * THE RULE. A person's web search runs on their own Cloudflare account or their own search key, never on the
 * deployment's (the owner, 2026-12-23: kinu.run is on their own money). This case acts as the `keyless` eval account,
 * the scripted model, the default chain, no key and no Cloudflare login: its agent's search must be refused in words
 * that name where to connect one, and the workspace's spend must hold no search. Both read durable state (`searched.ts`).
 */
import { afterAll, describe, test } from 'vitest';
import type { EvalObservation } from '@kinu.run/test-utils';
import { firstRunCaseId, firstRunCasePlan, type FirstRunDefect, publishFirstRunRecord, runFirstRunCase } from './first-run';
import { unpaidSearchSubgoals } from './searched';

const SUITE = 'First-run · web-search-keyless';

const CASE = firstRunCaseId(import.meta.url);

const DEFECT: FirstRunDefect = {
  found: 'Until 2026-12-23 the deployment paid for the search of every account that had connected nothing.',
  missedBecause: 'who pays is one variable of the deployment (`WORKERS_AI_VIA_BINDING`), which every test sets for itself.',
  provedRedAt: null,
  redDirection: 'RED on a deployment that pays: the search answers, so `told-what-to-connect` is missed, and its call is filed, so '
    + '`nobody-billed` is.',
};

const PLAN = firstRunCasePlan(SUITE, 'keyless', 'keyless');

const liveTest = test.skipIf(PLAN === null);

const observations: EvalObservation[] = [];

afterAll(async () => { await publishFirstRunRecord(SUITE, PLAN?.llm.model, [CASE], observations); });

describe(SUITE, () => {
  liveTest(`MEASURED: ${CASE}`, async () => {
    if (PLAN === null) throw new Error('unreachable: this arm is gated on a resolved plan');

    await runFirstRunCase(PLAN, {
      id: CASE,
      defect: DEFECT,
      modelCalls: 'expected',
      budgetMs: 5 * 60_000,
      genesis: false,
      purpose: 'A terse assistant that uses the tool it is asked to use and reports the result in one line.',
      async run({ session }) {
        return await unpaidSearchSubgoals(session);
      },
    }, observations);
  });
});
