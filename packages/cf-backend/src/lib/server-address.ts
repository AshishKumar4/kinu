/**
 * Where this client's Kinu is. A page is served by its own Kinu, so it names none and asks by path; the phone app
 * (`apps/phone`) names the one its owner signed in to, before anything asks.
 */
let named: URL | null = null;

/** From here on every request and socket goes to the Kinu at `origin`; null goes back to the page's own. */
export function nameServer(origin: string | null): void {
  named = origin === null ? null : new URL(origin);
}

function server(): URL {
  return named ?? new URL(window.location.origin);
}

/** A route of this client's Kinu, as `fetch` and an image take it. */
export function serverUrl(path: string): string {
  return named === null ? path : new URL(path, named).toString();
}

/** What a request says of where it began. A browser says it itself, and lets no page say it. */
export function serverHeaders(): Readonly<Record<string, string>> {
  return named === null ? {} : { origin: named.origin };
}

/** The address a report names: the page's own. The phone app has none, so what it shows stands for it. */
export function reportedPath(shown: string): string {
  return named === null ? window.location.pathname : shown;
}

/** Where its sockets open, as the Agents SDK takes it. */
export function socketAddress() {
  const { host, protocol } = server();

  return { host, protocol: protocol === "https:" ? "wss" : "ws" } as const;
}

/** A route's socket. */
export function socketUrl(path: string): string {
  const { host, protocol } = socketAddress();

  return `${protocol}://${host}${path}`;
}
