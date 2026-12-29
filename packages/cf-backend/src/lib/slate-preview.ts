/** Where a slate is served and what is known of it, read from `previewSlate`'s answer. */
import * as v from "valibot";
import type { SlateCallResult } from "@kinu.run/core";

/** `sized`: the page reports its own height, as every page kinu:slate serves does; a slate's own server does not. */
/** `broken`: its latest source does not build, and this URL serves the last that did. */
const SlatePreviewSchema = v.strictObject({
  url: v.string(),
  port: v.number(),
  sized: v.boolean(),
  title: v.optional(v.string()),
  broken: v.optional(v.string()),
});

export type SlatePreview = v.InferOutput<typeof SlatePreviewSchema>;

/** Why a slate is not shown, said in the product's words: its own files at fault, or anything else as it came. */
function refusalWords(id: string, refusal: { readonly reason: string; readonly error: string }): string {
  return refusal.reason === "bad_input" ? `${id} has a build error, and no working version to show yet.` : `${refusal.reason}: ${refusal.error}`;
}

export function slatePreview(id: string, result: SlateCallResult): { readonly preview: SlatePreview } | { readonly refusal: string } {
  if (!result.ok) return { refusal: refusalWords(id, result) };
  const parsed = v.safeParse(SlatePreviewSchema, result.value);

  return parsed.success ? { preview: parsed.output } : { refusal: `The Slate "${id}" answered an invalid preview URL.` };
}
