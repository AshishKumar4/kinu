/**
 * The local tier proves the checked-out tree, so the pre-push hook must refuse a push
 * whose commit is not that tree. On 2026-09-30 a push of integration from the primary
 * checkout ran the tier on main and refused a green commit; a push from a dirty tree
 * proves files the commit does not carry, untracked ones included (scripts/sources.ts
 * reads untracked, non-ignored files into every gate's corpus).
 *
 * A push to main or next-rc is of the commit kinu.run serves, or runs the release's checks.
 *
 * The real hook runs in a scratch repository whose `scripts/ladder.ts` is a stand-in that
 * prints one line and succeeds, so a push the guards admit must exit 0 having run it.
 */

import { describe, expect, test } from 'bun:test';
import { copyFileSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { git, gitEnv, initRepo, runToExit, scratchDir } from '@kinu.run/test-utils';

const HOOK = resolve(import.meta.dir, '..', '.githooks', 'pre-push');

const ZERO = '0000000000000000000000000000000000000000';

const TIER_RAN = 'stand-in push tier ran';

const CHECKED = 'stand-in release checks ran';

async function repoWithTwoCommits() {
  const repo = scratchDir('pre-push');

  await initRepo(repo);
  writeFileSync(join(repo, 'a.txt'), 'one\n');
  await git(repo, 'add', 'a.txt');
  await git(repo, 'commit', '-q', '-m', 'one');
  writeFileSync(join(repo, 'a.txt'), 'two\n');
  await git(repo, 'commit', '-q', '-am', 'two');
  mkdirSync(join(repo, '.githooks'));
  copyFileSync(HOOK, join(repo, '.githooks', 'pre-push'));
  mkdirSync(join(repo, 'scripts'));
  copyFileSync(resolve(import.meta.dir, 'repo-runtime.sh'), join(repo, 'scripts', 'repo-runtime.sh'));
  mkdirSync(join(repo, 'node_modules', '.bin'), { recursive: true });
  symlinkSync(process.execPath, join(repo, 'node_modules', '.bin', 'bun'));
  writeFileSync(join(repo, '.gitignore'), 'node_modules/\n');
  writeFileSync(join(repo, 'scripts', 'ladder.ts'), `console.log(${JSON.stringify(TIER_RAN)});\n`);
  await git(repo, 'add', '.githooks', '.gitignore', 'scripts');
  await git(repo, 'commit', '-q', '-m', 'hook');

  return { repo, head: (await git(repo, 'rev-parse', 'HEAD')).trim(), parent: (await git(repo, 'rev-parse', 'HEAD~1')).trim() };
}

async function runHook(repo: string, pushed: string, ref = 'refs/heads/b') {
  const result = await runToExit(['bash', join(repo, '.githooks', 'pre-push'), 'origin', 'git@example.invalid:r.git'], {
    cwd: repo,
    env: gitEnv(),
    stdin: `refs/heads/b ${pushed} ${ref} ${ZERO}\n`,
  });

  return { status: result.exitCode, stdout: result.stdout, stderr: result.stderr };
}

/** Stand-ins for kinu.run's health and the release's checks: `curl` answers as serving `served`, or fails where it is
 *  null, and `scripts/release.ts` says it checked and exits `checks`. */
async function serving(repo: string, served: string | null, checks = 0): Promise<string> {
  writeFileSync(join(repo, 'node_modules', '.bin', 'curl'), served === null
    ? '#!/bin/sh\nexit 22\n'
    : `#!/bin/sh\necho '${JSON.stringify({ ok: true, build: { sha: served } })}'\n`, { mode: 0o755 });
  writeFileSync(join(repo, 'scripts', 'release.ts'), `console.log('${CHECKED}');\nprocess.exit(process.argv[2] === '--check' ? ${String(checks)} : 9);\n`);
  await git(repo, 'add', 'scripts');
  await git(repo, 'commit', '-q', '-m', 'release');

  return (await git(repo, 'rev-parse', 'HEAD')).trim();
}

describe('the pre-push hook proves only the commit it pushes', () => {
  test('a push of a commit other than the checked-out one is refused, naming both', async () => {
    const { repo, head, parent } = await repoWithTwoCommits();
    const { status, stderr } = await runHook(repo, parent);

    expect(status).toBe(1);
    expect(stderr).toContain(parent);
    expect(stderr).toContain(head);
  });

  test('a push of the checked-out commit from a clean tree runs the tier and passes', async () => {
    const { repo, head } = await repoWithTwoCommits();
    const { status, stdout } = await runHook(repo, head);

    expect(status).toBe(0);
    expect(stdout).toContain(TIER_RAN);
  });

  test('a branch deletion is not a pushed commit', async () => {
    const { repo } = await repoWithTwoCommits();
    const { status, stdout } = await runHook(repo, ZERO);

    expect(status).toBe(0);
    expect(stdout).toContain(TIER_RAN);
  });

  // An up-to-date push hands the hook no ref: it once read as "no integration push" and ran the whole local tier.
  test('a push that hands the hook no ref proves nothing and runs nothing', async () => {
    const { repo } = await repoWithTwoCommits();

    const { exitCode, stdout } = await runToExit(['bash', join(repo, '.githooks', 'pre-push'), 'origin', 'git@example.invalid:r.git'], {
      cwd: repo, env: gitEnv(), stdin: '',
    });

    expect({ status: exitCode, tier: stdout.includes(TIER_RAN) }).toEqual({ status: 0, tier: false });
  });

  // The tier's anti-slop suite runs under Node's type stripping; a Node without it failed that row as a parse error.
  test('a Node that cannot strip types refuses the local tier before it runs, naming what it needs', async () => {
    const { repo, head } = await repoWithTwoCommits();

    writeFileSync(join(repo, 'node_modules', '.bin', 'node'), '#!/bin/sh\necho "node: bad option: --experimental-strip-types" >&2\nexit 9\n', { mode: 0o755 });

    const { status, stdout, stderr } = await runHook(repo, head);

    expect({ status, tier: stdout.includes(TIER_RAN), said: stderr.includes('needs a Node that runs TypeScript with --experimental-strip-types') })
      .toEqual({ status: 1, tier: false, said: true });
  });

  test.each([
    ['a modified tracked file', 'a.txt', 'three\n'],
    ['an untracked file, which the gates read', 'new.ts', 'export const x = 1;\n'],
  ])('%s is refused', async (_, path, text) => {
    const { repo, head } = await repoWithTwoCommits();

    writeFileSync(join(repo, path), text);

    const { status } = await runHook(repo, head);

    expect(status).toBe(1);
  });
});

describe('a push to main or next-rc is of a commit kinu.run serves, or passes the release checks', () => {
  test('the served commit goes through with no check, from any checkout', async () => {
    const { repo, parent } = await repoWithTwoCommits();

    await serving(repo, parent.slice(0, 9));
    const { status, stdout } = await runHook(repo, parent, 'refs/heads/main');

    expect({ status, checked: stdout.includes(CHECKED), tier: stdout.includes(TIER_RAN) }).toEqual({ status: 0, checked: false, tier: false });
  });

  test.each([[0, 0], [1, 1]])('another commit runs the checks, and checks that exit %i let the push exit %i', async (checks, pushExit) => {
    const { repo, parent } = await repoWithTwoCommits();
    const head = await serving(repo, parent.slice(0, 9), checks);
    const { status, stdout } = await runHook(repo, head, 'refs/heads/next-rc');

    expect({ status, checked: stdout.includes(CHECKED) }).toEqual({ status: pushExit, checked: true });
  });

  test('a site that cannot be read proves nothing: the checks run', async () => {
    const { repo } = await repoWithTwoCommits();
    const head = await serving(repo, null);
    const { status, stdout } = await runHook(repo, head, 'refs/heads/main');

    expect({ status, checked: stdout.includes(CHECKED) }).toEqual({ status: 0, checked: true });
  });

  test('a commit neither served nor checked out is refused, since the checks would read another tree', async () => {
    const { repo, head, parent } = await repoWithTwoCommits();

    await serving(repo, head.slice(0, 9));
    const { status, stdout, stderr } = await runHook(repo, parent, 'refs/heads/main');

    expect({ status, checked: stdout.includes(CHECKED), named: stderr.includes(parent) }).toEqual({ status: 1, checked: false, named: true });
  });
});
