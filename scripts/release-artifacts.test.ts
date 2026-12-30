// What a release ships, built for real and opened as the person who installs it does: the CLI's archives unpack and launch
// off this repository, a packaged chat draws its markdown, and the archive a self-hosted Kinu installs carries what the
// runtime loads and none of this checkout's local secrets. A release runs this before it builds (scripts/release.ts).
import { beforeAll, describe, expect, test } from 'bun:test';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import * as v from 'valibot';
import { parseReleaseManifest } from '@kinu.run/core/deploy';
import { childEnv, runToExit, scratchDir, type Exited } from '@kinu.run/test-utils';
import { generateReleaseSigningKey } from '../packages/core/src/http/release-signing';
import { inkBefore, runTuiInPty, type PtyRun } from '../packages/cli/tests/helpers/pty-screen';
import { DEFAULT_THEME } from '@kinu.run/core';
import { BUILTIN_TUI_THEMES, createThemeRegistry, terminalFaceOf } from '../packages/cli/src/tui/theme';

const REPO_ROOT = resolve(import.meta.dir, '..');

/** A CLI launched to prove an install works must read no state but the install's.
 *  Left on the ambient environment it opens the developer's own ~/.kinu — live
 *  config and SQLite that another process may be writing — so a launch failure
 *  could mean anything, which is the one thing a smoke test must not mean. */
function freshHome(directory: string) {
  const home = join(directory, "home");
  mkdirSync(home, { recursive: true });

  return childEnv({ HOME: home, KINU_HOME: join(home, ".kinu") });
}

/** Why a launch failed, in the assertion message. A bare exit code hides a
 *  signal kill behind an empty stderr, and this suite installs two ~2 GB trees
 *  into tmpfs: a red that says nothing cannot be told from a red that means
 *  the distribution no longer resolves. */
function launchFailure(result: Exited): string {
  return [
    `exit=${String(result.exitCode)} signal=${String(result.signalCode)}`,
    result.stderr.trim(),
    result.stdout.trim(),
  ].filter((part) => part.length > 0).join("\n");
}

describe('CLI distribution signing prerequisites', () => {
  async function rejectedBuild(signing: Record<string, string> = {}) {
    const directory = scratchDir('cli-dist-signing');
    const out = join(directory, 'downloads');

    const build = await runToExit(['bash', join(REPO_ROOT, 'scripts/build-cli-dist.sh'), out], {
      cwd: REPO_ROOT,
      env: { ...freshHome(directory), KINU_RELEASE_SIGNING_KEY_FILE: join(directory, 'absent.key'), ...signing },
    });

    expect(build.exitCode, build.stderr).toBe(1);
    expect(existsSync(out), 'a refused signing configuration must leave the distribution unbuilt').toBe(false);

    return build.stderr;
  }

  test('a missing key refuses before building and names the bootstrap command', async () => {
    const error = await rejectedBuild();

    expect(error).toContain('bun scripts/release-signing-key.ts');
    expect(error).toContain('docs/SELF-HOSTING.md');
  });

  test('a missing or mismatched pin refuses before building and names the pin', async () => {
    const key = await generateReleaseSigningKey();
    const other = await generateReleaseSigningKey();

    for (const pin of ['', other.publicKeyHex]) {
      const error = await rejectedBuild({ KINU_RELEASE_SIGNING_KEY: key.privateKeyPkcs8Base64, KINU_RELEASE_SIGNING_PUBLIC_KEY: pin });

      expect(error).toContain('packages/core/src/http/release-message.ts');
    }
  });
});

