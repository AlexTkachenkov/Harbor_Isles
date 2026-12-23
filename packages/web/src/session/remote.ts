/** Play against a self-hosted server (packages/server). The server is the referee. */
import { legalActions, type Action, type GameEvent, type GameState } from '../../../engine/src/index.ts';
import type { Session } from './session.ts';

export interface Ticket { code: string; token: string }
export interface Snapshot { code: string; seat: number; names: string[]; view: GameState | null; events: GameEvent[] }

export async function call<T = { error?: string | null }>(path: string, data: object): Promise<T> {
  const res = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
  return res.json() as Promise<T>;
}

/** True when this page was served by a game server. */
export async function serverAvailable(): Promise<boolean> {
  if (!location.protocol.startsWith('http')) return false;
  try {
    const res = await fetch('/api/health');
    return res.ok && ((await res.json()) as { ok?: boolean }).ok === true;
  } catch { return false; }
}

export function watch(ticket: Ticket, onSnapshot: (s: Snapshot) => void, onGone: () => void): () => void {
  const source = new EventSource(`/api/rooms/${ticket.code}/events?token=${encodeURIComponent(ticket.token)}`);
  source.onmessage = (m) => onSnapshot(JSON.parse(m.data) as Snapshot);
  let gone: ReturnType<typeof setTimeout> | undefined;
  // Wait a moment: a page that is reloading also errors, and must keep its seat.
  source.onerror = () => { if (source.readyState === EventSource.CLOSED) gone = setTimeout(onGone, 1000); };
  return () => { clearTimeout(gone); source.close(); };
}

export class RemoteSession implements Session {
  private listeners: ((events: GameEvent[]) => void)[] = [];
  private latest: Snapshot;
  private ticket: Ticket;

  constructor(ticket: Ticket, first: Snapshot) {
    this.ticket = ticket;
    this.latest = first;
  }

  get names() { return this.latest.names; }
  get code() { return this.ticket.code; }
  seat() { return this.latest.seat; }
  controls(player: number) { return player === this.latest.seat; }
  view() { return this.latest.view!; }
  legal() { return legalActions(this.view(), this.seat()); }
  async send(action: Action) {
    try {
      const reply = await call(`/api/rooms/${this.ticket.code}/action`, { token: this.ticket.token, action });
      return reply.error ?? null;
    } catch { return 'offline'; }
  }
  subscribe(listener: (events: GameEvent[]) => void) { this.listeners.push(listener); }
  receive(snapshot: Snapshot) {
    this.latest = snapshot;
    for (const listener of this.listeners) listener(snapshot.events);
  }
}
