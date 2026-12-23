/**
 * An account's limits (core limits/), decided on what its object keeps: only something new is refused, each refusal
 * says what is full and offers the ways on, and nobody but a free account on a deployment with a free tier is bound.
 */
import { describe, expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { accountClassOf } from '../src/limits/class';
import {
  admitComputerStart, askOwnWorkersAi, admitStoredBytes, admitWorkspace, limitsReport, refusedFor, startSize, type AccountUse, type Admission,
} from '../src/limits/admit';
import { freeTierOf, type FreeTier } from '../src/limits/policy';
import { initAccountLimitTables } from '../src/limits/schema';
import { AccountLimitsStore } from '../src/limits/store';
import { evalAccountEmail } from '../src/cloud-wire';
import { makeSqlExec } from './helpers';
import { classifyTurnFailure } from '../src/turn-failure';

const NOW = Date.UTC(2026, 9, 23, 12);

/** The owner's numbers (2026-10-23), which `ACCOUNT_LIMITS: "{}"` reads as. */
const OWNER_TIER: FreeTier = {
  workspaces: 3, computerHoursPerMonth: 20, computersRunning: 1, computerSize: 'small', storedBytes: 2 * 1024 ** 3,
};

const fresh = () => {
  const db = new Database(':memory:');
  const sql = makeSqlExec(db);

  initAccountLimitTables(sql);

  return { store: new AccountLimitsStore(sql), close: () => { db.close(); } };
};

const use = (over: Partial<AccountUse> = {}): AccountUse => ({ workspaces: 0, computerSeconds: 0, running: [], storedBytes: 0, ...over });

const free = (over: Partial<AccountUse> = {}): Admission => ({ klass: 'free', tier: OWNER_TIER, use: use(over), now: NOW });

describe("a free account's limits refuse only something new", () => {
  test('a fourth workspace is refused, naming the three and the ways on; the third is not', () => {
    expect(admitWorkspace(free({ workspaces: 2 }))).toBeNull();
    const refused = admitWorkspace(free({ workspaces: 3 }));

    expect(refused?.code).toBe('budget');
    expect(refused?.message).toContain('3 free workspaces');
    expect(refused?.message).toContain('/deploy');
    expect(refused?.message).toContain('Move my data, in Settings under Account');
  });

  test('past 2 GB stored, a new workspace and a new upload are refused; under it, neither is', () => {
    const over = free({ storedBytes: 2 * 1024 ** 3 });

    expect(admitStoredBytes(free({ storedBytes: 2 * 1024 ** 3 - 1 }))).toBeNull();
    expect(admitStoredBytes(over)?.message).toContain('past its free 2 GB');
    expect(admitWorkspace(over)?.message).toContain('a new workspace cannot be added');
  });

  test('a computer starts alone, within 20 hours a month, at small whatever its size; one already running is never asked', () => {
    const other = { workspace: 'other', size: 'small', started_at: NOW, last_tick_at: NOW };
    const running = [other];

    expect(admitComputerStart(free(), 'here')).toBeNull();
    expect(admitComputerStart(free({ running }), 'here')?.message).toContain('running in other');
    expect(admitComputerStart(free({ computerSeconds: 20 * 3600 }), 'here')?.message).toContain('2026-11-01');
    // Its own place held: a recovery restart or a resize continues.
    expect(admitComputerStart(free({ running: [{ ...other, workspace: 'here' }], computerSeconds: 30 * 3600 }), 'here')).toBeNull();
    // A size set larger starts small, never refused; an account no limit binds starts at its own.
    expect([startSize(free(), 'large'), startSize(free(), 'medium'), startSize(free(), 'small')]).toEqual(['small', 'small', 'small']);
    expect(startSize({ klass: 'invited', tier: OWNER_TIER }, 'large')).toBe('large');
  });

  test('a tier with no computer refuses each start for good, and shows no hours to run out of', () => {
    const none = { ...free(), tier: { ...OWNER_TIER, computerHoursPerMonth: 0 } };

    expect(admitComputerStart(none, 'here')?.code).toBe('budget');
    expect(limitsReport(none, { suspended: null, asksWorkersAi: false }).limits.map((limit) => limit.id)).toEqual(['workspaces', 'stored_bytes']);
  });

  test("a turn waiting on the person's yes is never retried as a passing failure", () => {
    expect(classifyTurnFailure(new Error('the model call failed', { cause: askOwnWorkersAi() }))).toBe('admission_refused');
  });

  test('an operator, an invited and an eval account meet none of them', () => {
    const full = use({ workspaces: 9, storedBytes: 9 * 1024 ** 3, computerSeconds: 99 * 3600 });

    for (const klass of ['operator', 'invited', 'eval'] as const) {
      const admission = { klass, tier: OWNER_TIER, use: full, now: NOW };

      expect([admitWorkspace(admission), admitStoredBytes(admission), admitComputerStart(admission, 'w')]).toEqual([null, null, null]);
      expect(limitsReport(admission, { suspended: null, asksWorkersAi: false }).limits).toEqual([]);
    }
  });
});

describe('a page knows which limit refused it, from the words alone', () => {
  test('each refusal, as written here and across objects, names its own limit; other text names none', () => {
    const running = [{ workspace: 'other', size: 'small', started_at: NOW, last_tick_at: NOW }];

    const refusals = [
      admitWorkspace(free({ workspaces: 3 })),
      admitStoredBytes(free({ storedBytes: 3 * 1024 ** 3 })),
      admitComputerStart(free({ running }), 'here'),
      admitComputerStart(free({ computerSeconds: 21 * 3600 }), 'here'),
      admitComputerStart({ ...free(), tier: { ...OWNER_TIER, computerHoursPerMonth: 0 } }, 'here'),
      askOwnWorkersAi(),
    ].map((refusal) => refusedFor(`[refused -> refuse] ${refusal?.message ?? ''}`));

    expect(refusals).toEqual(['workspaces', 'stored_bytes', 'computer', 'computer', 'computer', 'own_workers_ai']);

    expect(refusedFor('This account is suspended: spam sign-ups')).toBe('suspended');
    expect(refusedFor("file exceeds the 32 MiB transfer limit")).toBeNull();
  });
});

describe('who an account is', () => {
  const devEmail = 'eval-service@kinu.run';

  test('the eval identity, its named accounts and the upgrade fixtures are exempt, but the limits account is free', () => {
    const standing = { class: 'free', invitedBy: null, invitedAt: null, suspended: null } as const;

    expect(accountClassOf({ email: devEmail, operator: false, devEmail, standing })).toBe('eval');
    expect(accountClassOf({ email: evalAccountEmail(devEmail, 'devices'), operator: false, devEmail, standing })).toBe('eval');
    expect(accountClassOf({ email: evalAccountEmail(devEmail, 'limits'), operator: false, devEmail, standing })).toBe('free');
    expect(accountClassOf({ email: 'someone@example.com', operator: true, devEmail, standing })).toBe('operator');
    expect(accountClassOf({ email: 'upgrade-fixture@kinu.run', operator: false, devEmail, standing })).toBe('eval');
    expect(accountClassOf({ email: 'upgrade-sender@kinu.run', operator: false, devEmail, standing })).toBe('eval');
    expect(accountClassOf({ email: 'someone@example.com', operator: false, devEmail, standing })).toBe('free');
  });

  test("a deployment's free tier is opt-in, its numbers overridable, and a malformed one never reads as none", () => {
    expect(freeTierOf(undefined)).toBeNull();
    expect(freeTierOf('{}')).toEqual(OWNER_TIER);
    expect(freeTierOf('{"workspaces":5}')).toEqual({ ...OWNER_TIER, workspaces: 5 });
    expect(freeTierOf('{"workspace":5}')).toBe('malformed');
  });
});

describe("the account's own counts", () => {
  test("a computer's hours accrue per tick, at most two beats a tick, and a stop frees its place", () => {
    const { store, close } = fresh();

    store.started('w', 'small', NOW);
    store.tick('w', 'small', NOW + 60_000);
    // A gap of an hour (the platform stopped it unseen) counts two beats, not the hour.
    store.tick('w', 'small', NOW + 3_660_000);
    store.stopped('w', NOW + 3_690_000);
    expect(store.computerSeconds(NOW)).toBe(60 + 120 + 30);
    expect(store.running(NOW + 3_690_000)).toEqual([]);
    close();
  });

  test('reading the running computers runs no write unless one is stale, which it forgets', () => {
    const db = new Database(':memory:');
    const sql = makeSqlExec(db);
    const statements: string[] = [];

    initAccountLimitTables(sql);

    const store = new AccountLimitsStore({
      exec: (query, ...bindings) => {
        statements.push(query.trim().split(/\s+/u)[0] ?? '');

        return sql.exec(query, ...bindings);
      },
    });

    store.started('w', 'small', NOW);
    statements.length = 0;
    // A turn's admission reads this: a write statement here, even one that changes nothing, holds the object's every
    // reply until it commits.
    expect(store.running(NOW + 60_000).map((row) => row.workspace)).toEqual(['w']);
    expect(statements).toEqual(['SELECT']);
    expect(store.running(NOW + 6 * 60_000)).toEqual([]);
    expect(statements).toEqual(['SELECT', 'SELECT', 'DELETE']);
    db.close();
  });

  test("stored bytes are each store's last reading, a removed one forgotten", () => {
    const { store, close } = fresh();

    store.sampled('workspace:a', 100, NOW);
    store.sampled('drive', 50, NOW);
    store.sampled('workspace:a', 70, NOW + 1);
    expect(store.storedBytes()).toBe(120);
    store.forgetStore('workspace:a');
    expect(store.storedBytes()).toBe(50);
    close();
  });

  test('the assistant mentions a near limit once a period', () => {
    const { store, close } = fresh();

    expect([store.noticeOnce('computer_hours', '2026-10', NOW), store.noticeOnce('computer_hours', '2026-10', NOW)]).toEqual([true, false]);
    expect(store.noticeOnce('computer_hours', '2026-11', NOW)).toBe(true);
    close();
  });
});
