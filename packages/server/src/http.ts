/** HTTP front: serves the game page and a small JSON API with server-sent events. */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { isIP, isIPv6 } from 'node:net';
import { Limiter } from './limiter.ts';
import { RoomError, type Rooms } from './rooms.ts';

const MAX_BODY = 4096;
/** A live stream with this much unread data waiting is cut; the browser reconnects and catches up. */
const MAX_BACKLOG = 128 * 1024;
/** A request must have arrived in full within this time. Live streams are answers, so they may last. */
const PATIENCE = 15_000;
/** A connection on which nothing moves for this long is closed. Live streams send a ping well before that. */
const SILENCE = 60_000;

/** Thrown when a visitor asks too often. */
class TooMany extends Error {
  wait: number;
  constructor(wait: number) { super('tooManyRequests'); this.wait = wait; }
}
function charge(limiter: Limiter, visitor: string) {
  const wait = limiter.take(visitor);
  if (wait) throw new TooMany(wait);
}

async function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  if (!req.headers['content-type']?.startsWith('application/json')) throw new RoomError('badRequest');
  let text = '';
  try {
    for await (const chunk of req) {
      text += chunk;
      if (text.length > MAX_BODY) throw new RoomError('badRequest');
    }
  } catch { throw new RoomError('badRequest'); } // too long, or the visitor hung up halfway
  try {
    const value = JSON.parse(text);
    if (value && typeof value === 'object') return value;
  } catch { /* handled below */ }
  throw new RoomError('badRequest');
}

const PRIVATE = /^(0:0:0:0:0:0:0:1$|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|f[cd][0-9a-f]{2}:)/i;

/** One address in one spelling: IPv4 inside IPv6 becomes plain IPv4, other IPv6 its eight groups. */
function plain(address: string): string {
  const bare = address.replace(/%.*$/, '');
  if (!isIPv6(bare)) return bare;
  // URL writes every IPv6 address the same way: lower case, no dots, zeros shortened to "::".
  const [head, tail] = new URL(`http://[${bare}]`).hostname.slice(1, -1).split('::').map((part) => part.split(':').filter(Boolean));
  const groups = tail ? [...head!, ...Array<string>(8 - head!.length - tail.length).fill('0'), ...tail] : head!;
  if (groups.slice(0, 6).join(':') !== '0:0:0:0:0:ffff') return groups.join(':');
  return groups.slice(6).flatMap((g) => [parseInt(g, 16) >> 8, parseInt(g, 16) & 255]).join('.');
}

/**
 * Who is asking, for the limits. X-Forwarded-For can be written by anyone, so it counts only when the
 * owner says a proxy is in front (TRUST_PROXY=1) and the connection comes from a private address, as
 * Caddy's does; the proxy adds the real address at the end. One IPv6 household or server has a whole
 * /64 network of addresses to pick from, so those count as one visitor.
 */
export function visitorOf(remote: string | undefined, forwarded: string | string[] | undefined, trustProxy: boolean): string {
  let address = plain(remote ?? '');
  const last = String(forwarded ?? '').split(',').pop()!.trim();
  if (trustProxy && isIP(last) && PRIVATE.test(address)) address = plain(last);
  return address.includes(':') ? `${address.split(':').slice(0, 4).join(':')}::/64` : address;
}

function json(res: ServerResponse, status: number, value: unknown) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(value));
}

export interface ServerOptions {
  /** A reverse proxy is the only way in, so its X-Forwarded-For can be believed. */
  trustProxy?: boolean;
  /** Milliseconds a request may take to arrive. */
  patience?: number;
  /** Requests per visitor: how many at once, and how many a second come back. For tests that hurry. */
  budget?: [burst: number, perSecond: number];
}

