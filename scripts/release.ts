#!/usr/bin/env bun
/**
 * Releases this commit to https://kinu.run, from one machine.
 *
 *   bun run release              checks, builds, publishes, proves the site serves it and uses it; a red puts the site back
 *   bun run release --rollback   puts back the pair kinu.run served before
 *   bun run release --check      runs the checks alone
 *   bun run release --prove      proves and uses what kinu.run serves now, and changes nothing of it
 *
 * One release is two Workers: `kinu` holds the app and its objects, `kinu-front` answers the page and serves its files.
 * One without the other blanks the app (2026-11-25), so both go up, and both go back, together. Each version's message on
 * Cloudflare names the pair it replaced, which is what a rollback reads.
 *
 * Needs `wrangler login`, the release signing key (scripts/sign-release.ts) and KINU_EVAL_WEB_IDENTITY, the test
 * account's authority on kinu.run.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
import type { Page } from 'puppeteer';
import * as v from 'valibot';
import { BuildStampSchema } from '@kinu.run/core';
import { EVAL_DEPLOYMENT_ORIGIN, evalWebIdentityEnv } from '@kinu.run/test-utils';
import { frontWorkerName } from '../packages/core/src/deploy/front';
import { signedInPage } from '../evals/src/browser';
import { REPO_ROOT as ROOT } from './repo-root';
import { withTestChrome } from './test-chrome';

const BACKEND = join(ROOT, 'packages', 'cf-backend');

const DOWNLOADS = join(BACKEND, 'dist', 'client', 'downloads');

const APP = 'kinu';

const FRONT = frontWorkerName(APP);

const ORIGIN = EVAL_DEPLOYMENT_ORIGIN;

/** How long a replaced version may still answer at an edge: 23 s was seen (2026-10-08). */
const SETTLE_MS = 120_000;

/** Asks in a row the new version must answer before it is taken to serve. */
const SETTLED_ASKS = 10;

/** The versions of the two Workers one release is. */
interface Pair { readonly app: string; readonly front: string }

const DeploymentSchema = v.object({ versions: v.pipe(v.array(v.object({ version_id: v.string() })), v.length(1, 'the Worker serves more than one version')) });

const VersionSchema = v.object({ annotations: v.optional(v.object({ 'workers/message': v.optional(v.string()) })) });

/** wrangler's own record of a deploy (`WRANGLER_OUTPUT_FILE_PATH`), one JSON object a line. */
const DeployedSchema = v.object({ type: v.literal('deploy'), version_id: v.string() });

const ConfigSchema = v.object({ r2_buckets: v.array(v.object({ binding: v.string(), bucket_name: v.string() })), vars: v.object({ NIMBUS_RUNTIME_CATALOG_SHA256: v.string() }) });

const HealthSchema = v.object({ build: BuildStampSchema });

interface StepOptions { readonly cwd?: string; readonly env?: Readonly<Record<string, string>> }

/** Runs one command on the terminal; how it exited. */
function run(argv: readonly string[], options: StepOptions = {}): number {
  console.log(`\n▸ ${argv.join(' ')}`);

  return Bun.spawnSync([...argv], { cwd: options.cwd ?? ROOT, env: { ...process.env, ...options.env }, stdin: 'inherit', stdout: 'inherit', stderr: 'inherit' }).exitCode;
}

/** Runs one step on the terminal; a failure ends the release. */
function step(argv: readonly string[], options: StepOptions = {}): void {
  const code = run(argv, options);

  if (code !== 0) throw new Error(`${argv.join(' ')} exited ${String(code)}`);
}

/** One command's answer. */
function read(argv: readonly string[], cwd = ROOT): string {
  const ran = Bun.spawnSync([...argv], { cwd, stdout: 'pipe', stderr: 'pipe' });

  if (ran.exitCode !== 0) throw new Error(`${argv.join(' ')} exited ${String(ran.exitCode)}: ${ran.stderr.toString().trim()}`);

  return ran.stdout.toString().trim();
}

