/**
 * The one module-graph walker: which files a file loads, resolved the way the
 * runtime resolves them.
 *
 * Extracted from `scripts/client-graph.ts`, which walked the browser entries
 * with a resolver of its own, so that the ladder's input-closure derivation
 * (`scripts/ladder-closure.ts`) reads the graph through the same edges and the
 * same resolution rather than a second walker that could disagree with the
 * first. Two walkers over one tree is the drift `gate:set-equality` exists to
 * refuse, one level up.
 *
 * Edges: `import … from`, `export … from`, `export * from`, literal `import()`,
 * literal `require()`, and literal `import.meta.resolve()`. Each edge carries
 * its kind — `value`, `type` (erased under `verbatimModuleSyntax`), or `text`
 * (Markdown imported `with { type: 'text' }`, data in Bun, esbuild and the Vite
 * prompt transform) — and the caller decides which kinds to follow. A dynamic
 * import over anything but a string literal is reported as COMPUTED rather than
 * dropped: a walker that drops it shrinks the graph in silence, which is what a
 * cache must never do. The one exception is a template whose fixed start is
 * `data:`: that URL is the module's own text, built from values the graph
 * already holds, and it loads no file whatever follows the scheme.
 *
 * Resolution follows relative paths, tsconfig `paths` aliases from the nearest
 * governing tsconfig, and workspace package subpath maps. A workspace package
 * whose exports map is conditional (the vendored `packages/agent-core`) cannot
 * be entered and is returned as a PACKAGE so a caller can hash all of it. A
 * local specifier that names no file is UNRESOLVED, never a leaf.
 */

import * as v from 'valibot';
import { parseJsonc } from './jsonc';
import { moduleEdges } from './module-edges';
import { isParseable } from './sources';
import { IMPORT_CANDIDATES, collapsePath, parse } from './syntax';
import { workspaceGlobMatches } from './undeclared-imports';

export interface PackageDir {
  /** Repo-relative directory with a trailing slash. */
  readonly directory: string;
  /** Subpath map; `undefined` when the manifest's map is conditional and the
   *  package cannot be entered file by file. */
  readonly exports: Readonly<Record<string, string>> | undefined;
  readonly main: string | undefined;
}

const FlatExports = v.record(v.string(), v.string());

const ManifestSchema = v.object({
  name: v.optional(v.string()),
  main: v.optional(v.string()),
  exports: v.optional(v.record(v.string(), v.unknown()), {}),
  workspaces: v.optional(v.array(v.string()), []),
});

/**
 * Workspace package dirs by name, read from the manifests the root's
 * `workspaces` globs claim. Never written down beside them: a renamed package
 * or a repointed subpath repoints every walker instead of silently misreading.
 */
export function readWorkspace(manifests: ReadonlyMap<string, string>): ReadonlyMap<string, PackageDir> {
  const rootText = manifests.get('package.json');

  if (rootText === undefined) throw new Error('import-graph: no root package.json in the corpus');
  const rootManifest = v.parse(ManifestSchema, JSON.parse(rootText));
  const out = new Map<string, PackageDir>();

  for (const [file, text] of manifests) {
    if (file === 'package.json' || !file.endsWith('/package.json')) continue;
    const directory = file.slice(0, -'package.json'.length);

    if (!rootManifest.workspaces.some((glob) => workspaceGlobMatches(glob, directory.slice(0, -1)))) continue;
    const parsed = v.parse(ManifestSchema, JSON.parse(text));

    if (parsed.name === undefined) continue;
    // A flat map is `{ '.': './x.ts' }`; a conditional one nests objects per
    // condition, which this resolver does not model and so does not enter.
    const flat = v.safeParse(FlatExports, parsed.exports);
    const exports = flat.success ? flat.output : undefined;

    out.set(parsed.name, { directory, exports, main: parsed.main });
  }

  return out;
}

export interface Alias {
  /** Directory (trailing slash, `''` for the root) whose files the alias governs. */
  readonly under: string;
  /** The specifier prefix before the pattern's `*`, or the whole specifier. */
  readonly prefix: string;
  /** Repo-relative replacement for that prefix. */
  readonly target: string;
  /** The pattern has no `*`: it names one module. */
  readonly whole: boolean;
}

const TsconfigSchema = v.object({
  compilerOptions: v.optional(v.object({
    paths: v.optional(v.record(v.string(), v.array(v.string())), {}),
  }), { paths: {} }),
});

/** Every `paths` alias a tracked tsconfig declares, keyed by the directory it
 *  governs, so `@/x` in cf-backend resolves through cf-backend's own file. */
