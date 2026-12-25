/** Play against a self-hosted server (packages/server). The server is the referee. */
import { legalActions, type Action, type GameEvent, type GameState } from '../../../engine/src/index.ts';
import type { Session } from './session.ts';

export interface Ticket { code: string; token: string }
export interface Snapshot { code: string; seat: number; names: string[]; colors: number[]; view: GameState | null; events: GameEvent[] }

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

/**
 * Follows a room's live updates (server-sent events read through fetch, because EventSource cannot
 * send the token in a header and the token must not be in the URL). A dropped connection is
 * retried, and so is "too many requests" (429), after the wait the server asks for. Any other refusal
 * (the room or seat no longer exists) ends it.
 */
export function watch(ticket: Ticket, onSnapshot: (s: Snapshot) => void, onGone: () => void): () => void {
  const abort = new AbortController();
  let gone: ReturnType<typeof setTimeout> | undefined;
  const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

  async function run() {
    while (!abort.signal.aborted) {
      try {
        const res = await fetch(`/api/rooms/${ticket.code}/events`, {
          headers: { authorization: `Bearer ${ticket.token}` }, signal: abort.signal,
        });
        if (res.status === 429) {
          void res.body?.cancel();
          await pause(Math.min(Number(res.headers.get('retry-after')) || 1, 30) * 1000);
          continue;
        }
        if (!res.ok || !res.body) {
          // Wait a moment: a page that is reloading also fails, and must keep its seat.
          gone = setTimeout(onGone, 1000);
          return;
        }
        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffer = '';
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += value;
          let end: number;
          while ((end = buffer.indexOf('\n\n')) >= 0) {
            const data = buffer.slice(0, end).split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trimStart()).join('\n');
            buffer = buffer.slice(end + 2);
            if (data) onSnapshot(JSON.parse(data) as Snapshot);
          }
        }
      } catch { /* dropped connection (or stopped): retry below */ }
      if (!abort.signal.aborted) await pause(1000);
    }
  }
  void run();
  return () => { clearTimeout(gone); abort.abort(); };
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
  get colors() { return this.latest.colors; }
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
