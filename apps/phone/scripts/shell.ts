#!/usr/bin/env bun
/** What the installed app is made of besides its JavaScript, as one word: an update may only go to a shell like the one its
 *  code was written against. `bun scripts/shell.ts` says it; `keep` writes it down as the app is installed (scripts/mac.sh). */
import { createFingerprintAsync } from '@expo/fingerprint';
import { resolve } from 'node:path';
import native from '../native.json';

const app = resolve(import.meta.dir, '..');

const { hash } = await createFingerprintAsync(app, { platforms: ['ios'], ignorePaths: ['ios/**', 'build/**', 'native.json', 'package.json', 'bun.lock'] });

if (process.argv[2] === 'keep') await Bun.write(resolve(app, 'native.json'), `${JSON.stringify({ ...native, shell: hash }, null, 2)}\n`);
else console.log(hash);
