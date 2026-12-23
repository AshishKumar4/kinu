#!/usr/bin/env bun
// Eval tasks, run by hand from this machine against a deployment; every task when none is named:
//   KINU_EVAL_ORIGIN=https://kinu.run KINU_EVAL_WEB_IDENTITY=... KINU_EVAL_TRIALS=1 bun run evals chess coding
// A run spends a real model's turns. Its trial accounts are leased first (evals/src/lease.ts), given the model keys, and
// deleted as it ends, an interrupted run's included. evals/src/config.ts names the models, trials and caps it reads.
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { evalMatrix } from '../src/config';
import { leaseBlock } from '../src/lease';
import { onTrialBlock, teardownSettled, trialAccounts } from '../src/slot';
import { ARMS, resolveEvalTarget } from '../src/target';

const ROOT = join(import.meta.dirname, '../..');

const TASK_FILES = readdirSync(join(ROOT, 'evals/tasks')).filter((name) => name.endsWith('.eval.ts')).sort();

const asked = process.argv.slice(2).map((task) => `${task}.eval.ts`);

const unknown = asked.filter((file) => !TASK_FILES.includes(file));

if (unknown.length > 0) {
  throw new Error(`no eval task is named ${unknown.map((file) => file.replace('.eval.ts', '')).join(', ')}; the tasks are ${TASK_FILES.map((file) => file.replace('.eval.ts', '')).join(', ')}`);
}

const target = resolveEvalTarget(process.env);

const matrix = evalMatrix(process.env, ARMS.map((arm) => arm.id));

let running: Bun.Subprocess | undefined;

let stopped = false;

// The terminal's Ctrl-C reaches the trials too, which record where they stopped. This process stays to delete their accounts.
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    stopped = true;
    running?.kill(signal);
  });
}

/** `argv` run to its end from the repository root, with this terminal. */
async function run(argv: readonly string[], env: Record<string, string> = {}): Promise<number> {
  if (stopped) return 130;
  running = Bun.spawn([process.execPath, ...argv], { cwd: ROOT, env: { ...process.env, ...env }, stdio: ['ignore', 'inherit', 'inherit'] });

  return await running.exited;
}

const lease = await leaseBlock({
  size: trialAccounts(TASK_FILES, { ...matrix, firstSlot: 1 }).length, hosts: [new URL(target.origin).host],
  settled: async ({ account }) => teardownSettled({ ...target, identity: { ...target.identity, account } }),
});

const accounts = trialAccounts(TASK_FILES, { ...matrix, firstSlot: lease.first });

process.exitCode = await onTrialBlock(lease, { targets: accounts.map((account) => ({ ...target, identity: { ...target.identity, account } })) }, async () => {
  const provisioned = await run(['scripts/eval-provider-keys.ts', target.origin, `--accounts=${String(lease.first)}-${String(lease.last)}`]);

  if (provisioned !== 0) return provisioned;

  return run(['--bun', 'vitest', 'run', '--config', 'evals/vitest.config.ts', ...(asked.length === 0 ? TASK_FILES : asked).map((file) => `evals/tasks/${file}`),
    '--reporter=./evals/src/reporter.ts', '--reporter=json'], { KINU_EVAL_FIRST_SLOT: String(lease.first) });
});
