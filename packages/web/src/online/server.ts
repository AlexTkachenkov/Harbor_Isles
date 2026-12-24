/** The self-hosted server (packages/server) as an online backend. */
import { call, RemoteSession, watch, type Ticket } from '../session/remote.ts';
import { OFFER_TIME } from './move.ts';
import { keepTicket, keptTicket, type OnlineBackend, type OnlineRoom, type RoomEvents } from './backend.ts';

/** Set while this device offers its seat: the server ending the seat here then means that it went over. */
let offered: (() => void) | null = null;

function enter(ticket: Ticket, events: RoomEvents): OnlineRoom {
  keepTicket(ticket);
  let session: RemoteSession | null = null;
  const stop = watch(ticket, (snapshot) => {
    if (session) return session.receive(snapshot);
    if (!snapshot.view) return events.lobby(snapshot);
    session = new RemoteSession(ticket, snapshot);
    events.session(session);
  }, () => {
    keepTicket(null);
    const moved = offered;
    offered = null;
    if (moved) moved();
    else events.gone();
  });
  return {
    async start() {
      const reply = await call(`/api/rooms/${ticket.code}/start`, { token: ticket.token });
      if (reply.error) throw new Error(reply.error);
    },
    async change(profile) {
      const reply = await call(`/api/rooms/${ticket.code}/profile`, { token: ticket.token, ...profile })
        .catch(() => ({ error: 'offline' }));
      if (reply.error) throw new Error(reply.error);
    },
    leave() { stop(); keepTicket(null); },
  };
}

async function request(path: string, name: string): Promise<Ticket> {
  let reply: Ticket & { error?: string };
  try { reply = await call(path, { name }); } catch { throw new Error('offline'); }
  if (reply.error) throw new Error(reply.error);
  return { code: reply.code, token: reply.token };
}

async function ask<T extends object>(path: string, data: object): Promise<T> {
  let reply: T & { error?: string };
  try { reply = await call(path, data); } catch { throw new Error('offline'); }
  if (reply.error) throw new Error(reply.error);
  return reply;
}

export const serverBackend: OnlineBackend = {
  create: async (name, events) => enter(await request('/api/rooms', name), events),
  join: async (code, name, events) => enter(await request(`/api/rooms/${code || '-'}/join`, name), events),
  resume: async (events) => {
    const ticket = keptTicket<Ticket>();
    return ticket?.token ? enter(ticket, events) : null;
  },
  // The server hands the seat over: the other device gets a new token and this one's stops working.
  move: {
    saves: false,
    async offer(what, events) {
      const ticket = keptTicket<Ticket>();
      if ('saved' in what() || !ticket?.token) throw new Error('moveFailed');
      const path = `/api/rooms/${ticket.code}/move`;
      const { key } = await ask<{ key: string }>(path, { token: ticket.token });
      const done = () => { clearTimeout(timer); events.done(); };
      const end = () => {
        clearTimeout(timer);
        if (offered === done) offered = null;
      };
      const timer = setTimeout(() => { end(); events.failed('moveExpired'); }, OFFER_TIME);
      offered = done;
      return { code: key, close() { end(); void call(path, { token: ticket.token, cancel: true }).catch(() => {}); } };
    },
    // The code goes in the body and not in the address, which ends up in logs.
    waits: async (code) => (await ask<{ waits: boolean }>('/api/rooms/-/waits', { key: code })).waits,
    take: async (code, events) => ({ room: enter(await ask<Ticket>('/api/rooms/-/take', { key: code }), events) }),
  },
};