function servedVersion(worker: string): string {
  const { versions: [version] } = v.parse(DeploymentSchema, JSON.parse(read(['wrangler', 'deployments', 'status', '--name', worker, '--json'], BACKEND)));

  if (version === undefined) throw new Error(`${worker} serves no version`);

  return version.version_id;
}

const servedPair = (): Pair => ({ app: servedVersion(APP), front: servedVersion(FRONT) });

const replaces = ({ app, front }: Pair): string => `replaces ${app} ${front}`;

/** The pair the version kinu.run serves now replaced, as its release wrote it. */
function replacedBy(app: string): Pair {
  const { annotations } = v.parse(VersionSchema, JSON.parse(read(['wrangler', 'versions', 'view', app, '--name', APP, '--json'], BACKEND)));
  const [, before, front] = /^replaces (\S+) (\S+)$/u.exec(annotations?.['workers/message'] ?? '') ?? [];

  if (before === undefined || front === undefined) throw new Error(`${APP} ${app} names no pair it replaced, so there is nothing to put back`);

  return { app: before, front };
}

function putBack({ app, front }: Pair): void {
  step(['wrangler', 'rollback', app, '--name', APP, '--yes', '--message', 'put back'], { cwd: BACKEND });
  step(['wrangler', 'rollback', front, '--name', FRONT, '--yes', '--message', 'put back'], { cwd: BACKEND });
}

/** Everything that can say no before anything is uploaded. */
function check(): void {
  if (read(['git', 'status', '--porcelain']) !== '') throw new Error('this checkout has uncommitted changes, so no commit names what would be released');
  step(['bun', 'scripts/sign-release.ts', '--check']);
  // A release that reshapes a table empties it in every database: never by accident.
  step(['bun', 'scripts/reset.ts', 'stamps', 'production']);
  step(['bun', 'scripts/reset.ts', 'retirements', 'production']);
  // The lint reads types, and the app's come with its own packages.
  step(['bun', 'run', 'phone:setup']);
  step(['bun', 'scripts/ladder.ts', '--tier=local']);
  step(['bun', 'run', 'test:core']);
  step(['bun', 'run', 'test:spine']);
  step(['bun', 'test', '--timeout=0', '--isolate', '--parallel=3', 'packages/cf-backend/']);
  step(['bun', 'run', 'test:cli']);
  step(['bun', 'test', '--timeout=0', '--isolate', 'scripts/release-artifacts.test.ts']);
}

/** The Worker, the page, the CLI's downloads and the self-hosted release, all of this commit, signed. */
function build(sha: string): void {
  rmSync(join(BACKEND, 'dist'), { recursive: true, force: true });
  // Beside the client build, not into it: vite empties dist/client as it writes.
  const cli = mkdtempSync(join(tmpdir(), 'kinu-release-'));

  step(['bash', 'scripts/build-cli-dist.sh', '--unsigned', cli]);
  step(['bunx', 'vite', 'build'], { cwd: BACKEND });
  const { version } = v.parse(v.object({ version: v.string() }), JSON.parse(readFileSync(join(cli, 'release-unsigned.json'), 'utf8')));

  rmSync(join(cli, 'release-unsigned.json'));
  step(['cp', '-r', `${cli}/.`, DOWNLOADS]);
  rmSync(cli, { recursive: true });
  step(['bun', 'scripts/build-worker-release.ts', version, sha]);
  step(['bun', 'scripts/sign-release.ts', DOWNLOADS, version, sha]);
}

