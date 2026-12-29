/**
 * The regular game, or the beta with chat and whispers at /beta_chat/. Both are built from the same code; the beta's
 * page says so before its script starts (betaPage, used by build.mjs). They share a web address and a database, so
 * this file keeps them apart: everything a page keeps in the browser goes under a name from key(), and the codes of
 * the beta's online games and linked phones start with a letter that the regular game never uses.
 */
export const BETA = 'beta_chat';

type Page = { HARBOR_EDITION?: string };
export const beta = () => (globalThis as Page).HARBOR_EDITION === BETA;

/** The name under which this page keeps something in the browser. */
export const key = (name: string) => `harbor-isles.${beta() ? `${BETA}.` : ''}${name}`;

/** Codes are made without I and O, which look like 1 and 0. The published database rules do allow them. */
const MARK = 'O';
/** Turn a fresh random code into one of this edition's. */
export const ownCode = (random: string) => (beta() ? MARK + random.slice(1) : random);
/** A code as somebody typed it: no code has a zero, so one in front is the beta's letter. */
export const readCode = (typed: string) => typed.toUpperCase().replace(/^0/, MARK);
/** Why a code can't be used here: an error code if it belongs to the other edition, or null. */
export function foreignCode(code: string): 'betaCode' | 'regularCode' | null {
  if (code.length !== 6 || code.startsWith(MARK) === beta()) return null;
  return beta() ? 'regularCode' : 'betaCode';
}

/** Firebase signs players in under this name, so a tab is another guest in the beta. The regular game has the usual one. */
export const firebaseName = () => (beta() ? BETA : undefined);

/** The beta's page, made from the regular one. */
export const betaPage = (html: string) => html
  .replace('<title>Harbor Isles</title>', '<title>Harbor Isles beta</title>\n<meta name="robots" content="noindex">')
  .replace('<script type="module">', () => `<script>globalThis.HARBOR_EDITION = '${BETA}';</script>\n<script type="module">`);
