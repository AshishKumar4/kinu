import { namedServer } from '@kinu.run/core/utils/server-address';

/** The address a report names: the page's own. The phone app has none, so what it shows stands for it. */
export function reportedPath(shown: string): string {
  return namedServer() === null ? window.location.pathname : shown;
}

/** Where this client's sockets open, as the Agents SDK takes it. */
export function socketAddress() {
  const { host, protocol } = namedServer() ?? window.location;

  return { host, protocol: protocol === 'https:' ? 'wss' : 'ws' } as const;
}

/** A route's socket. */
export function socketUrl(path: string): string {
  const { host, protocol } = socketAddress();

  return `${protocol}://${host}${path}`;
}