/** What the Worker reads from its buckets, there before the Worker that names it. */
function publishBuckets(): void {
  const config = v.parse(ConfigSchema, JSON.parse(readFileSync(join(BACKEND, 'dist', 'kinu', 'wrangler.json'), 'utf8')));

  const bucket = (binding: string): string => {
    const bound = config.r2_buckets.find((entry) => entry.binding === binding);

    if (bound === undefined) throw new Error(`the build binds no ${binding}`);

    return bound.bucket_name;
  };

  const { version } = v.parse(BuildStampSchema, JSON.parse(readFileSync(join(DOWNLOADS, 'kinu-version.json'), 'utf8')));
  const artifact = `kinu-worker-${version}.tar.gz`;
  const releases = bucket('RELEASES_BUCKET');

  // Larger than the 25 MiB a static asset may be, so the Worker streams it from R2.
  step(['wrangler', 'r2', 'object', 'put', `${releases}/${artifact}`, '--file', join(BACKEND, 'dist', 'worker-release', artifact), '--content-type', 'application/gzip', '--remote'], { cwd: BACKEND });
  step(['wrangler', 'r2', 'object', 'put', `${releases}/${artifact}.sha256`, '--file', join(DOWNLOADS, `${artifact}.sha256`), '--content-type', 'text/plain', '--remote'], { cwd: BACKEND });
  step(['bun', 'scripts/devbox-tools.ts', 'check', bucket('BACKUP_BUCKET')]);
  step(['bun', 'scripts/devbox-tools.ts', 'release', bucket('BACKUP_BUCKET'), releases]);
  step(['bun', 'scripts/runtime-catalog.ts', 'ensure', bucket('NIMBUS_RUNTIME_CACHE'), config.vars.NIMBUS_RUNTIME_CATALOG_SHA256]);
}

/** One Worker's upload, and the version it made. */
function deploy(config: readonly string[], sha: string, message: string): string {
  const out = join(mkdtempSync(join(tmpdir(), 'kinu-release-')), 'wrangler.ndjson');

  step(['wrangler', 'deploy', ...config, '--tag', sha, '--message', message], { cwd: BACKEND, env: { WRANGLER_OUTPUT_FILE_PATH: out } });
  const made = readFileSync(out, 'utf8').split('\n').filter((line) => line !== '').map((line) => v.safeParse(DeployedSchema, JSON.parse(line))).find((entry) => entry.success);

  if (made === undefined) throw new Error('wrangler named no version it deployed');

  return made.output.version_id;
}

/** Waits until `path` answers as `version` on every ask of a run of them: an edge's machines take a new version one by one. */
async function settled(path: string, version: string): Promise<void> {
  const until = Date.now() + SETTLE_MS;

  for (let inARow = 0; inARow < SETTLED_ASKS;) {
    const answered = (await fetch(`${ORIGIN}${path}`)).headers.get('x-kinu-version');

    inARow = answered === version ? inARow + 1 : 0;

    if (Date.now() > until) throw new Error(`${ORIGIN}${path} still answers as version ${String(answered)}, not ${version}`);
    await Bun.sleep(1_000);
  }
}

/** Opens the app as a signed-in person until it draws whole, within the time an old version may linger; else says why. */
async function draws(page: Page): Promise<void> {
  const until = Date.now() + SETTLE_MS;
  let wrong: string[] = [];

  page.on('pageerror', (error) => { wrong.push(String(error)); });
  page.on('response', (response) => {
    const { pathname } = new URL(response.url());

    // A front without its files answers a script with the page (2026-11-25).
    if (pathname.endsWith('.js') && (response.headers()['content-type'] ?? '').includes('html')) wrong.push(`${pathname} answered a page`);
  });

  for (;;) {
    wrong = [];
    await page.goto(ORIGIN, { waitUntil: 'load' });
    const [drawn] = await Promise.allSettled([page.waitForSelector('textarea', { timeout: 15_000 })]);

    if (drawn.status === 'fulfilled' && wrong.length === 0) return;

    if (Date.now() > until) {
      const shown = await page.evaluate(() => document.body.innerText.slice(0, 300));

      throw new Error(`the signed-in page did not draw: ${wrong.length > 0 ? wrong.join('; ') : `it shows ${JSON.stringify(shown)}`}`);
    }
  }
}

