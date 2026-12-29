#!/usr/bin/env bun
/**
 * Uses the app as a person does, against kinu.run: `bun run phone:flows`. The app is drawn in a browser the size of an
 * iPhone, as the `scripted` test account, whose model plays a script, so nothing is spent on one. Publishing runs it first.
 */
import { $ } from 'bun';
import { join, resolve } from 'node:path';
import type { Page } from 'puppeteer';
import * as v from 'valibot';
import { serve } from '../apps/phone/scripts/serve';
import { REPO_ROOT } from './repo-root';
import { withTestChrome } from './test-chrome';

const app = join(REPO_ROOT, 'apps/phone');

const by = (id: string) => `[data-testid="${id}"]`;

const PATIENCE_MS = 60_000;

/** Presses what is there and stands still, as a finger would. */
function press(page: Page, selector: string): Promise<void> {
  return page.locator(selector).setTimeout(PATIENCE_MS).click();
}

/** Waits until the screen says `words`. */
async function reads(page: Page, words: string): Promise<void> {
  await page.waitForFunction((said: string) => document.body.innerText.includes(said), { timeout: PATIENCE_MS }, words);
}

const wrong: string[] = [];

async function step(name: string, page: Page, run: () => Promise<void>): Promise<void> {
  const from = performance.now();
  const [ran] = await Promise.allSettled([run()]);

  if (ran.status === 'rejected') {
    const shown = await page.evaluate(() => document.body.innerText.slice(0, 400));

    throw new Error(`${name}: failed. The screen says ${JSON.stringify(shown)}. ${wrong.join('; ')}`, { cause: ran.reason });
  }

  console.log(`  ${name} (${((performance.now() - from) / 1000).toFixed(1)} s)`);
}

await $`bunx expo export --platform web --output-dir build/web`.cwd(app).quiet();

const { url, stop } = await serve({ origin: 'https://kinu.run', account: 'scripted', port: 0, page: { dir: resolve(app, 'build/web') } });

const RosterSchema = v.object({ entries: v.array(v.object({ name: v.string(), displayName: v.nullish(v.string()) })) });

const MARK = 'Phone check';

/** What a run that failed left behind. */
async function sweep(): Promise<void> {
  const { entries } = v.parse(RosterSchema, await (await fetch(`${url}/api/user/workspaces?limit=50`)).json());

  for (const { name, displayName } of entries) if (displayName?.startsWith(MARK) === true) await fetch(`${url}/api/user/workspaces/${name}`, { method: 'DELETE' });
}

await sweep();

await withTestChrome(async (browser) => {
  const page = await browser.newPage();
  const mark = `${MARK} ${String(Date.now())}`;

  page.on('pageerror', (error) => { wrong.push(String(error)); });
  await page.setViewport({ width: 440, height: 956, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.goto(url);

  await step('home shows the assistant and the way to start', page, async () => {
    await page.waitForSelector(by('assistant'), { visible: true, timeout: PATIENCE_MS });
    await press(page, by('start'));
  });

  await step('a mission makes a workspace, which answers', page, async () => {
    await page.waitForSelector(by('composer'), { visible: true, timeout: PATIENCE_MS });
    await page.type(by('composer'), mark);
    await press(page, by('send'));
    await page.waitForSelector(by('chat'), { visible: true, timeout: PATIENCE_MS });
    await page.waitForFunction(() => document.querySelectorAll('[aria-label="Copy the answer"]').length > 0, { timeout: PATIENCE_MS });
  });

  await step('a message is sent and answered', page, async () => {
    await page.type(by('composer'), `${mark}, a question`);
    await press(page, by('send'));
    await reads(page, `${mark}, a question`);
    await page.waitForFunction(() => document.querySelectorAll('[aria-label="Copy the answer"]').length > 1, { timeout: PATIENCE_MS });
  });

  const { pathname } = new URL(page.url());

  await step('its files open and are read', page, async () => {
    await page.goto(new URL(`${pathname}/files`, url).href);
    await press(page, '[aria-label="File SOUL.md"]');
    await reads(page, mark);
  });

  await step('it is deleted, and home no longer has it', page, async () => {
    await page.goto(new URL(`${pathname}/settings`, url).href);
    await press(page, '[aria-label="Delete this workspace"]');
    await press(page, '[aria-label="Delete it for good"]');
    await page.waitForSelector(by('assistant'), { visible: true, timeout: PATIENCE_MS });
    await page.waitForFunction((id: string) => document.querySelector(`[data-testid="workspace-${id}"]`) === null, { timeout: PATIENCE_MS }, pathname.split('/')[2] ?? '');
  });

  if (wrong.length > 0) throw new Error(`the app failed as it was used: ${wrong.join('; ')}`);
});

await stop();

console.log('The app works against kinu.run.');
