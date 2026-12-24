/** Play against a self-hosted server (packages/server). The server is the referee. */
import { legalActions, type Action, type ChatMessage, type GameEvent, type GameState } from '../../../engine/src/index.ts';
import { Chat } from './chat.ts';
import type { Session } from './session.ts';

export interface Ticket { code: string; token: string }
export interface Snapshot { code: string; seat: number; names: string[]; colors: number[]; view: GameState | null; events: GameEvent[]; chat?: ChatMessage[] }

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
 * retried; a refusal from the server (the room or seat no longer exists) ends it.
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
  readonly chat: Chat;

  constructor(ticket: Ticket, first: Snapshot) {
    this.ticket = ticket;
    this.latest = first;
    this.chat = new Chat('server', first.chat ?? [], (text, to) => this.post('chat', { text, to }));
  }

  get names() { return this.latest.names; }
  get colors() { return this.latest.colors; }
  get code() { return this.ticket.code; }
  seat() { return this.latest.seat; }
  controls(player: number) { return player === this.latest.seat; }
  view() { return this.latest.view!; }
  legal() { return legalActions(this.view(), this.seat()); }
  send(action: Action) { return this.post('action', { action }); }
  private async post(verb: string, data: object): Promise<string | null> {
    try {
      const reply = await call(`/api/rooms/${this.ticket.code}/${verb}`, { token: this.ticket.token, ...data });
      return reply.error ?? null;
    } catch { return 'offline'; }
  }
  subscribe(listener: (events: GameEvent[]) => void) { this.listeners.push(listener); }
  receive(snapshot: Snapshot) {
    const before = this.latest;
    this.latest = snapshot;
    // A message changes nothing on the board, so whatever the player is doing there goes on.
    if (this.chat.receive(snapshot.chat ?? []) && !snapshot.events.length && JSON.stringify(before.view) === JSON.stringify(snapshot.view)) return;
    for (const listener of this.listeners) listener(snapshot.events);
  }
}
