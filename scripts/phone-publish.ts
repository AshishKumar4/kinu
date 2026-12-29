#!/usr/bin/env bun
/**
 * Publishes the app over the air: `bun run phone:publish [what changed]`. It makes the JavaScript the phone runs, signs
 * it with the key that only this PC holds, puts it where Kinu serves it from, and then asks Kinu for it as the phone does.
 * No Mac and no release of the Worker takes part.
 */
import { $ } from 'bun';
import { createHash, createSign, createVerify, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import * as v from 'valibot';
import { PHONE_FILES_PATH, PHONE_UPDATE_PATH, phoneFileKey, phoneUpdateKey, type PhoneUpdate } from '@kinu.run/core';
import native from '../apps/phone/native.json';
import { REPO_ROOT } from './repo-root';

const app = join(REPO_ROOT, 'apps/phone');

const out = resolve(app, 'build/ios');

const backend = join(REPO_ROOT, 'packages/cf-backend');

const ORIGIN = 'https://kinu.run';

const BUCKET = 'kinu-releases';

const key = readFileSync(process.env['KINU_APP_SIGNING_KEY'] ?? resolve(homedir(), '.config/kinu/app-signing/keys/private-key.pem'));

const certificate = readFileSync(resolve(app, 'assets/update-certificate.pem'));

const MetadataSchema = v.object({ fileMetadata: v.object({ ios: v.object({ bundle: v.string(), assets: v.array(v.object({ path: v.string(), ext: v.string() })) }) }) });

const TYPES = new Map([['png', 'image/png'], ['jpg', 'image/jpeg'], ['ttf', 'font/ttf'], ['json', 'application/json']]);

const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes);

const asPhone = (current: string) => ({ headers: { 'expo-protocol-version': '1', 'expo-platform': 'ios', 'expo-runtime-version': native.runtime, 'expo-current-update-id': current, accept: 'application/expo+json' } });

function put(name: string, file: string, type: string) {
  return $`bunx wrangler r2 object put ${`${BUCKET}/${name}`} --file ${file} --content-type ${type} --remote`.cwd(backend).quiet();
}

/** What a phone runs must be found again, so it is a commit's own files, from the first check to the bundle. */
async function committed(): Promise<void> {
  if ((await $`git status --porcelain`.cwd(REPO_ROOT).text()).trim() !== '') throw new Error('Commit first: the app is built from this tree, and it holds changes no commit has.');
}

await committed();

if (native.shell !== (await $`bun scripts/shell.ts`.cwd(app).text()).trim()) throw new Error('The native side changed since the app was installed. Install it from the Mac first (apps/phone/scripts/mac.sh phone).');

await $`bun run phone:flows`.cwd(REPO_ROOT);

await $`bunx expo export --platform ios --output-dir build/ios`.cwd(app).quiet();

await committed();

const { fileMetadata: { ios } } = v.parse(MetadataSchema, JSON.parse(readFileSync(resolve(out, 'metadata.json'), 'utf8')));

const fileOf = (path: string, contentType: string, fileExtension: string) => {
  const bytes = readFileSync(resolve(out, path));
  const name = sha256(bytes).digest('hex');

  return { path: resolve(out, path), name, entry: { hash: sha256(bytes).digest('base64url'), key: name, contentType, fileExtension, url: `${ORIGIN}${PHONE_FILES_PATH}/${name}` } };
};

const launch = fileOf(ios.bundle, 'application/javascript', '.bundle');

const assets = ios.assets.map(({ path, ext }) => fileOf(path, TYPES.get(ext) ?? 'application/octet-stream', `.${ext}`));

const config = v.parse(v.looseObject({ name: v.string() }), await $`bunx expo config --json --type public`.cwd(app).json());

const commit = (await $`git rev-parse --short HEAD`.text()).trim();

const manifest = JSON.stringify({
  id: randomUUID(), createdAt: new Date().toISOString(), runtimeVersion: native.runtime, launchAsset: launch.entry, assets: assets.map(({ entry }) => entry),
  metadata: {}, extra: { expoClient: config, commit, note: process.argv[2] ?? '' },
});

const { id } = v.parse(v.object({ id: v.string() }), JSON.parse(manifest));

const signature = createSign('RSA-SHA256').update(manifest).sign(key, 'base64');

const update = { id, manifest, signature: `sig="${signature}", keyid="main", alg="rsa-v1_5-sha256"` } satisfies PhoneUpdate;

// Files first, the name of the newest last: a phone that asks meanwhile is still sent whole to the one before.
for (const { name, path, entry } of [launch, ...assets]) {
  if ((await fetch(entry.url, { method: 'HEAD' })).ok) continue;
  await put(phoneFileKey(name), path, entry.contentType);
}

const named = resolve(out, 'update.json');

await Bun.write(named, JSON.stringify(update));

await put(phoneUpdateKey(native.runtime), named, 'application/json');

const answer = await fetch(`${ORIGIN}${PHONE_UPDATE_PATH}`, asPhone('none'));

const given = Buffer.from(await answer.arrayBuffer());

const signed = /sig="([^"]+)"/u.exec(answer.headers.get('expo-signature') ?? '')?.[1] ?? '';

if (given.toString() !== manifest || !createVerify('RSA-SHA256').update(given).verify(certificate, signed, 'base64')) throw new Error(`${ORIGIN} does not serve this update as it was signed (${String(answer.status)}).`);

for (const { name, entry } of [launch, ...assets]) {
  if (sha256(new Uint8Array(await (await fetch(entry.url)).arrayBuffer())).digest('hex') !== name) throw new Error(`${entry.url} is not the file that was published.`);
}

if ((await fetch(`${ORIGIN}${PHONE_UPDATE_PATH}`, asPhone(id))).status !== 204) throw new Error('A phone that has this update would be sent it again.');

console.log(`Published ${id.slice(0, 8)} from ${commit}. The phone takes it the next time Kinu is opened.`);
