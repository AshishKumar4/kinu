import type { MiddlewareHandler } from 'hono';
import { platformTheme, wearing, type PlatformThemeEnv } from '@kinu.run/core';

/** For the addresses that answer pages of Kinu's own and nothing a person made: each wears the platform's theme. */
export const inPlatformTheme: MiddlewareHandler<{ Bindings: PlatformThemeEnv }> = async (c, next) => {
  await next();

  if (c.res.headers.get('content-type')?.includes('text/html') === true) c.res = wearing(c.res, await platformTheme(c.env));
};
