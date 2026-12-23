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

export function t(key: string, params: Record<string, string | number> = {}): string {
  const text = LANGUAGES[current]!.strings[key] ?? (en as Dictionary)[key] ?? key;
  return text.replace(/\{(\w+)\}/g, (_, name) => String(params[name] ?? ''));
}