describe("CLI distribution artifacts", () => {
  const PLATFORMS = ["darwin-arm64", "darwin-x64", "linux-arm64", "linux-x64"] as const;
  const CPYTHON = "kinu-runtime-cpython.tar.gz";
  // Cloudflare's static-asset limit, per file, on both plans.
  const MAX_ASSET_BYTES = 25 * 1024 * 1024;

  async function buildDist() {
    const directory = scratchDir("cli-dist-test");
    const manifest = join(REPO_ROOT, "packages", "cli", "package.json");
    const before = { bytes: readFileSync(manifest, "utf8"), mtimeMs: statSync(manifest).mtimeMs };
    const env = freshHome(directory);
    const generated = await runToExit([process.execPath, join(REPO_ROOT, 'scripts/release-signing-key.ts')], { cwd: REPO_ROOT, env });
    expect(generated.exitCode, generated.stderr).toBe(0);
    const publicKey = /^RELEASE_SIGNING_PUBLIC_KEY=([0-9a-f]{64})$/m.exec(generated.stdout)?.[1];

    if (publicKey === undefined) throw new Error(`the key generator printed no public pin: ${generated.stdout}`);
    const keyFile = join(directory, 'home/.config/kinu/release-signing.key');
    expect(statSync(keyFile).mode & 0o777).toBe(0o600);
    expect(generated.stdout).not.toContain(readFileSync(keyFile, 'utf8').trim());

    const build = await runToExit(['bash', join(REPO_ROOT, 'scripts/build-cli-dist.sh'), directory], {
      cwd: REPO_ROOT, env: { ...env, KINU_RELEASE_SIGNING_PUBLIC_KEY: publicKey },
    });

    expect(build.exitCode, build.stderr).toBe(0);

    return { directory, before };
  }

  let distribution: Awaited<ReturnType<typeof buildDist>>;

  beforeAll(async () => { distribution = await buildDist(); });

  async function members(archive: string): Promise<Set<string>> {
    const listing = await runToExit(["tar", "-tzf", archive]);
    expect(listing.exitCode, listing.stderr).toBe(0);

    return new Set(listing.stdout.trim().split("\n"));
  }

  test("the build reads the CLI manifest and never writes it", () => {
    // A stamp written into packages/cli/package.json and restored on exit was
    // read mid-flight by the CLI suite's version test on 2026-09-02 (staging
    // failed on `0.2.0+<sha>` against an imported `0.2.0`). The stamp is a
    // bundle-time define now, so the manifest's bytes AND mtime survive a
    // build — a restore-on-exit would keep the bytes and move the mtime.
    const manifest = join(REPO_ROOT, "packages", "cli", "package.json");
    const { directory, before } = distribution;
    expect(readFileSync(manifest, "utf8")).toBe(before.bytes);
    expect(statSync(manifest).mtimeMs).toBe(before.mtimeMs);
    // And the stamp still lands where it belongs: in what ships.
    const stamp = JSON.parse(readFileSync(join(directory, "kinu-version.json"), "utf8"));
    const base = JSON.parse(before.bytes).version;
    expect(stamp.version).toBe(`${base}+${stamp.sha}`);
  });

  test("publishes one artifact per platform, plus the runtime they share", async () => {
    const { directory } = distribution;

    for (const platform of PLATFORMS) {
      const artifact = join(directory, `kinu-cli-${platform}.tar.gz`);
      expect(existsSync(artifact), `no artifact for ${platform}`).toBe(true);
      const entries = await members(artifact);
      expect(entries.has("kinu/cli.js"), `${platform} artifact carries no cli.js`).toBe(true);

      // The daemon and its stamp, for a daemon updating itself from this archive.
      for (const name of ["pc-agent.js", "sandbox.js", "pty.js", "update.js", "chatgpt.js", "pc-agent.version"]) {
        expect(entries.has(`kinu/pc-agent/${name}`), `${platform} artifact carries no pc-agent/${name}`).toBe(true);
      }

      // The tree-sitter worker the markdown renderer spawns and the web-tree-
      // sitter wasm it parses through: bun materializes the worker beside
      // cli.js as parser.worker-<hash>.js, and an archive without it renders
      // raw markers.
      expect(
        [...entries].some((entry) => /^kinu\/parser\.worker-\w+\.js$/.test(entry)),
        `${platform} artifact carries no emitted parser worker`,
      ).toBe(true);
      expect(
        entries.has("kinu/node_modules/web-tree-sitter/tree-sitter.wasm"),
        `${platform} artifact carries no web-tree-sitter wasm`,
      ).toBe(true);

      // The native library is the whole reason this artifact is per platform.
      expect(
        [...entries].some((entry) => entry.startsWith(`kinu/node_modules/@opentui/core-${platform}/`)),
        `${platform} artifact carries no @opentui/core-${platform}`,
      ).toBe(true);

      // Grammar assets the worker loads offline: markdown and its inline
      // variant power the conceal and code highlighting in the chat surface.
      expect(
        [...entries].some((entry) => /^kinu\/tree-sitter-markdown-\w+\.wasm$/.test(entry)),
        `${platform} artifact carries no markdown grammar`,
      ).toBe(true);
      expect(
        [...entries].some((entry) => /^kinu\/tree-sitter-markdown_inline-\w+\.wasm$/.test(entry)),
        `${platform} artifact carries no markdown_inline grammar`,
      ).toBe(true);
      expect(
        [...entries].some((entry) => /^kinu\/highlights-\w+\.scm$/.test(entry)),
        `${platform} artifact carries no highlight queries`,
      ).toBe(true);

      // Every other platform's native library stays out of it.
      for (const other of PLATFORMS) {
        if (other === platform) continue;
        expect(
          [...entries].some((entry) => entry.includes(`@opentui/core-${other}/`)),
          `${platform} artifact also ships ${other}`,
        ).toBe(false);
      }

      // The CPython blobs are 13.71 MiB gzipped and identical on every
      // platform. Four copies is 41 MiB of duplicate assets.
      expect(
        [...entries].some((entry) => entry.includes("runtime-cpython")),
        `${platform} artifact duplicates the shared CPython runtime`,
      ).toBe(false);
    }

    const runtime = join(directory, CPYTHON);
    expect(existsSync(runtime)).toBe(true);
    expect((await members(runtime)).has("kinu/node_modules/@nimbus-sh/runtime-cpython/manifest.json")).toBe(true);
  });

  test("every artifact carries a matching checksum and fits the asset limit", () => {
    const { directory } = distribution;

    for (const name of [...PLATFORMS.map((p) => `kinu-cli-${p}.tar.gz`), CPYTHON]) {
      const artifact = join(directory, name);
      const bytes = readFileSync(artifact);
      expect(bytes.byteLength, `${name} is over Cloudflare's per-file asset limit`)
        .toBeLessThanOrEqual(MAX_ASSET_BYTES);
      const declared = readFileSync(`${artifact}.sha256`, "utf8").trim().split(/\s+/)[0];
      expect(declared, `${name} has no published checksum`).toMatch(/^[0-9a-f]{64}$/);
      expect(createHash("sha256").update(bytes).digest("hex")).toBe(declared);
    }
  });

  // The install this asserts is the one a stranger runs: unpack both archives
  // over one directory and launch. Nothing resolves a dependency here, so the
  // failure the old source archive kept having — a fresh machine installing
  // cleanly and then dying on `Cannot find module` — has no path left.
  test("the unpacked artifacts launch and report the build's stamped version", async () => {
    const { directory } = distribution;
    const host = `${process.platform}-${process.arch}`;
    const installed = join(directory, "installed");
    mkdirSync(installed);

    for (const name of [`kinu-cli-${host}.tar.gz`, CPYTHON]) {
      const unpack = await runToExit(["tar", "-xzf", join(directory, name), "-C", installed]);

      expect(unpack.exitCode, unpack.stderr).toBe(0);
    }

    const root = join(installed, "kinu");

    const stamp = v.parse(
      v.object({ version: v.string(), sha: v.string(), builtAt: v.string() }),
      JSON.parse(readFileSync(join(directory, "kinu-version.json"), "utf8")),
    );

    // The base version read off the manifest rather than retyped: the literal
    // this pinned had to be edited on every minor bump, beside the file that
    // already declares it.
    const manifest = v.parse(
      v.object({ version: v.string() }),
      JSON.parse(readFileSync(join(REPO_ROOT, "packages", "cli", "package.json"), "utf8")),
    );

    expect(stamp.version).toBe(`${manifest.version}+${stamp.sha}`);

    const version = await runToExit([process.execPath, "run", join(root, "cli.js"), "--version"], {
      cwd: root,
      env: freshHome(directory),
    });

    expect(version.exitCode, launchFailure(version)).toBe(0);
    // The stamp the assets advertise is the stamp the program reports. Two
    // stamping sites is how `kinu update` learns to chase a version nothing has.
    expect(version.stdout.trim()).toBe(stamp.version);

    // The shipped daemon, run the way a daemon updating itself runs it: it
    // loads its siblings from the archive and reports the same stamp.
    const daemon = await runToExit([process.execPath, join(root, "pc-agent", "pc-agent.js"), "--selftest"], {
      cwd: root,
      env: { ...freshHome(directory), KINU_HOME: join(root, "pc-agent") },
    });

    expect(daemon.exitCode, launchFailure(daemon)).toBe(0);
    expect(daemon.stdout.trim()).toBe(stamp.version);

    // What install.sh itself greps for before calling the install good.
    const help = await runToExit([process.execPath, "run", join(root, "cli.js"), "--help"], {
      cwd: root,
      env: freshHome(directory),
    });

    expect(help.exitCode, launchFailure(help)).toBe(0);
    expect(help.stdout).toMatch(/^[ \t]+setup[ \t]/m);
  });
  // The markdown pipeline the archive is for: the parser worker beside
  // cli.js, its web-tree-sitter wasm and grammar assets resolving from the
  // unpack dir alone. The run happens in a PTY off a scratch install with a
  // scratch KINU_HOME, a scrubbed child env (childEnv carries only PATH) and
  // a loopback proxy that answers every request 502 — so nothing in it can
  // fall back to the repository's node_modules, a warm TreeSitter cache, or
  // the network. The probe fetch through the same env proves the guard
  // actually intercepts, not merely that the network is down.

  const MARKDOWN_TURN = [
    "Ship verdict: **two green lanes** now.",
    "",
    "- worker bundle `parser.worker.js`",
    "- markdown grammar `tree-sitter-markdown.wasm`",
    "",
    "1. archive unpacked",
    "2. TUI rendered",
    "",
    "### Heading marker",
    "",
    "```ts",
    "const PACKAGED = true;",
    "```",
  ].join("\n");

  async function unpackHostCli(into: string): Promise<string> {
    const host = `${process.platform}-${process.arch}`;

    for (const name of [`kinu-cli-${host}.tar.gz`, CPYTHON]) {
      const unpack = await runToExit(["tar", "-xzf", join(distribution.directory, name), "-C", into]);

      expect(unpack.exitCode, unpack.stderr).toBe(0);
    }

    return join(into, "kinu");
  }

  const MockLlmReadySchema = v.object({ model: v.number(), proxy: v.number() });

  async function startMockLlmProcess(): Promise<{ modelPort: number; proxyPort: number; stop: () => void }> {
    const proc = Bun.spawn(
      [process.execPath, join(REPO_ROOT, "packages/cli/tests/fixtures/mock-llm-server.ts")],
      { env: { MOCK_LLM_ANSWER: MARKDOWN_TURN }, stdout: "pipe", stderr: "pipe" },
    );

    let banner = "";

    for await (const chunk of proc.stdout) {
      banner += new TextDecoder().decode(chunk);

      if (banner.includes("\n")) break;
    }

    const ready = /^READY (.+)$/m.exec(banner);
    const ports = v.parse(MockLlmReadySchema, JSON.parse(ready?.[1] ?? "null"));

    return { modelPort: ports.model, proxyPort: ports.proxy, stop: () => { proc.kill(); } };
  }

  // Every child the fixture runs — the provisioning CLI calls, the PTY chat,
  // and the guard probe — carries the same isolation policy: all traffic must
  // go through the rejecting loopback proxy except the loopback host itself.
  function offlineChildEnv(home: string, proxyPort: number) {
    const proxy = `http://127.0.0.1:${String(proxyPort)}`;

    return {
      ...freshHome(home),
      KINU_SKIP_DAEMON: "1",
      HTTP_PROXY: proxy,
      HTTPS_PROXY: proxy,
      http_proxy: proxy,
      https_proxy: proxy,
      NO_PROXY: "127.0.0.1,localhost,::1",
      no_proxy: "127.0.0.1,localhost,::1",
    };
  }

  const NetworkCheckSchema = v.object({ attempted: v.boolean() });

  async function networkAttempted(modelPort: number): Promise<boolean> {
    const response = await fetch(`http://127.0.0.1:${String(modelPort)}/network-check`);

    return v.parse(NetworkCheckSchema, await response.json()).attempted;
  }

  // The red control: a fetch that must fail, and must fail AT the proxy —
  // if the proxy environment did not apply, this either succeeds outright or
  // fails somewhere the guard never saw, and `attempted` stays false. The
  // rejecting proxy answers with a status, which fetch resolves — the child
  // turns anything but a real 200 into a nonzero exit.
  async function proveNetworkGuard(env: Record<string, string>, modelPort: number): Promise<void> {
    const probe = await runToExit([process.execPath, "-e", "const r = await fetch('https://example.com'); if (r.status !== 200) process.exit(1)"], { cwd: REPO_ROOT, env });

    expect(probe.exitCode, "guard probe got a real 200 from example.com: isolation is not intercepting").not.toBe(0);
    expect(await networkAttempted(modelPort), "guard probe failed without touching the proxy").toBe(true);

    const reset = await fetch(`http://127.0.0.1:${String(modelPort)}/network-check`, { method: "POST" });
    expect(reset.status).toBe(200);
  }

  async function provisionWorkspace(root: string, env: Record<string, string>, baseURL: string): Promise<void> {
    const kinuHome = join(env.HOME ?? "", ".kinu");

    // The session override only reaches the resolver when the provider has a
    // stored credential: openaiCompat.default is the shape `provider connect`
    // writes for an OpenAI-compatible endpoint.
    mkdirSync(kinuHome, { recursive: true });
    writeFileSync(join(kinuHome, "config.json"), `${JSON.stringify({
      providers: { openaiCompat: { default: { baseURL, apiKey: "mock" } } },
    })}\n`);

    const run = async (args: string[]) => {
      const proc = await runToExit([process.execPath, "run", join(root, "cli.js"), ...args], {
        cwd: root,
        env,
      });

      expect(proc.exitCode, launchFailure(proc)).toBe(0);
    };

    await run(["create", "w1", "--mode", "local", "--model", "openai-compat/mock-model"]);
    // Turns read the profile tier, not the actor's stored hint: `create
    // --model` writes the hint, and only `kinu model` updates the tier the
    // resolver actually consults.
    await run(["model", "w1", "openai-compat/mock-model"]);
  }

  /** Without the worker the markers never leave, so that case reads its misses rather than failing on them. */
  function chatSurface(root: string, env: Record<string, string>, unmetWait: "fail" | "report" = "fail"): Promise<PtyRun> {
    return runTuiInPty(join(root, "cli.js"), {
      unmetWait,
      args: ["chat", "w1"],
      cwd: root,
      steps: [
        { wait: "Send a message" },
        { send: "say hi" },
        { wait: "say hi" },
        { send: "\r" },
        { wait: "two green lanes" },
        { wait: "archive unpacked" },
        // Only once the reply is all there is the absence of its markers
        // meaningful: `gone` holds the run open for them to leave, which is
        // where conceal fails when the worker never starts.
        { gone: "**" },
        { gone: "###" },
        { gone: "`" },
      ],
      env,
    });
  }

  test("a packaged chat renders streamed markdown: worker, conceal, and theme ink", async () => {
    const server = await startMockLlmProcess();

    try {
      const install = scratchDir("cli-dist-installed");
      const root = await unpackHostCli(install);
      const env = offlineChildEnv(join(install, "home"), server.proxyPort);

      // The control: this environment cannot reach the outside, and reaching
      // it provably goes through the guard. Until this holds, an `attempted:
      // false` verdict at the end means nothing.
      await proveNetworkGuard(env, server.modelPort);

      await provisionWorkspace(root, env, `http://127.0.0.1:${String(server.modelPort)}/v1`);

      const run = await chatSurface(root, env);


      // Conceal: every marker the text carries is gone from the frame. A
      // worker that never starts leaves all of them literal.
      expect(run.screen).toContain("two green lanes");
      expect(run.screen).not.toContain("**");
      expect(run.screen).not.toContain("###");
      expect(run.screen).not.toContain("`");
      expect(run.screen).toContain("worker bundle parser.worker.js");
      expect(run.screen).toContain("1. archive unpacked");
      expect(run.screen).toContain("2. TUI rendered");
      expect(run.screen).toContain("Heading marker");
      expect(run.screen).toContain("const PACKAGED = true;");

      // The grammar actually painted: the bold span carries the bold attribute
      // and the inline code span carries the theme's code ink — both emitted
      // only when tree-sitter answers.
      expect(run.raw).toContain("\x1b[1mtwo green lanes");
      expect(run.raw).toContain("\x1b[1mHeading marker");

      const codeInk = createThemeRegistry(BUILTIN_TUI_THEMES)
        .get(terminalFaceOf(DEFAULT_THEME).themeId).colors.well.code;

      expect(inkBefore(run.raw, "parser.worker.js")).toBe(codeInk);

      // Nothing the render needed came from the network: every asset the
      // worker asked for was already in the unpack dir.
      expect(await networkAttempted(server.modelPort)).toBe(false);
    } finally {
      server.stop();
    }
  });

  // The regression this guards: an archive without the worker files renders
  // the same turn with every marker literal — the state before this fix.
  test("a packaged chat without the worker ships raw markdown", async () => {
    const server = await startMockLlmProcess();

    try {
      const install = scratchDir("cli-dist-noworker");
      const root = await unpackHostCli(install);
      const env = offlineChildEnv(join(install, "home"), server.proxyPort);

      // Only files the runtime can resolve: what the bundled cli.js imported
      // with type: "file" — a stray parser.worker.js beside it is not proof.
      const workers = readdirSync(root)
        .filter((name) => /^parser\.worker-\w+\.js$/.test(name))
        .map((name) => join(root, name));

      expect(workers.length, "no emitted parser.worker-*.js in the unpack dir").toBeGreaterThan(0);

      for (const worker of workers) renameSync(worker, `${worker}.off`);

      try {
        await provisionWorkspace(root, env, `http://127.0.0.1:${String(server.modelPort)}/v1`);

        const run = await chatSurface(root, env, "report");

        expect(run.waits.find((wait) => !wait.met)).toMatchObject({ until: "gone", text: "**" });
        expect(run.screen).toContain("**two green lanes**");
        expect(run.screen).toContain("### Heading marker");
        expect(run.screen).toContain("`parser.worker.js`");
      } finally {
        for (const worker of workers) renameSync(`${worker}.off`, worker);
      }
    } finally {
      server.stop();
    }
  });
});

