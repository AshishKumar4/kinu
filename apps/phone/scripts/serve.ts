#!/usr/bin/env bun
/**
 * The app in a browser, against a real Kinu, for working on it and for its tests: what the phone runs, on this PC.
 *
 *   bun scripts/serve.ts [--dir build/web | --metro 8081] [--port 8090] [--account scripted]
 *
 * The page and Kinu share this address, so a browser's own rules hold: the page asks by path, and what belongs to Kinu
 * goes on to KINU_EVAL_ORIGIN (kinu.run) as the named test account, whose session this process holds.
 */
import { join, resolve } from 'node:path';
import type { ServerWebSocket } from 'bun';

const app = resolve(import.meta.dir, '..');

export interface Served { readonly url: string; readonly stop: () => Promise<void> }

interface Relay { readonly to: string; upstream: WebSocket | null; readonly held: (string | Uint8Array<ArrayBuffer>)[] }

/** What Kinu answers; every other address is the app's. */
const KINU = /^\/(api|agents|auth|login)(\/|$)/u;

/** The test account's session on `origin`, by the exchange every test page signs in with. */
async function session(origin: string, account: string): Promise<string> {
  const secret = process.env['KINU_EVAL_WEB_IDENTITY'];

  if (secret === undefined || secret === '') throw new Error('KINU_EVAL_WEB_IDENTITY is not set, so nobody can sign in');

  const answer = await fetch(`${origin}/api/auth/dev-session`, {
    method: 'POST', headers: { 'x-kinu-dev-identity-secret': secret, ...(account !== '' && { 'x-kinu-dev-identity-account': account }) },
  });

  const cookie = answer.headers.get('set-cookie')?.split(';')[0];

  if (!answer.ok || cookie === undefined) throw new Error(`${origin} answered the sign-in with ${String(answer.status)}`);

  return cookie;
}

export async function serve(at: { readonly origin: string; readonly account: string; readonly port: number; readonly page: { readonly dir: string } | { readonly metro: number } }): Promise<Served> {
  const cookie = await session(at.origin, at.account);
  const signed = { cookie, origin: at.origin };

  const server = Bun.serve<Relay>({
    port: at.port,
    idleTimeout: 255,
    async fetch(request, self) {
      const url = new URL(request.url);
      const kinu = KINU.test(url.pathname);

      if (kinu && request.headers.get('upgrade') === 'websocket') {
        const to = `${at.origin.replace(/^http/u, 'ws')}${url.pathname}${url.search}`;

        return self.upgrade(request, { data: { to, upstream: null, held: [] } }) ? undefined : new Response('not a socket', { status: 400 });
      }

      if (kinu) {
        const headers = new Headers(request.headers);

        for (const name of ['host', 'referer', 'accept-encoding']) headers.delete(name);
        headers.set('cookie', signed.cookie);
        headers.set('origin', signed.origin);
        const answer = await fetch(`${at.origin}${url.pathname}${url.search}`, { method: request.method, headers, body: request.body, redirect: 'manual' });
        const shown = new Headers(answer.headers);

        for (const name of ['content-encoding', 'content-length', 'set-cookie']) shown.delete(name);

        return new Response(answer.body, { status: answer.status, headers: shown });
      }

      if (url.pathname === '/near.woff2') return new Response(Bun.file(resolve(app, '../../packages/cf-backend/public/assets/fonts/inter-latin-opsz.woff2')));

      if ('metro' in at.page) return fetch(`http://localhost:${String(at.page.metro)}${url.pathname}${url.search}`, { headers: request.headers });
      const file = Bun.file(join(at.page.dir, url.pathname === '/' ? 'index.html' : url.pathname));

      return new Response(await file.exists() ? file : Bun.file(join(at.page.dir, 'index.html')));
    },
    websocket: {
      open(socket: ServerWebSocket<Relay>) {
        // Bun's socket takes headers; the browser's types, which puppeteer brings along, know of none.
        const upstream: unknown = Reflect.construct(WebSocket, [socket.data.to, { headers: signed } satisfies Bun.WebSocketOptions]);

        if (!(upstream instanceof WebSocket)) return;

        upstream.binaryType = 'arraybuffer';
        socket.data.upstream = upstream;
        upstream.addEventListener('open', () => { for (const each of socket.data.held.splice(0)) upstream.send(each); });
        upstream.addEventListener('message', ({ data }) => { socket.send(data); });
        upstream.addEventListener('close', ({ code, reason }) => { socket.close(code === 1005 || code === 1006 ? 1011 : code, reason); });
      },
      message(socket, data) {
        if (socket.data.upstream?.readyState === WebSocket.OPEN) socket.data.upstream.send(typeof data === 'string' ? data : new Uint8Array(data));
        else socket.data.held.push(typeof data === 'string' ? data : new Uint8Array(data));
      },
      close(socket) { socket.data.upstream?.close(); },
    },
  });

  return { url: `http://localhost:${String(server.port)}`, stop: () => server.stop(true) };
}

if (import.meta.main) {
  const flag = (name: string, fallback: string) => { const at = process.argv.indexOf(`--${name}`);

 return at < 0 ? fallback : process.argv[at + 1] ?? fallback; };

  const metro = flag('metro', '');

  const served = await serve({
    origin: process.env['KINU_EVAL_ORIGIN'] ?? 'https://kinu.run', account: flag('account', 'scripted'), port: Number(flag('port', '8090')),
    page: metro === '' ? { dir: resolve(app, flag('dir', 'build/web')) } : { metro: Number(metro) },
  });

  console.log(`${served.url} is the app as ${flag('account', 'scripted')}`);
}
