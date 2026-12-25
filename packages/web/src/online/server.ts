/** The self-hosted server (packages/server) as an online backend. */
import { call, RemoteSession, watch, type Ticket } from '../session/remote.ts';
import { keepTicket, keptTicket, type OnlineBackend, type OnlineRoom, type RoomEvents } from './backend.ts';

function enter(ticket: Ticket, events: RoomEvents): OnlineRoom {
  keepTicket(ticket);
  let session: RemoteSession | null = null;
  const stop = watch(ticket, (snapshot) => {
    if (session) return session.receive(snapshot);
    if (!snapshot.view) return events.lobby({ ...snapshot, hostRefers: false });
    session = new RemoteSession(ticket, snapshot);
    events.session(session);
  }, () => { keepTicket(null); events.gone(); });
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

export const serverBackend: OnlineBackend = {
  create: async (name, events) => enter(await request('/api/rooms', name), events),
  join: async (code, name, events) => enter(await request(`/api/rooms/${code || '-'}/join`, name), events),
  resume: async (events) => {
    const ticket = keptTicket<Ticket>();
    return ticket?.token ? enter(ticket, events) : null;
  },
};