/**
 * The worker release artifact is ~29 MB and Cloudflare's per-file asset limit
 * is 25 MiB, which the CLI distribution row above already measures for the
 * tarballs it publishes. Staging this one beside them would fail the deploy at
 * asset upload, so it is published into R2 and streamed by the Worker at the
 * same public path; only the manifest and the checksum stay assets.
 */
describe("worker release artifact", () => {
  const MAX_ASSET_BYTES = 25 * 1024 * 1024;

  const VERSION = "0.0.0+deploytest";

  const ARTIFACT = `kinu-worker-${VERSION}.tar.gz`;

  let dist: string;

  beforeAll(async () => {
    dist = scratchDir("worker-release-test");
    mkdirSync(join(dist, "kinu", "assets"), { recursive: true });
    mkdirSync(join(dist, "client", "assets"), { recursive: true });
    mkdirSync(join(dist, "client", "downloads"), { recursive: true });
    writeFileSync(join(dist, "kinu", "index.js"), "export default { fetch() { return new Response('k'); } };\n");
    writeFileSync(join(dist, "kinu", "index.js.map"), "{}\n");
    writeFileSync(join(dist, "kinu", "wrangler.json"), "{}\n");
    writeFileSync(join(dist, "kinu", "assets", "chunk.js"), "export const a = 1;\n");
    // What the real build writes beside the modules and a release must never
    // carry: the plugin's copy of this checkout's local-dev secrets, and the
    // build's own index. And one member the runtime does load: a compiled
    // WebAssembly module.
    writeFileSync(join(dist, "kinu", ".dev.vars"), "CREDENTIAL_ENCRYPTION_KEY='not-for-the-public'\n");
    mkdirSync(join(dist, "kinu", ".vite"), { recursive: true });
    writeFileSync(join(dist, "kinu", ".vite", "manifest.json"), "{}\n");
    writeFileSync(join(dist, "kinu", "assets", "esbuild-abc.wasm"), new Uint8Array([0, 0x61, 0x73, 0x6d]));
    // The front Worker's build (front-config.ts): its one module, its source map and its derived config.
    mkdirSync(join(dist, "front"), { recursive: true });
    writeFileSync(join(dist, "front", "index.js"), "export default { fetch() { return new Response('f'); } };\n");
    writeFileSync(join(dist, "front", "index.js.map"), "{}\n");
    writeFileSync(join(dist, "front", "wrangler.json"), "{}\n");
    writeFileSync(join(dist, "client", "index.html"), "<!doctype html><title>k</title>\n");
    writeFileSync(join(dist, "client", "assets", "app.js"), "console.log('app');\n");
    writeFileSync(join(dist, "client", "downloads", "kinu-cli-linux-x64.tar.gz"), "not really a tarball\n");

    const build = await runToExit(["bun", join(REPO_ROOT, "scripts", "build-worker-release.ts"), VERSION, "deploytest", dist], { cwd: REPO_ROOT, env: childEnv() });

    expect(build.exitCode, build.stderr).toBe(0);
  });

  test("the tarball is not under the assets directory at all", () => {
    expect(existsSync(join(dist, "client", "downloads", ARTIFACT))).toBe(false);
    expect(existsSync(join(dist, "worker-release", ARTIFACT))).toBe(true);
  });

  test("what does stay an asset is under Cloudflare's per-file limit", () => {
    for (const name of ["release.json", `${ARTIFACT}.sha256`]) {
      const published = join(dist, "client", "downloads", name);

      expect(existsSync(published)).toBe(true);
      expect(statSync(published).size).toBeLessThan(MAX_ASSET_BYTES);
    }
  });

  test("the published checksum is the artifact's", () => {
    const stated = readFileSync(join(dist, "client", "downloads", `${ARTIFACT}.sha256`), "utf8").trim().split(/\s+/)[0];
    const measured = createHash("sha256").update(readFileSync(join(dist, "worker-release", ARTIFACT))).digest("hex");

    expect(stated).toBe(measured);
  });

  test("the artifact carries the worker's modules and the client's assets, and neither the maps nor the downloads", async () => {
    const listed = await runToExit(["tar", "-tzf", join(dist, "worker-release", ARTIFACT)]);
    const entries = listed.stdout.split("\n").filter((line) => line.trim() !== "");

    expect(entries).toContain("worker/index.js");
    expect(entries).toContain("worker/assets/esbuild-abc.wasm");
    expect(entries).toContain("front/index.js");
    expect(entries).toContain("client/index.html");
    expect(entries.some((entry) => entry.endsWith(".map"))).toBe(false);
    // The build stamp rides along (it is what `/api/health` answers `build`
    // from); the CLI tarballs beside it at kinu.run do not.
    expect(entries.filter((entry) => entry.startsWith("client/downloads/") && !entry.endsWith("/")))
      .toEqual(["client/downloads/kinu-version.json"]);
    expect(entries).toContain("release.json");
  });

  // Measured 2026-09-21: release 0.2.0+7cb7078c8 carried both, and the
  // `.dev.vars` was this checkout's local-dev root key, published to anyone
  // who installs. A member is what the runtime loads; scaffolding is not.
  test("the artifact carries no local-dev secrets and no build index, and the manifest names only modules", async () => {
    const listed = await runToExit(["tar", "-tzf", join(dist, "worker-release", ARTIFACT)]);
    const entries = listed.stdout.split("\n").filter((line) => line.trim() !== "");

    expect(entries.some((entry) => entry.endsWith(".dev.vars"))).toBe(false);
    expect(entries.some((entry) => entry.includes("/.vite/"))).toBe(false);
    expect(entries.some((entry) => entry.endsWith("wrangler.json"))).toBe(false);

    const manifest = parseReleaseManifest(readFileSync(join(dist, "client", "downloads", "release.json"), "utf8"));

    expect([...manifest.worker.modules].sort()).toEqual(["assets/chunk.js", "assets/esbuild-abc.wasm", "index.js"]);
    expect(manifest.front.modules).toEqual(["index.js"]);
    expect(manifest.files.map((file) => file.path).filter((path) => path.startsWith("worker/")).sort())
      .toEqual(["worker/assets/chunk.js", "worker/assets/esbuild-abc.wasm", "worker/index.js"]);
  });

  /**
   * The order is part of the artifact, not an accident of the tar line. The
   * Cloudflare door installs this with one pass of the stream and holds the
   * module set to the end, because a version is one multipart request
   * (`packages/core/src/deploy/steps.ts`). Modules first would mean holding
   * them through every asset, which is the difference between a peak set by
   * the largest member and one set by the release.
   */
  test("every asset comes before every module", async () => {
    const listed = await runToExit(["tar", "-tzf", join(dist, "worker-release", ARTIFACT)]);
    const entries = listed.stdout.split("\n").filter((line) => line.trim() !== "");
    const lastAsset = entries.reduce((last, entry, at) => (entry.startsWith("client/") ? at : last), -1);
    const firstModule = entries.findIndex((entry) => entry.startsWith("worker/") || entry.startsWith("front/"));

    expect(lastAsset).toBeGreaterThan(-1);
    expect(firstModule).toBeGreaterThan(lastAsset);
  });
});