/** Proves kinu.run serves the pair: the version, each signed download byte for byte, and the app drawn for a signed-in person. */
async function prove({ app, front }: Pair): Promise<void> {
  await settled('/api/health', app);
  await settled('/', front);
  const { build: { sha, checksums } } = v.parse(HealthSchema, await (await fetch(`${ORIGIN}/api/health`)).json());

  console.log(`\nkinu.run answers as ${app} behind ${front}, build ${sha}`);

  for (const [path, digest] of Object.entries(checksums ?? {})) {
    const answer = await fetch(`${ORIGIN}${path}`);
    const got = createHash('sha256').update(new Uint8Array(await answer.arrayBuffer())).digest('hex');

    if (!answer.ok || got !== digest) throw new Error(`${path} answered ${String(answer.status)} with sha256 ${got}, not the signed ${digest}`);
    console.log(`  ${path} matches its signature`);
  }

  const identity = evalWebIdentityEnv(ORIGIN);
  const secret = process.env[identity];

  if (secret === undefined || secret === '') throw new Error(`${identity} is not set, so nobody can sign in to look`);

  await withTestChrome(async (browser) => {
    await draws(await signedInPage(browser, { origin: ORIGIN, identity: { kind: 'secret', secret, account: 'devices' } }));
  });
  console.log('  a signed-in person gets the app, with no error');
}

/** Runs the website's flows, or those `only` names, and says which were red. */
function redFlows(...only: readonly string[]): readonly string[] {
  const report = join(ROOT, 'dist', 'product-flows.xml');

  mkdirSync(dirname(report), { recursive: true });
  rmSync(report, { force: true });

  if (run(['bash', 'scripts/product-flows-tier.sh', ...only, '--reporter=junit', `--reporter-outfile=${report}`]) === 0) return [];
  const suites = existsSync(report) ? readFileSync(report, 'utf8').matchAll(/<testsuite name="product-flow:([\w-]+) [^>]*failures="[1-9]/g) : [];
  const red = [...suites].flatMap(([, row]) => row ?? []);

  if (red.length === 0) throw new Error('the website\'s flows did not run');

  return red;
}

/** Runs `argv`, and once more where it is red. */
function twice(argv: readonly string[]): void {
  if (run(argv) !== 0) step(argv);
}

/**
 * Uses kinu.run as people do, as the test accounts whose model plays a script: the website's flows, the phone app's, then
 * the first-run cases (agents, machines, consent, search). They spend no model money and leave no workspace behind. A red
 * flow runs once more alone. Red again, this build is at fault. Green, the fault comes and goes and the build before may hold it too, so the release stands and names it: 1 of
 * the 14 runs of `app-agent-own` on 2026-12-28 met a 500 the live build already held.
 */
function use(): void {
  const red = redFlows();
  const again = red.filter((row) => redFlows(`--flow=${row}`).length > 0);

  if (again.length > 0) throw new Error(`red twice on kinu.run: ${again.join(', ')}`);

  if (red.length > 0) console.log(`\nRed once and green alone, so a fault that comes and goes: ${red.join(', ')}. What it met is above.`);
  twice(['bun', 'run', 'phone:flows']);
  twice(['bun', 'run', 'gate:first-run']);
}

async function release(): Promise<void> {
  check();
  const sha = read(['git', 'rev-parse', '--short=9', 'HEAD']);

  build(sha);
  publishBuckets();
  const before = servedPair();
  const app = deploy([], sha, replaces(before));

  // From here the site holds half a release: whatever goes wrong, both halves go back.
  try {
    const live: Pair = { app, front: deploy(['-c', join('dist', 'front', 'wrangler.json')], sha, replaces(before)) };

    await prove(live);
    use();
    console.log(`\nReleased ${sha}: ${APP} ${live.app}, ${FRONT} ${live.front}. Undo with: bun run release --rollback`);
  } catch (cause) {
    putBack(before);
    throw new Error(`${sha} did not prove itself on kinu.run, so the pair before it serves again`, { cause });
  }
}

const [mode, ...rest] = process.argv.slice(2);

if (rest.length > 0 || (mode !== undefined && mode !== '--rollback' && mode !== '--check' && mode !== '--prove')) {
  console.error('usage: bun run release [--rollback | --check | --prove]');
  process.exit(2);
}

if (mode === undefined) await release();
else if (mode === '--check') check();
else if (mode === '--prove') {
  await prove(servedPair());
  use();
}
else {
  const before = replacedBy(servedVersion(APP));

  putBack(before);
  await prove(before);
}
