// A block of trial accounts is one run's, from its lease to its teardown's end: free only where no run's lock holds it.
// Real locks (flock, in a scratch directory).
import { describe, expect, test } from 'bun:test';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { leaseBlock } from './lease';
import { EVAL_TRIAL_ACCOUNTS } from '@kinu.run/core';
import { scratchDir } from '@kinu.run/test-utils';

const STAGING = 'staging.kinu.run';

/** No account of any block is owed a deletion. */
const free = async (): Promise<boolean> => true;

describe('a lease on trial accounts', () => {
  test('a block another run holds is skipped, and is free again once its lease goes', async () => {
    const dir = scratchDir('trial-leases');
    const first = await leaseBlock({ size: 4, hosts: [STAGING], settled: free, dir });
    const second = await leaseBlock({ size: 4, hosts: [STAGING], settled: free, dir });
    const elsewhere = await leaseBlock({ size: 4, hosts: ['kinu.run'], settled: free, dir });
    const small = await leaseBlock({ size: 1, hosts: [STAGING], settled: free, dir });

    expect([first.first, second.first, elsewhere.first, small.first]).toEqual([1, 5, 1, 9]);
    await first.release();
    const again = await leaseBlock({ size: 4, hosts: [STAGING], settled: free, dir });

    expect(again.first).toBe(1);
    await Promise.all([second, elsewhere, small, again].map(async (lease) => lease.release()));
  });

  // Review of 9412c5d98: Ctrl-C reaches the run's whole process group, the lock's holder too, while the run lives on to
  // delete its block; the lock is the run's until the run itself ends.
  test("a signal to the run's process group leaves its lock held, and the run's own end lets it go", async () => {
    const dir = scratchDir('trial-leases');

    const run = spawn(process.execPath, ['-e', `
      process.on('SIGINT', () => {});
      process.on('SIGTERM', () => { console.log('signalled'); });
      const { leaseBlock } = await import(${JSON.stringify(join(import.meta.dir, 'lease.ts'))});
      const lease = await leaseBlock({ size: 4, hosts: ['${STAGING}'], settled: async () => true, dir: ${JSON.stringify(dir)} });
      console.log('leased ' + lease.first);
      await new Promise(() => {});
    `], { detached: true, stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env } });

    const said = (line: string) => new Promise<void>((heard) => { run.stdout.on('data', (out: Buffer) => { if (out.toString().includes(line)) heard(); }); });

    await said('leased');
    // The group's signals reach every member as they are sent; the run's own handler saying so means its holder has them.
    const signalled = said('signalled');

    process.kill(-(run.pid ?? 0), 'SIGINT');
    process.kill(-(run.pid ?? 0), 'SIGTERM');
    await signalled;
    const during = await leaseBlock({ size: 4, hosts: [STAGING], settled: free, dir });

    run.kill('SIGKILL');
    await new Promise((ended) => { run.on('exit', ended); });

    // The holder ends once it reads its closed stdin: the first block is the next lease's then, whichever attempt that is.
    let after = await leaseBlock({ size: 4, hosts: [STAGING], settled: free, dir });

    for (let attempt = 0; after.first !== 1 && attempt < 500; attempt += 1) {
      await after.release();
      after = await leaseBlock({ size: 4, hosts: [STAGING], settled: free, dir });
    }

    expect([during.first, after.first]).toEqual([5, 1]);
    await Promise.all([during.release(), after.release()]);
  });

  test('a run that finds no block free fails at once, naming their holders', async () => {
    const dir = scratchDir('trial-leases');
    const whole = await leaseBlock({ size: EVAL_TRIAL_ACCOUNTS, hosts: [STAGING], settled: free, dir });

    await expect(leaseBlock({ size: 4, hosts: [STAGING], settled: free, dir })).rejects.toThrow('their locks');
    await whole.release();
  });
});
