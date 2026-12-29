#!/usr/bin/env bun
/** Builds `shared/entry.ts`, the part of Kinu the app uses, into one module Metro takes whole: Metro keeps every module
 *  a barrel names, and Kinu's core names its servers' too. React stays outside, the app's own. */
import { join, resolve } from 'node:path';
import { build } from 'vite';

const app = resolve(import.meta.dir, '..');

const web = resolve(app, '../../packages/cf-backend');

export async function bundle(watch = false): Promise<void> {
  await build({
    configFile: false,
    logLevel: 'error',
    root: app,
    resolve: {
      alias: [
        { find: /^@\//u, replacement: `${join(web, 'src')}/` },
        // Reached only by code that runs on a server; the web client's build stands in for them the same way.
        { find: /^node:(crypto|async_hooks|util)$/u, replacement: join(web, 'client-node-stubs.ts') },
      ],
    },
    plugins: [{
      name: 'kinu:prompt-text',
      enforce: 'pre',
      transform: (code: string, id: string) => (id.endsWith('.md') ? { code: `export default ${JSON.stringify(code)};`, map: null } : null),
    }],
    build: {
      target: 'es2022',
      minify: false,
      sourcemap: false,
      emptyOutDir: false,
      outDir: join(app, 'build'),
      lib: { entry: join(app, 'shared/entry.ts'), formats: ['es'], fileName: () => 'kinu.mjs' },
      rolldownOptions: { external: [/^react($|\/)/u], output: { codeSplitting: false } },
      ...(watch && { watch: {} }),
    },
  });
}

if (import.meta.main) await bundle(process.argv.includes('--watch'));
