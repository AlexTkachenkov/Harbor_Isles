/**
 * What the built pages may load and run (Content-Security-Policy), and what they tell other sites about where a visitor
 * came from. This is the only definition: build.mjs writes it into each page as <meta> tags, because GitHub Pages cannot
 * send headers, and the self-hosted server sends the same pages. Browsers ignore `frame-ancestors` in a <meta> tag, so
 * only the server can forbid other sites to show the game in a frame (packages/server/src/http.ts).
 *
 * To try the page against the local Firebase emulators (HARBOR_EMULATOR in online/firebase.ts), whose addresses are not
 * allowed here, let the test browser skip the policy (Playwright: `bypassCSP: true`).
 */
import { createHash } from 'node:crypto';
import { firebaseConfig } from './src/online/config.ts';

/**
 * Other sites get the origin only, never the path. Not `no-referrer`: an API key limited to certain websites in the
 * Google console needs the origin to be sent. The #CODE of a game is never part of a referrer.
 */
export const REFERRER = 'strict-origin';

/** The database hands a connection on to another machine in the same region (s-gke-...), so any name there is needed. */
const database = new URL(firebaseConfig.databaseURL).host.replace(/^[^.]+/, '*');
/**
 * Where WebSockets do not get through, Firebase fetches the data as scripts from this one path. The path matters: other
 * addresses there would run a function named by whoever made the link, with data from anybody's database.
 */
const polling = `https://${database}/.lp`;

const NOTHING = { 'default-src': "'none'", 'object-src': "'none'", 'base-uri': "'none'", 'form-action': "'none'" };
/**
 * On phones and in Safari, Firebase also tries to get a script from apis.google.com for signing in with a pop-up. The
 * game has no such sign-in, so that stays blocked; the browser reports it and Firebase goes on without.
 */
const GAME = {
  ...NOTHING,
  // online.js and link.js, next to the page.
  'script-src': `'self' ${polling}`,
  // The page has its styles inside, and style="..." all over its markup.
  'style-src': "'unsafe-inline'",
  // Resource icons, the stereo pointer and the button faces in stereo.
  'img-src': "'self' data:",
  // The game server; signing in as a guest and staying signed in; the database.
  'connect-src': `'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com wss://${database}`,
  // Firebase says goodbye through a frame when it had to do without WebSockets.
  'frame-src': polling,
};

const metaTags = (rules: Record<string, string>, script: string) => {
  // Allows exactly this inline script and no other.
  const hash = `'sha256-${createHash('sha256').update(script).digest('base64')}'`;
  const all = { ...rules, 'script-src': [rules['script-src'], hash].filter(Boolean).join(' ') };
  const policy = Object.entries(all).map(([name, value]) => `${name} ${value}`).join('; ');
  return `<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="referrer" content="${REFERRER}">`;
};

/** For the game's page, with the text of its inline script. */
export const gameTags = (script: string) => metaTags(GAME, script);
/** For a page that only sends the visitor on. */
export const redirectTags = (script: string) => metaTags(NOTHING, script);
