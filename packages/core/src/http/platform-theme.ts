/**
 * The theme a deployment's admin sets for whoever has picked none, signed out or in. A person's own pick stands over it
 * (`user_config`), and Kinu's own default stands under it. It is one key the admin page writes and every page reads near
 * its reader, so a change reaches everywhere within {@link KEPT_SECONDS}.
 */
import { Effect } from 'effect';
import { attempt, diagnostics, settle } from '../obs';
import { DEFAULT_THEME, themeNamed, type ThemeName } from '../web/theme';

const PLATFORM_THEME_KEY = 'platform-theme';

/** How long a location keeps what it read. */
const KEPT_SECONDS = 300;

export interface PlatformThemeEnv {
  readonly AUTH_KV?: {
    get(key: string, options?: { readonly cacheTtl?: number }): Promise<string | null>;
  };
}

/** A theme is only a look: a read that fails is logged and the page is served in Kinu's own, never refused. */
export function platformTheme(env: PlatformThemeEnv): Promise<ThemeName> {
  const read = attempt({ doing: "reading the platform's theme", otherwise: 'unavailable' }, async () => env.AUTH_KV?.get(PLATFORM_THEME_KEY, { cacheTtl: KEPT_SECONDS }) ?? null);

  return settle(Effect.match(read, {
    onSuccess: (stored) => themeNamed(stored) ?? DEFAULT_THEME,
    onFailure: (failure) => {
      diagnostics.failure('app.platform_theme_read_failed', failure);

      return DEFAULT_THEME;
    },
  }));
}

/** The admin's choice, from the admin page alone (`platform.theme`). */
export async function setPlatformTheme(kv: { put(key: string, value: string): Promise<void> }, theme: ThemeName): Promise<void> {
  await kv.put(PLATFORM_THEME_KEY, theme);
}

/** A page of Kinu's own, wearing `theme` where it names none; Kinu's own default needs no name. */
export function wearing(response: Response, theme: ThemeName): Response {
  if (theme === DEFAULT_THEME) return response;

  return new HTMLRewriter().on('html', {
    element(element) {
      if (!element.hasAttribute('data-theme')) element.setAttribute('data-theme', theme);
    },
  }).transform(response);
}