export function makeServer(rooms: Rooms, page: () => string, { trustProxy = false, patience = PATIENCE, budget = [40, 10] }: ServerOptions = {}) {
  // Per visitor. A family behind one address shares these, so they are far above what a game needs.
  const requests = new Limiter(...budget);
  const newGames = new Limiter(5, 1 / 20);
  /** Tries at a game's code: every join, and anything else that names a game without having a seat in it. */
  const codes = new Limiter(12, 1 / 5);
  /** Unexpected errors written to the log, so that nobody can fill the disk with them. */
  const reports = new Limiter(20, 1 / 60);
  const report = (e: unknown) => { if (!reports.take('')) console.error(e); };
  let hinted = trustProxy;

  const server = createServer({ connectionsCheckingInterval: patience / 5 }, async (req, res) => {
    try {
      if (!URL.canParse(req.url ?? '/', 'http://local')) return json(res, 400, { error: 'badRequest' });
      const url = new URL(req.url ?? '/', 'http://local');
      const [, api, resource, code, verb] = url.pathname.split('/');
      if (req.method === 'GET' && url.pathname === '/') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' });
        return res.end(page());
      }
      if (api !== 'api') return json(res, 404, { error: 'notFound' });
      if (req.method === 'GET' && resource === 'health') return json(res, 200, { ok: true });
      const forwarded = req.headers['x-forwarded-for'];
      if (forwarded && !hinted) {
        hinted = true;
        console.warn('A request came through a proxy, but TRUST_PROXY is not set: everyone behind it counts as one visitor (see README, "Host it").');
      }
      const visitor = visitorOf(req.socket.remoteAddress, forwarded, trustProxy);
      charge(requests, visitor);
      if (resource !== 'rooms') return json(res, 404, { error: 'notFound' });
      /** Runs something that needs a seat. Without one it is a try at the code, whichever way it failed. */
      const seated = <T>(run: () => T): T => {
        try { return run(); } catch (e) {
          if (e instanceof RoomError && (e.message === 'noRoom' || e.message === 'notSeated')) charge(codes, visitor);
          throw e;
        }
      };

      if (req.method === 'GET' && code && verb === 'events') {
        // The token is a credential: it travels in a header, never in the URL (which ends up in logs).
        const token = /^Bearer (\S+)$/.exec(req.headers.authorization ?? '')?.[1] ?? null;
        seated(() => rooms.snapshot(code, token)); // fail before the stream opens
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no' });
        const write = (text: string) => {
          if (res.destroyed) return;
          if (res.writableLength > MAX_BACKLOG) res.destroy();
          else res.write(text);
        };
        const stop = rooms.watch(code, token, (s) => write(`data: ${JSON.stringify(s)}\n\n`), () => res.destroy());
        const ping = setInterval(() => write(': ping\n\n'), 25000);
        res.on('close', () => { clearInterval(ping); stop(); });
        return;
      }
      if (req.method !== 'POST') return json(res, 405, { error: 'notAllowed' });
      const data = await body(req);
      if (!code) { charge(newGames, visitor); return json(res, 200, rooms.create(data.name, visitor)); }
      if (verb === 'join') { charge(codes, visitor); return json(res, 200, rooms.join(code, data.name)); }
      if (verb === 'profile') { seated(() => rooms.profile(code, data.token, data.name, data.color)); return json(res, 200, { ok: true }); }
      if (verb === 'start') { seated(() => rooms.start(code, data.token)); return json(res, 200, { ok: true }); }
      if (verb === 'action') return json(res, 200, { error: seated(() => rooms.act(code, data.token, data.action)) });
      return json(res, 404, { error: 'notFound' });
    } catch (e) {
      if (res.headersSent) { report(e); return void res.destroy(); }
      if (e instanceof TooMany) {
        res.setHeader('retry-after', e.wait);
        return json(res, 429, { error: e.message });
      }
      if (e instanceof RoomError) return json(res, 400, { error: e.message });
      report(e);
      return json(res, 400, { error: 'badRequest' });
    }
  });
  server.headersTimeout = server.requestTimeout = patience;
  server.timeout = SILENCE;
  return server;
}
