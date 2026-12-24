/**
 * All UI text goes through t(). To add a language: copy en.json, translate it,
 * and add it to LANGUAGES. Missing keys fall back to English.
 */
import en from './en.json' with { type: 'json' };

type Dictionary = Record<string, string>;
export const LANGUAGES: Record<string, { strings: Partial<Dictionary>; dir: 'ltr' | 'rtl' }> = {
  en: { strings: en, dir: 'ltr' },
};

let current: keyof typeof LANGUAGES = 'en';
export function setLanguage(code: string) {
  if (!LANGUAGES[code]) return;
  current = code;
  document.documentElement.lang = code;
  document.documentElement.dir = LANGUAGES[code]!.dir;
}

const RIGHT_TO_LEFT = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFC\u{10800}-\u{10FFF}\u{1E800}-\u{1EFFF}]/u;
/**
 * A player's name for use inside a line of text. A Hebrew or Arabic name is wrapped in invisible isolating
 * marks; without them "+2" or "(3)" after it is drawn on its wrong side.
 */
export const inLine = (name: string) => (RIGHT_TO_LEFT.test(name) ? `\u2068${name}\u2069` : name);

export function t(key: string, params: Record<string, string | number> = {}): string {
  const text = LANGUAGES[current]!.strings[key] ?? (en as Dictionary)[key] ?? key;
  return text.replace(/\{(\w+)\}/g, (_, name) => String(params[name] ?? ''));
}
