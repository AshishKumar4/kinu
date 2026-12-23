// By hand: every `eval-` workspace on the eval account that no run still marks live is deleted (`evals/src/sweep.ts`). A delete the deployment fails is
// printed with its reason and the run goes on; an account that cannot be listed fails the run here, loudly.
//   bun evals/scripts/sweep.ts
import { deleteWorkspace, listWorkspaces } from '../src/workspace-roster';
import { sweepEvalWorkspaces } from '../src/sweep';
import { resolveEvalTarget } from '../src/target';

const target = resolveEvalTarget(process.env);

const swept = await sweepEvalWorkspaces({
  list: () => listWorkspaces(target.origin, target.identity),
  remove: (name) => deleteWorkspace(target.origin, target.identity, name),
  now: Date.now(),
});

console.warn(`[evals] ${target.origin}: deleted ${String(swept.deleted.length)} eval workspace(s) no run still marks live`
  + `${swept.deleted.length === 0 ? '' : ` (${swept.deleted.join(', ')})`}; ${String(swept.live.length)} marked live`);

for (const { name, reason } of swept.failed) console.warn(`[evals] ${target.origin}: ${name} is left behind, its delete failed: ${reason}`);
