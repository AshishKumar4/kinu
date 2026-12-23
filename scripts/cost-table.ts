#!/usr/bin/env bun
/**
 * The cost table measures exactly the rows a checkout runs.
 *
 * The wave admits a row on its measured figure, and one with none runs alone. A row whose command changed is a new key,
 * so the lane that changes it is the one asked to measure it, at commit.
 *
 * A `live` or `evals` row is the exception: it reads kinu.run or an account, so it has no figure and runs alone.
 */
import { assertMeasured, finding } from './gate-ratchet';
import { COST_TABLE, type CostTable, QUIET_LOAD, readCosts } from './gate-cost';
import { gatesFor, LADDER } from './ladder';

/** What is wrong with `costs` against the rows the ladder declares, one line per fault. */
export function costTableFaults(costs: CostTable, gates = LADDER, measured = gatesFor('ci')): string[] {
  const runs = new Set(gates.map((gate) => gate.run));

  return [
    ...Object.keys(costs.rows).filter((run) => !runs.has(run)).map((run) => `a figure for a row that is no longer a gate: ${run}`),
    ...measured.flatMap((gate) => {
      const cost = costs.rows[gate.run];

      if (cost === undefined) return [`a row with no measured cost: ${gate.run}`];

      return cost.exit === 0 ? [] : [`a figure taken from a run that exited ${String(cost.exit)}: ${gate.run}`];
    }),
  ];
}

if (import.meta.main) {
  const costs = readCosts();
  const faults = costTableFaults(costs);

  const measured = assertMeasured('cost-table', [
    ['LADDER rows', LADDER.length],
    ['measured rows', Object.keys(costs.rows).length],
  ]);

  for (const fault of faults) {
    console.error(finding({
      at: COST_TABLE,
      invariant: 'the cost table measures exactly the rows a checkout runs',
      found: fault,
      silently: 'the wave admits a row against a number nobody took, or runs it alone',
      fix: 'bun scripts/gate-cost-measure.ts --only="<the row\'s command>" on a quiet box, and commit the table; '
        + 'it drops the figures of rows that are no longer gates',
    }));
  }

  const contended = Object.values(costs.rows).filter((cost) => cost.loadAtStart >= QUIET_LOAD).length;

  console.log(`cost-table: ${faults.length === 0 ? 'ok' : `${String(faults.length)} finding(s)`} — ${measured}, `
    + `${String(contended)} figure(s) taken above load ${String(QUIET_LOAD)}`);
  console.log('  blind: whether a figure still describes its row: a command that keeps its text and changes its work keeps its old figure');
  process.exit(faults.length === 0 ? 0 : 1);
}
