#!/usr/bin/env bun
/** Photographs the app's screens in a browser the size and shape of the owner's phone, with its island drawn in and its
 *  display settings on: `bun scripts/look.ts <out> <light|dark> /path [/path…]`, against `scripts/serve.ts`. */
import { mkdirSync } from 'node:fs';
import { withTestChrome } from '../../../scripts/test-chrome';

const [out = 'build/look', mode = 'dark', ...paths] = process.argv.slice(2);

const at = process.env['APP'] ?? 'http://localhost:8090';

mkdirSync(out, { recursive: true });

await withTestChrome(async (browser) => {
  for (const path of paths) {
    const page = await browser.newPage();
    const client = await page.createCDPSession();

    page.on('pageerror', (error) => { console.log(path, 'ERROR', String(error.stack ?? error).slice(0, 900)); });
    page.on('console', (line) => { if (line.type() === 'error') console.log(path, 'console', line.text().slice(0, 300)); });
    await page.setViewport({ width: 440, height: 956, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await client.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 62, bottom: 34 } });
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: mode }, { name: 'prefers-reduced-motion', value: 'reduce' }]);
    await page.goto(`${at}${path}`, { waitUntil: 'load' });
    await Bun.sleep(Number(process.env['WAIT'] ?? 6000));
    // The page reads its safe areas as it loads, before Chrome has them; a resize has it read them again.
    await page.evaluate(() => { window.dispatchEvent(new Event('resize')); });
    await Bun.sleep(700);
    await page.evaluate(() => {
      const island = document.createElement('div');

      island.style.cssText = 'position:fixed;z-index:99999;top:14px;left:50%;width:96px;height:37px;margin-left:-48px;border-radius:19px;background:#000;box-shadow:0 0 0 .5px #222';
      document.body.append(island);
      const face = document.createElement('style');

      // The phone draws San Francisco, which this PC has not; Inter stands in for it, under the next name the page asks for.
      face.textContent = '@font-face{font-family:"Segoe UI";src:url(/near.woff2);font-weight:100 900}';
      document.head.append(face);
    });
    await Bun.sleep(500);
    await page.screenshot({ path: `${out}/${path.replace(/[^\w]+/gu, '-').replace(/^-|-$/gu, '') || 'home'}-${mode}.png` });
    await page.close();
  }
});