export function readAliases(tsconfigs: ReadonlyMap<string, string>): readonly Alias[] {
  const aliases: Alias[] = [];

  for (const [file, text] of tsconfigs) {
    if (!file.endsWith('tsconfig.json')) continue;
    const under = file.slice(0, -'tsconfig.json'.length);
    const { compilerOptions } = parseJsonc(text, TsconfigSchema, file);

    for (const [pattern, targets] of Object.entries(compilerOptions.paths)) {
      // What a build writes is no source: the alias names the module it was built from beside it.
      const target = targets.find((each) => !each.startsWith('./build/'));

      if (target === undefined) continue;

      if (!pattern.includes('*')) aliases.push({ under, prefix: pattern, target: collapsePath(`${under}${target}`), whole: true });
      else if (pattern.endsWith('*') && target.endsWith('/*')) aliases.push({ under, prefix: pattern.slice(0, -1), target: collapsePath(`${under}${target.slice(0, -1)}`), whole: false });
    }
  }

  return aliases.sort((a, b) => b.prefix.length - a.prefix.length);
}

/** The alias governing `specifier` written in `from`, if any: the longest prefix declared by a tsconfig above it. */
export function aliasFor(specifier: string, from: string, aliases: readonly Alias[]): Alias | undefined {
  return aliases.find((entry) => (entry.whole ? specifier === entry.prefix : specifier.startsWith(entry.prefix)) && from.startsWith(entry.under));
}

/** Extensions that are data, never a module to walk, when the universe does
 *  not hold them. Markdown is deliberately absent: without `with { type:
 *  'text' }` a `.md` import is a module import of prose, and reporting it as
 *  data would hide the edge. */
const ASSET = /\.(css|json|svg|png|webp|woff2|wgsl)$/;

export type Resolution =
  /** Third-party code, a builtin, a scheme-qualified runtime, or a data asset
   *  outside the universe: nothing past it is this tree. */
  | { readonly kind: 'leaf' }
  /** A parseable file in the universe. */
  | { readonly kind: 'file'; readonly path: string }
  /** A file in the universe that is data, not a module: hashed, not walked. */
  | { readonly kind: 'asset'; readonly path: string }
  /** A workspace package the resolver cannot enter. */
  | { readonly kind: 'package'; readonly directory: string }
  /** A local specifier naming nothing the universe holds. */
  | { readonly kind: 'unresolved'; readonly why: string };

function found(path: string): Resolution {
  return isParseable(path) ? { kind: 'file', path } : { kind: 'asset', path };
}

/** One specifier to resolve, and the corpus it is resolved against. Strict
 *  resolution refuses what loose resolution is willing to call a leaf. */
export interface ResolutionRequest {
  readonly specifier: string;
  readonly from: string;
  readonly universe: ReadonlySet<string>;
  readonly workspace: ReadonlyMap<string, PackageDir>;
  readonly aliases: readonly Alias[];
  readonly strict?: boolean;
}

/** A declaration file answers a type-only import the way TypeScript resolves
 *  one (`./env` → `./env.d.ts`); no runtime import can name one, so it comes
 *  after every source candidate. */
const DECLARATION_CANDIDATE = '.d.ts';

function probe(base: string, request: ResolutionRequest): Resolution {
  const { from, specifier, universe, strict = false } = request;
  const collapsed = collapsePath(base);
  const candidate = [...IMPORT_CANDIDATES, DECLARATION_CANDIDATE].map((suffix) => collapsed + suffix).find((path) => universe.has(path));

  if (candidate !== undefined) return found(candidate);

  if (!strict && ASSET.test(collapsed)) return { kind: 'leaf' };

  return { kind: 'unresolved', why: `${from} names ${specifier}, which resolves to no parsed source` };
}

/** Resolve one specifier from one importing file. */
export function resolveSpecifier(request: ResolutionRequest): Resolution {
  const { specifier, from, workspace, aliases, universe, strict = false } = request;

  // A path into `node_modules` is a dependency: the lock stands for it, so it
  // is a leaf under both readings. A query or fragment is a bundler feature
  // the resolver does not model, and a closure must not guess at it.
  if (specifier.includes('/node_modules/')) return { kind: 'leaf' };

  if (specifier.includes('?') || specifier.includes('#')) {
    return strict
      ? { kind: 'unresolved', why: `${from} names ${specifier}, whose runtime resolution is not modeled` }
      : { kind: 'leaf' };
  }

  // An alias BEFORE the workspace branch: `@/` also starts with `@`, and
  // treating it as a package name drops the whole aliased subgraph as leaves.
  const alias = aliasFor(specifier, from, aliases);

  if (alias !== undefined) return probe(`${alias.target}/${specifier.slice(alias.prefix.length)}`, request);

  if (specifier.startsWith('@') || (!specifier.startsWith('.') && !specifier.startsWith('/') && !specifier.includes(':'))) {
    // A scoped name is two segments (`@kinu.run/core`); an unscoped one is
    // one. Splitting on the first slash turns the scope into the name and
    // every workspace lookup misses.
    const segments = specifier.split('/');
    const name = specifier.startsWith('@') ? segments.slice(0, 2).join('/') : segments[0] ?? specifier;
    const rest = `.${specifier.slice(name.length)}`;
    const pkg = workspace.get(name);

    if (pkg === undefined) return { kind: 'leaf' };

    // A conditional exports map picks a file the resolver does not model, but
    // whichever it picks is under the package directory: the whole directory
    // is a sound over-approximation under both readings.
    if (pkg.exports === undefined) return { kind: 'package', directory: pkg.directory };
    const target = pkg.exports[rest] ?? (rest === '.' ? pkg.main : undefined);

    if (target === undefined) return { kind: 'unresolved', why: `${from} names ${specifier}, which is no subpath of ${name}` };
    const candidate = `${pkg.directory}${target.startsWith('./') ? target.slice(2) : target}`;

    if (!universe.has(candidate)) {
      return { kind: 'unresolved', why: `${from} names ${specifier}, which resolves to ${candidate} outside the corpus` };
    }

    return found(candidate);
  }

  if (strict && specifier.startsWith('/')) {
    return { kind: 'unresolved', why: `${from} imports an absolute path outside repository resolution: ${specifier}` };
  }

  if (!specifier.startsWith('.')) return { kind: 'leaf' };

  return probe(`${from.slice(0, from.lastIndexOf('/') + 1)}/${specifier}`, request);
}

