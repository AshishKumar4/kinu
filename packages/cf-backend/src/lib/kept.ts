/**
 * What this client showed last, drawn at once as the same thing opens again and replaced as the server answers. A page
 * names no store and keeps nothing past itself; the app names one on the phone (`apps/phone`), so a chat read yesterday
 * is on screen before its socket is.
 */
import * as v from 'valibot';
import { tolerate } from '@kinu.run/core/obs';

export interface KeptStore {
  /** The text kept at `path`, answered at once; null for none. */
  readonly read: (path: readonly string[]) => string | null;
  readonly write: (path: readonly string[], text: string) => void;
}

let store: KeptStore | null = null;

export function keepOn(named: KeptStore): void {
  store = named;
}

export function keep(path: readonly string[], text: string): void {
  store?.write(path, text);
}

/** What was kept at `path`; undefined for nothing, or for what an older client kept in another shape. */
export function kept<Schema extends v.GenericSchema>(path: readonly string[], schema: Schema): v.InferOutput<Schema> | undefined {
  const text = store?.read(path) ?? null;

  if (text === null) return undefined;
  const read = v.safeParse(schema, tolerate<unknown>(() => JSON.parse(text), 'malformed-input'));

  return read.success ? read.output : undefined;
}
