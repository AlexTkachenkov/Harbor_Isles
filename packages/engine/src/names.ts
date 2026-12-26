/**
 * Player names: the only free text one player sends to another. Shared by the self-hosted server and
 * the browser, so both accept and show the same thing.
 */

/** Longest name, in JavaScript string units (the same count as the input box and the Firebase rules). */
export const NAME_LENGTH = 14;

/**
 * Everything that takes no space or reorders the text around it: control, zero-width and direction
 * characters, halves of a character, private-use characters. The first two parts are kept, because emoji
 * need them: the joiner between two pictures, and the mark that asks for the coloured picture.
 */
const UNSEEN = /((?<=\p{Extended_Pictographic}[\uFE0F\p{Emoji_Modifier}]?)\u200D(?=\p{Extended_Pictographic})|(?<=\p{Extended_Pictographic})\uFE0F|(?<=[0-9#*])\uFE0F(?=\u20E3))|[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Default_Ignorable_Code_Point}\u2800]/gu;
/** The text without what nobody can see. */
export const seen = (text: string) => text.replace(UNSEEN, '$1');

/** The name as it may be kept and shown. Empty if nothing readable is left. */
export function cleanName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const text = seen(raw.replace(/[\t-\r\u2028\u2029]/g, ' ')).replace(/\s+/g, ' ').normalize('NFC').trim();
  let cut = '';
  // Character by character, so an emoji is never cut in half.
  for (const c of text) {
    if (cut.length + c.length > NAME_LENGTH) break;
    cut += c;
  }
  cut = seen(cut).trim(); // cutting may have left a joiner at the end
  return /[\p{L}\p{N}\p{P}\p{S}]/u.test(cut) ? cut : '';
}

/** Names that arrived from somewhere else, in seat order. One with nothing readable shows as its seat: "#2". */
export const shownNames = (names: readonly unknown[]): string[] => names.map((name, seat) => cleanName(name) || `#${seat + 1}`);
