/** The place to write a message, above the log of an online game, and how messages read in the log. */
import { CHAT_LENGTH, type ChatMessage, type PlayerId } from '../../engine/src/index.ts';
import { t } from './i18n/index.ts';
import type { Chat } from './session/chat.ts';

/** One line of the log. The mark in front tells a message from what the game itself reports. */
export function chatLine(m: ChatMessage, me: PlayerId, names: readonly string[]): string {
  const name = (seat: PlayerId) => (seat === me ? t('chat.you') : names[seat] ?? '');
  return m.to === null
    ? t('chat.line', { name: name(m.from), text: m.text })
    : t('chat.whisper', { name: name(m.from), other: name(m.to), text: m.text });
}

export class ChatBox {
  /** What is being typed, and who it is for (null: everyone). */
  draft = '';
  to: PlayerId | null = null;
  /** Messages that came in while the log was out of sight. */
  unread = 0;
  private sending = false;
  private chat: Chat;

  constructor(chat: Chat) { this.chat = chat; }

  /** The button goes through everyone, then each other player. */
  next(me: PlayerId, players: number) {
    const others = [...Array(players).keys()].filter((p) => p !== me);
    this.to = this.to === null ? others[0]! : others[others.indexOf(this.to) + 1] ?? null;
  }

  /** Resolves to an error code, or null. What was typed stays until it has arrived. */
  async send(): Promise<string | null> {
    const text = this.draft;
    if (this.sending || !text.trim()) return null;
    this.sending = true;
    const error = await this.chat.say(text, this.to);
    this.sending = false;
    if (!error && this.draft === text) this.draft = '';
    return error;
  }

  /** `names` go into the page, so they come escaped, and so does the draft through `esc`. */
  html(me: PlayerId, names: readonly string[], esc: (s: string) => string): string {
    const hint = this.to === null ? t('chat.hint') : t('chat.hintWhisper', { name: names[this.to]! });
    // The host's own whispers, and those to the host, pass through nobody else's browser.
    const seen = this.to !== null && (this.chat.carrier === 'server' || (me !== 0 && this.to !== 0));
    return `<div class="chat ${this.to === null ? '' : 'whisper'}">
      ${names.length > 2 ? `<button data-act="chatTo">${this.to === null ? t('chat.toAll') : t('chat.to', { name: names[this.to]! })}</button>` : ''}
      <div class="chat-row"><input data-id="chat" maxlength="${CHAT_LENGTH}" autocomplete="off" enterkeyhint="send" aria-label="${hint}" placeholder="${hint}" value="${esc(this.draft)}">
      <button data-act="say">${t('chat.send')}</button></div>
      ${seen ? `<small>${t(`chat.seen.${this.chat.carrier}`, { name: names[0]! })}</small>` : ''}</div>`;
  }
}
