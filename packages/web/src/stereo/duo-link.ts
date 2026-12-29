/**
 * The connection between two phones on one seat, over the game's Firebase database. It uses a
 * room like online play does, so the published database rules already cover it: the first phone
 * is the room's host, the second takes a guest seat, screens go to the guest's view and presses
 * come back as actions. Built as its own file (link.js), loaded only when the phones are linked.
 */
import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  get, getDatabase, onChildAdded, onValue, push, ref, remove, serverTimestamp, set, update, type Unsubscribe,
} from 'firebase/database';
import { firebaseName, foreignCode, ownCode, readCode } from '../edition.ts';
import { signInAsGuest } from '../online/auth.ts';
import { firebaseConfig } from '../online/config.ts';
import type { HostEvents, HostLink, Link, MirrorEvents, MirrorLink } from './duo-protocol.ts';

const app = initializeApp(firebaseConfig, firebaseName());
const auth = getAuth(app);
const db = getDatabase(app);

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
/** The host's seat name marks a room as two phones, so it isn't mistaken for an online game. */
const MARK = 'two-phones';

const room = (code: string, path = '') => ref(db, `rooms/${code}${path && `/${path}`}`);
const newCode = () => ownCode([...crypto.getRandomValues(new Uint32Array(6))].map((n) => ALPHABET[n % ALPHABET.length]).join(''));
const denied = (e: unknown) => /permission[_ ]denied/i.test(String((e as Error)?.message ?? e));
function fail(e: unknown): never {
  throw new Error(denied(e) ? 'notSetUp' : 'offline');
}
const value = async (code: string, path: string) => (await get(room(code, path)).catch(fail)).val() as unknown;

async function host(events: HostEvents, earlier?: string): Promise<HostLink> {
  const uid = await signInAsGuest(auth).catch(fail);
  let code = '';
  if (earlier && ((await value(earlier, 'meta')) as { host?: string } | null)?.host === uid) code = earlier;
  for (let attempt = 0; !code && attempt < 3; attempt++) {
    const next = newCode();
    try {
      await update(room(next), { meta: { host: uid, started: false, at: serverTimestamp() }, 'seats/0': { uid, name: MARK } });
      code = next;
    } catch (e) {
      if (!denied(e)) fail(e); // a code already taken is refused: try another
    }
  }
  if (!code) throw new Error('notSetUp');

  let other = '';
  let screen = '';
  let settings = '';
  const send = (path: string, text: string) => {
    if (other && text) void set(room(code, `${path}/${other}`), text).catch(() => {});
  };
  const stops: Unsubscribe[] = [
    onValue(room(code, 'seats/1/uid'), (snapshot) => {
      const seated = (snapshot.val() as string | null) ?? '';
      if (seated === other) return;
      other = seated;
      if (!other) return events.left();
      send('views', screen);
      send('replies', settings);
      events.joined();
    }),
    onChildAdded(room(code, 'actions'), (child) => {
      const { uid: from, action } = child.val() as { uid: string; action: string };
      void remove(child.ref).catch(() => {});
      if (from === other) events.tap(action);
    }),
  ];
  return {
    code,
    screen(text) { screen = text; send('views', text); },
    settings(text) { settings = text; send('replies', text); },
    close() {
      stops.forEach((stop) => stop());
      void update(ref(db), { [`rooms/${code}`]: null }).catch(() => {});
    },
  };
}

async function mirror(typed: string, events: MirrorEvents): Promise<MirrorLink> {
  const code = readCode(typed);
  const foreign = foreignCode(code);
  if (foreign) throw new Error(foreign);
  if (!/^[A-Z2-9]{6}$/.test(code)) throw new Error('noRoom');
  const uid = await signInAsGuest(auth).catch(fail);
  const meta = (await value(code, 'meta')) as { host?: string } | null;
  if (!meta || (await value(code, 'seats/0/name')) !== MARK) throw new Error('noRoom');
  if (meta.host === uid) throw new Error('sameTab');
  const seated = (await value(code, 'seats/1/uid')) as string | null;
  if (seated && seated !== uid) throw new Error('taken');
  if (!seated) await set(room(code, 'seats/1'), { uid, name: 'second' }).catch(fail);

  const listen = (path: string, got: (text: string) => void) => onValue(room(code, path), (snapshot) => {
    const text = snapshot.val() as unknown;
    if (typeof text === 'string') got(text);
  });
  const stops: Unsubscribe[] = [
    listen(`replies/${uid}`, events.settings),
    listen(`views/${uid}`, events.screen),
    onValue(room(code, 'meta'), (snapshot) => {
      if (!snapshot.exists()) events.ended();
    }),
  ];
  const stop = () => stops.forEach((s) => s());
  return {
    tap(action) {
      void set(push(room(code, 'actions')), { uid, id: Date.now(), action }).catch(() => {});
    },
    close() {
      stop();
      void remove(room(code, 'seats/1')).catch(() => {});
    },
  };
}

export const link: Link = { host, mirror };
