/** The chat of an online game as one player's page sees it. The sessions fill it; the log (ui.ts) shows it. */
import type { ChatMessage, PlayerId } from '../../../engine/src/index.ts';

export class Chat {
  /** Who else could read a whisper on its way: the host, whose browser passes it on, or whoever runs the server. */
  readonly carrier: 'host' | 'server';
  /** Send a message to one player, or to everyone (null). Resolves to an error code, or null. */
  readonly say: (text: string, to: PlayerId | null) => Promise<string | null>;
  private messages: ChatMessage[];
  private listeners: ((news: ChatMessage[]) => void)[] = [];

  constructor(carrier: 'host' | 'server', first: ChatMessage[], say: Chat['say']) {
    this.carrier = carrier;
    this.messages = first;
    this.say = say;
  }

  all() { return this.messages; }
  subscribe(listener: (news: ChatMessage[]) => void) { this.listeners.push(listener); }
  /** What this player may read now. Says whether anything in it is new. */
  receive(messages: ChatMessage[]): boolean {
    const last = this.messages.at(-1)?.n ?? 0;
    const news = messages.filter((m) => m.n > last);
    if (!news.length) return false;
    this.messages = [...this.messages, ...news];
    for (const listener of this.listeners) listener(news);
    return true;
  }
}