/** Shared cycle-safe traversal. The visitor chooses whether an edge belongs
 * to a runtime graph or an input graph; resolution and traversal stay shared. */
export function walkModules(
  entries: readonly string[],
  visit: (file: string, chain: readonly string[]) => readonly { readonly path: string; readonly line: number }[],
): void {
  const seen = new Set<string>();
  const pending: { file: string; chain: readonly string[] }[] = entries.map((file) => ({ file, chain: [] })).reverse();

  while (pending.length > 0) {
    const next = pending.pop();

    if (next === undefined || seen.has(next.file)) continue;
    seen.add(next.file);
    const edges = visit(next.file, next.chain);

    for (const edge of [...edges].reverse()) {
      pending.push({ file: edge.path, chain: [...next.chain, `${next.file}:${String(edge.line)}`] });
    }
  }
}

/** What a closure resolves against: the tracked files, the workspace, the aliases, and a reader for a file's text. */
export interface ClosureRequest {
  readonly universe: ReadonlySet<string>;
  readonly workspace: ReadonlyMap<string, PackageDir>;
  readonly aliases: readonly Alias[];
  readonly read: (file: string) => string;
}

/** The files one module loads at runtime, each with the line naming it, and the edges it could not follow. */
export interface RuntimeImports {
  readonly files: readonly { readonly path: string; readonly line: number }[];
  readonly unfollowed: readonly string[];
}

/** What a closure walk reached, and the edges it could not follow to a file. */
export interface RuntimeGraph {
  readonly files: ReadonlySet<string>;
  /** `file:line specifier` for a computed import, a query the resolver does not model, or a package entered only by its
   *  export conditions: loaded at runtime, but by no file the walk can name. */
  readonly unfollowed: readonly string[];
}

/** The parseable files one file loads at runtime, by value edges only: a type import is erased and a text import is
 *  data. Resolved strictly; a local edge naming no file throws, since a dropped edge shrinks a closure in silence. */
export function runtimeImports(file: string, request: ClosureRequest): RuntimeImports {
  const { edges, computed } = moduleEdges(parse(file, request.read(file)));
  const unfollowed = computed.map((line) => `${file}:${String(line)} a computed import`);

  const files = edges.filter((edge) => edge.kind === 'value').flatMap((edge) => {
    const next = resolveSpecifier({ ...request, specifier: edge.specifier, from: file, strict: true });

    if (next.kind === 'unresolved' && (edge.specifier.includes('?') || edge.specifier.includes('#'))) {
      unfollowed.push(`${file}:${String(edge.line)} ${edge.specifier}`);

      return [];
    }

    if (next.kind === 'unresolved') throw new Error(next.why);

    if (next.kind === 'package') unfollowed.push(`${file}:${String(edge.line)} ${edge.specifier} (${next.directory})`);

    return next.kind === 'file' ? [{ path: next.path, line: edge.line }] : [];
  });

  return { files, unfollowed };
}

/** Every parseable file `entries` load at runtime that `enters` admits, entries included. A file `enters` refuses is
 *  neither held nor walked through. */
export function runtimeClosure(
  entries: readonly string[], request: ClosureRequest, enters: (file: string) => boolean = () => true,
): RuntimeGraph {
  const files = new Set<string>();
  const unfollowed: string[] = [];

  walkModules(entries, (file) => {
    if (!enters(file)) return [];
    files.add(file);
    const imports = runtimeImports(file, request);

    unfollowed.push(...imports.unfollowed);

    return imports.files;
  });

  return { files, unfollowed };
}
