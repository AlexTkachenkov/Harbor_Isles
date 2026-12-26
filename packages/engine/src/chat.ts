/**
 * What players say to each other in an online game. It is no part of the rules and never touches the game's
 * state; it sits here because every referee, the server and the host's browser, handles it the same way.
 */
import { seen } from './names.ts';
import type { PlayerId } from './types.ts';

export interface ChatMessage {
  /** When it was said, in milliseconds; always higher than the message before. */
  n: number;
  from: PlayerId;
  /** Who it is whispered to, or null for everyone. */
  to: PlayerId | null;
  text: string;
}

/** The longest message, in characters. */
export const CHAT_LENGTH = 200;
/** How many messages a game keeps, for whoever reloads the page. */
export const CHAT_KEPT = 50;
/** One player may say this many things in this many milliseconds. */
export const CHAT_BURST = { messages: 5, within: 10_000 };

/** The longest chat one player is sent, as JSON text. database.rules.json has the same number. */
export const CHAT_SIZE = 40_000;
/** Accents piled on one letter would cover the lines around it. Hebrew, Arabic and Vietnamese need three or fewer. */
const PILED = /(\p{M}{4})\p{M}+/gu;

/**
 * One line of plain text. Invisible characters go, because they can hide words or make a message look empty, and so do
 * marks that turn the direction of the text around and halves of characters. HTML is left as it is: this is
 * text, and the screen shows it as text. Empty if nothing readable is left.
 */
export function cleanText(text: unknown): string {
  if (typeof text !== 'string') return '';
  // Nothing past this can count, and work on a huge text would hold up the page.
  const start = text.slice(0, CHAT_LENGTH * 10).replace(/[\t-\r\u2028\u2029]/g, ' ');
  const line = seen(start).normalize('NFC').replace(PILED, '$1').replace(/\s+/g, ' ').trim();
  const cut = seen([...line].slice(0, CHAT_LENGTH).join('')).trim(); // cutting may have left a joiner at the end
  return /[\p{L}\p{N}\p{P}\p{S}]/u.test(cut) ? cut : '';
}

/** The messages with one more, or an error code. `to` and `text` are whatever the player's page sent. */
export function say(
  chat: ChatMessage[], from: PlayerId, to: unknown, text: unknown, players: number, now: number,
): { ok: true; chat: ChatMessage[] } | { ok: false; error: string } {
  const line = cleanText(text);
  if (!line) return { ok: false, error: 'emptyMessage' };
  const whisper = to !== null && to !== undefined;
  if (whisper && (!Number.isInteger(to) || (to as number) < 0 || (to as number) >= players || to === from)) return { ok: false, error: 'badRequest' };
  if (chat.filter((m) => m.from === from && m.n > now - CHAT_BURST.within).length >= CHAT_BURST.messages) return { ok: false, error: 'chatTooFast' };
  const n = Math.max(now, (chat.at(-1)?.n ?? 0) + 1);
  return { ok: true, chat: [...chat, { n, from, to: whisper ? (to as number) : null, text: line }].slice(-CHAT_KEPT) };
}

/** The messages one player may read: to everyone, and whispers from or to them. */
export const heardBy = (chat: ChatMessage[], seat: PlayerId): ChatMessage[] =>
  chat.filter((m) => m.to === null || m.to === seat || m.from === seat);

/** The chat as another player's browser wrote it: JSON text. None if it is not what the game would have sent. */
export function readChat(sent: unknown): ChatMessage[] {
  if (typeof sent !== 'string' || sent.length > CHAT_SIZE) return [];
  let value: unknown;
  try { value = JSON.parse(sent); } catch { return []; }
  const seat = (v: unknown) => Number.isInteger(v) && (v as number) >= 0 && (v as number) < 4;
  const fine = (m: Partial<ChatMessage> | null) =>
    typeof m === 'object' && m !== null && Number.isSafeInteger(m.n) && seat(m.from) && (m.to === null || (seat(m.to) && m.to !== m.from)) && typeof m.text === 'string';
  if (!Array.isArray(value) || value.length > CHAT_KEPT || !value.every(fine)) return [];
  // Only what a message has, cleaned again: that browser may have skipped it.
  return (value as ChatMessage[]).map(({ n, from, to, text }) => ({ n, from, to, text: cleanText(text) })).filter((m) => m.text);
}
