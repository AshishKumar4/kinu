/**
 * Where this client's Kinu is. A page is served by its own Kinu, so it names none and asks by path; the phone app
 * (`apps/phone`) names the one its owner signed in to, before anything asks.
 */
let named: URL | null = null;

/** From here on every request and socket goes to the Kinu at `origin`; null goes back to the page's own. */
export function nameServer(origin: string | null): void {
  named = origin === null ? null : new URL(origin);
}

/** The Kinu this client named; null on a page, whose own origin it is. */
export function namedServer(): URL | null {
  return named;
}

/** A route of this client's Kinu, as `fetch` and an image take it. */
export function serverUrl(path: string): string {
  return named === null ? path : new URL(path, named).toString();
}

/** What a request says of where it began. A browser says it itself, and lets no page say it. */
export function serverHeaders(): Readonly<Record<string, string>> {
  return named === null ? {} : { origin: named.origin };
}
