#!/usr/bin/env bun
/** Builds `packages/cf-backend/src/phone/entry.ts`, the part of Kinu the app uses, into one module Metro takes whole: Metro keeps every module
 *  a barrel names, and Kinu's core names its servers' too. React stays outside, the app's own. */
import { join } from 'node:path';
import { build } from 'vite';
import { REPO_ROOT } from './repo-root';

const app = join(REPO_ROOT, 'apps/phone');

const web = join(REPO_ROOT, 'packages/cf-backend');

async function bundle(watch = false): Promise<void> {
  await build({
    configFile: false,
    logLevel: 'error',
    root: web,
    resolve: {
      // A phone has no document: a package that ships a version for React Native is taken at that one.
      conditions: ['react-native', 'module', 'import', 'default'],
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
      lib: { entry: join(web, 'src/phone/entry.ts'), formats: ['es'], fileName: () => 'kinu.mjs' },
      rolldownOptions: { external: [/^react($|\/)/u], output: { codeSplitting: false } },
      ...(watch && { watch: {} }),
    },
  });
}

if (import.meta.main) await bundle(process.argv.includes('--watch'));
