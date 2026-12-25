/**
 * What the page's address can ask for. Everything goes to the one page:
 *   #CODE          join the online game with this code, in whichever display this device uses
 *   #phone-CODE    be the second phone of a stereo pair (stereo/duo.ts)
 *   ?view=stereo   use the stereo display from now on
 * The stereo page had an address of its own, /stereo/, until 25 December 2026. What is there now (build.mjs)
 * uses `movedTo` to send old links and bookmarks on.
 */
export interface Asked { join: string; phone: string; stereo: boolean }

const clean = (code: string) => code.replace(/[^A-Za-z0-9]/g, '').toUpperCase();

export function readAddress(address: string): Asked {
  const url = new URL(address);
  const hash = url.hash.slice(1), phone = hash.startsWith('phone-');
  return {
    join: phone ? '' : clean(hash),
    phone: phone ? clean(hash.slice(6)) : '',
    stereo: url.searchParams.get('view') === 'stereo',
  };
}

const page = (address: string) => {
  const url = new URL(address);
  url.search = url.hash = '';
  return url.href;
};
/** The address that opens this page with an online game's code already filled in. */
export const joinLink = (address: string, code: string) => `${page(address)}#${code}`;
/** The address that makes another phone the second one of a stereo pair. */
export const phoneLink = (address: string, code: string) => `${page(address)}#phone-${code}`;

/**
 * Where an old /stereo/ address leads now: ?join=CODE was an invitation to an online game, which whoever gets it
 * sees in their own display, and #CODE was for the second phone. It is copied into a page as text, so it uses nothing
 * from outside itself.
 */
export function movedTo(address: string): string {
  const from = new URL(address);
  const to = new URL(from.protocol === 'file:' ? '../index.html' : '../', from);
  const join = (from.searchParams.get('join') ?? '').replace(/[^A-Za-z0-9]/g, '');
  const phone = from.hash.replace(/[^A-Za-z0-9]/g, '');
  if (join) to.hash = join;
  else if (phone) to.hash = `phone-${phone}`;
  else to.search = '?view=stereo';
  return to.href;
}
