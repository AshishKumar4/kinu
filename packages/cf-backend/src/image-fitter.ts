/**
 * Cloudflare Images as the workspace's image fitter: an image larger than Claude 4.7+ reads natively is scaled down to
 * that size (`provider.anthropic.image_long_edge`, `…image_visual_tokens`) and written as WebP, so a chat's steps carry
 * what a model reads and no more. The transform runs in the Images service, not in this isolate, so a 12 MP photo never
 * costs the workspace its decoded pixels.
 */

import { Effect } from 'effect';
import * as v from 'valibot';
import { FITTED_MEDIA_TYPE, PLATFORM_LIMITS, type ImageFitter } from '@kinu.run/core';
import { attempt, settle } from '@kinu.run/core/obs';

const LONG_EDGE = PLATFORM_LIMITS['provider.anthropic.image_long_edge'].value;

/** Claude's image tokens are width × height / 750 (vision docs), so its token bound is a pixel bound. */
const PIXELS = PLATFORM_LIMITS['provider.anthropic.image_visual_tokens'].value * 750;

/** WebP at the Images service's own default quality, which keeps a screenshot's text legible. */
const QUALITY = 85;

/** The Images service's answer for bytes that are not an image (`ImagesBinding.info`'s documented 9412). */
const NotAnImageSchema = v.looseObject({ code: v.literal(9412) });

/** The bytes as the binding reads them, without a copy. */
function stream(bytes: Uint8Array): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });
}

/** The largest size within both bounds that keeps the image's shape; `null` where it already fits. */
function fittedSize(width: number, height: number): { width: number; height: number } | null {
  const scale = Math.min(1, LONG_EDGE / Math.max(width, height), Math.sqrt(PIXELS / (width * height)));

  return scale >= 1 ? null : { width: Math.floor(width * scale), height: Math.floor(height * scale) };
}

export function imagesFitter(images: ImagesBinding): ImageFitter {
  return (bytes) => settle(Effect.gen(function* () {
    // Bytes named an image that are not one are shown as they came; the model's own refusal then says what they are.
    const info = yield* Effect.catchIf(
      attempt({ doing: 'reading an image\'s size', otherwise: 'io' }, async () => await images.info(stream(bytes))),
      (error) => v.safeParse(NotAnImageSchema, error.cause).success,
      () => Effect.succeed(null),
    );

    if (info === null || !('width' in info)) return null;
    const size = fittedSize(info.width, info.height);

    if (size === null) return null;

    const fitted = yield* attempt({ doing: 'fitting an image to what a model reads', otherwise: 'io' }, async () => {
      const output = await images.input(stream(bytes)).transform({ ...size, fit: 'scale-down' }).output({ format: FITTED_MEDIA_TYPE, quality: QUALITY });

      return new Uint8Array(await output.response().arrayBuffer());
    });

    return { bytes: fitted, mediaType: FITTED_MEDIA_TYPE };
  }));
}
