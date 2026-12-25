/** HTTP front: serves the game page and a small JSON API with server-sent events. */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { RoomError, type Rooms } from './rooms.ts';

const MAX_BODY = 4096;
/** A live stream with this much unread data waiting is cut; the browser reconnects and catches up. */
const MAX_BACKLOG = 128 * 1024;

async function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  if (!req.headers['content-type']?.startsWith('application/json')) throw new RoomError('badRequest');
  let text = '';
  for await (const chunk of req) {
    text += chunk;
    if (text.length > MAX_BODY) throw new RoomError('badRequest');
  }
  try {
    const value = JSON.parse(text);
    if (value && typeof value === 'object') return value;
  } catch { /* handled below */ }
  throw new RoomError('badRequest');
}

const PRIVATE = /^(::1$|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|f[cd][0-9a-f]{2}:)/i;

/**
 * The visitor's address. A reverse proxy such as Caddy connects from a private address and adds
 * the real one at the end of X-Forwarded-For. The header is ignored from anyone else.
 */
export function visitorOf(remote: string | undefined, forwarded: string | string[] | undefined): string {
  const address = (remote ?? '').replace(/^::ffff:/, '');
  const last = String(forwarded ?? '').split(',').pop()!.trim();
  return last && PRIVATE.test(address) ? last : address;
}

function json(res: ServerResponse, status: number, value: unknown) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(value));
}

/**
 * Sent with the page. What the page itself may load is in its own <meta> tag (packages/web/policy.ts); here is what does
 * not work there: no other site may show the game in a frame. Browsers apply both policies.
 */
const PAGE_HEADERS = {
  'content-type': 'text/html; charset=utf-8',
  'cache-control': 'no-cache',
  'x-content-type-options': 'nosniff',
  'content-security-policy': "frame-ancestors 'none'",
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin', // as in the page
};

export function makeServer(rooms: Rooms, page: () => string) {
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://local');
      const [, api, resource, code, verb] = url.pathname.split('/');
      if (req.method === 'GET' && url.pathname === '/') {
        res.writeHead(200, PAGE_HEADERS);
        return res.end(page());
      }
      if (api !== 'api') return json(res, 404, { error: 'notFound' });
      if (req.method === 'GET' && resource === 'health') return json(res, 200, { ok: true });
      if (resource !== 'rooms') return json(res, 404, { error: 'notFound' });

      if (req.method === 'GET' && code && verb === 'events') {
        // The token is a credential: it travels in a header, never in the URL (which ends up in logs).
        const token = /^Bearer (\S+)$/.exec(req.headers.authorization ?? '')?.[1] ?? null;
        rooms.snapshot(code, token); // fail before the stream opens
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
      if (!code) return json(res, 200, rooms.create(data.name, visitorOf(req.socket.remoteAddress, req.headers['x-forwarded-for'])));
      if (verb === 'join') return json(res, 200, rooms.join(code, data.name));
      if (verb === 'profile') { rooms.profile(code, data.token, data.name, data.color); return json(res, 200, { ok: true }); }
      if (verb === 'start') { rooms.start(code, data.token); return json(res, 200, { ok: true }); }
      if (verb === 'action') return json(res, 200, { error: rooms.act(code, data.token, data.action) });
      return json(res, 404, { error: 'notFound' });
    } catch (e) {
      if (res.headersSent) { console.error(e); return void res.destroy(); }
      if (e instanceof RoomError) return json(res, 400, { error: e.message });
      console.error(e);
      return json(res, 400, { error: 'badRequest' });
    }
  });
}
