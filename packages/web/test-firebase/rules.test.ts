/**
 * Checks database.rules.json against the local emulators (needs Java):
 *   npm run test:firebase
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, inMemoryPersistence, setPersistence, signInAnonymously } from 'firebase/auth';
import { connectDatabaseEmulator, get, getDatabase, goOffline, push, ref, remove, serverTimestamp, set, update } from 'firebase/database';
import { firebaseConfig } from '../src/online/config.ts';

const apps: FirebaseApp[] = [];
async function player(name: string) {
  const app = initializeApp(firebaseConfig, name);
  apps.push(app);
  const auth = getAuth(app);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  const db = getDatabase(app);
  connectDatabaseEmulator(db, '127.0.0.1', 9000);
  await setPersistence(auth, inMemoryPersistence);
  const uid = (await signInAnonymously(auth)).user.uid;
  return { db, uid };
}
after(async () => {
  for (const app of apps) { goOffline(getDatabase(app)); await deleteApp(app); }
});

const denied = (p: Promise<unknown>, what: string) => assert.rejects(p, /permission[_ ]denied/i, what);

test('each player reads only their own hand; only the host referees', async () => {
  const host = await player('host'), ben = await player('ben'), eve = await player('eve');
  const code = `T${String(Date.now()).replace(/[01]/g, '2').slice(-5)}`;
  const at = (p: typeof host, path: string) => ref(p.db, path);
  const room = `rooms/${code}`;

  await update(at(host, room), { meta: { host: host.uid, started: false, at: serverTimestamp() }, 'seats/0': { uid: host.uid, name: 'Ann' } });
  await denied(update(at(eve, room), { meta: { host: eve.uid, started: false, at: serverTimestamp() } }), 'taking over a room');
  await denied(set(at(ben, `${room}/seats/0`), { uid: ben.uid, name: 'Ben' }), 'the host seat');
  await set(at(ben, `${room}/seats/1`), { uid: ben.uid, name: 'Ben' });
  await denied(set(at(ben, `${room}/seats/2`), { uid: ben.uid, name: 'Ben again' }), 'two seats');
  await denied(set(at(eve, `${room}/seats/1`), { uid: eve.uid, name: 'Eve' }), 'a taken seat');
  await denied(set(at(eve, `${room}/seats/4`), { uid: eve.uid, name: 'Eve' }), 'a fifth seat');
  await denied(set(at(eve, `${room}/seats/2`), { uid: eve.uid, name: 'x'.repeat(40) }), 'a long name');
  await denied(get(at(eve, 'rooms')), 'listing rooms');

  await update(ref(host.db), {
    [`secrets/${code}`]: 'full game', [`${room}/views/${host.uid}`]: 'ann', [`${room}/views/${ben.uid}`]: 'ben', [`${room}/meta/started`]: true,
  });
  assert.equal((await get(at(ben, `${room}/views/${ben.uid}`))).val(), 'ben');
  await denied(get(at(ben, `${room}/views/${host.uid}`)), 'another hand');
  await denied(get(at(ben, `secrets/${code}`)), 'the full game');
  await denied(set(at(ben, `${room}/views/${ben.uid}`), 'forged'), 'writing a view');
  await denied(set(at(ben, `secrets/${code}`), 'forged'), 'writing the game');
  await denied(set(at(eve, `${room}/seats/2`), { uid: eve.uid, name: 'Eve' }), 'joining a started game');

  const queue = (uid: string) => `${room}/actions/${uid}`;
  const move = (p: typeof host, id = 1) => ({ uid: p.uid, id, action: '{}' });
  await denied(set(push(at(ben, `${room}/actions`)), move(ben)), 'a move under another key');
  await denied(set(at(ben, queue(host.uid)), move(ben)), "a move in somebody else's place");
  await denied(set(at(ben, queue(ben.uid)), { ...move(ben), more: 1 }), 'a move with something extra');
  await denied(set(at(ben, queue(ben.uid)), { ...move(ben), action: 'x'.repeat(1000) }), 'a long move');
  await set(at(ben, queue(ben.uid)), move(ben));
  await denied(set(at(ben, queue(ben.uid)), move(ben, 2)), 'a second move while one waits');
  await denied(set(at(ben, `${queue(ben.uid)}/action`), 'x'), 'changing the one that waits');
  await denied(remove(at(ben, queue(ben.uid))), 'taking it back');
  await denied(set(at(eve, queue(eve.uid)), move(eve)), 'a move from outside');
  await denied(set(at(eve, queue(ben.uid)), move(ben)), 'a move as someone else');
  await denied(get(at(ben, `${room}/actions`)), 'reading the queue');
  assert.ok((await get(at(host, `${room}/actions`))).exists());

  // The host answers and frees the place, also in one write.
  const reply = `${room}/replies/${ben.uid}`;
  await update(ref(host.db), { [queue(ben.uid)]: null, [reply]: { id: 1, error: null } });
  assert.deepEqual((await get(at(ben, reply))).val(), { id: 1 });
  await set(at(ben, queue(ben.uid)), move(ben, 2));
  await update(ref(host.db), { [queue(ben.uid)]: null, [reply]: { id: 2, error: 'notYourTurn' } });
  for (const [bad, what] of [
    [{ id: 'x' }, 'no number'], [{ error: 'x' }, 'no id'], [{ id: 1, error: 'x'.repeat(41) }, 'a long error'], [{ id: 1, error: 5 }, 'an error that is no text'],
    [{ id: 1, more: 1 }, 'something extra'], ['settings', 'text outside two linked phones'], [7, 'a number'],
  ] as const) await denied(set(at(host, reply), bad), `a reply with ${what}`);
  await denied(set(at(ben, reply), { id: 3 }), 'writing a reply');

  // The chat and the answer to a message are places of their own under the reply, and only their player reads them.
  await update(ref(host.db), { [`${reply}/chat`]: '[]', [`${reply}/said`]: { id: 4, error: 'chatTooFast' }, [queue(ben.uid)]: null });
  assert.deepEqual((await get(at(ben, reply))).val(), { id: 2, error: 'notYourTurn', chat: '[]', said: { id: 4, error: 'chatTooFast' } });
  await denied(get(at(eve, `${reply}/chat`)), "reading another player's chat");
  await denied(set(at(ben, `${reply}/chat`), '[]'), 'a player writing the chat');
  await denied(set(at(host, `${reply}/chat`), 'x'.repeat(40_001)), 'a chat that is too long');
  await denied(set(at(host, `${reply}/chat`), { deep: 'x' }), 'a chat that is no text');
  for (const bad of [{ error: 'x' }, { id: 1, error: 'x'.repeat(41) }, { id: 1, more: 1 }, 'x']) await denied(set(at(host, `${reply}/said`), bad), 'an answer with something else in it');
  await set(at(host, reply), null);
  await set(at(host, `${reply}/chat`), '[]');
  await set(at(host, `${reply}/said`), { id: 5 });
  // Only what is inside these is checked for size, so they can't be a text themselves.
  for (const part of ['', '/seats', '/views', '/actions', '/replies']) {
    for (const plain of ['x', 7, true]) await denied(set(at(host, room + part), plain), `a plain value as room${part}`);
  }

  await update(ref(host.db), { [room]: null, [`secrets/${code}`]: null });
  assert.equal((await get(at(ben, `${room}/meta`))).val(), null);
});

test('one player cannot take several seats at once', async () => {
  const host = await player('host2'), eve = await player('eve2');
  const code = `U${String(Date.now()).replace(/[01]/g, '2').slice(-5)}`;
  const room = `rooms/${code}`;
  await update(ref(host.db, room), { meta: { host: host.uid, started: false, at: serverTimestamp() }, 'seats/0': { uid: host.uid, name: 'Ann' } });
  const seat = { uid: eve.uid, name: 'Eve' };
  await denied(update(ref(eve.db, room), { 'seats/1': seat, 'seats/2': seat, 'seats/3': seat }), 'three seats in one write');
  await denied(update(ref(eve.db, room), { 'seats/2': seat, 'seats/3': seat }), 'two seats in one write');
  await denied(update(ref(eve.db), { [`${room}/seats/1/uid`]: eve.uid, [`${room}/seats/1/name`]: 'Eve', [`${room}/seats/3`]: seat }), 'field by field');
  await set(ref(eve.db, `${room}/seats/1`), seat);
  await denied(set(ref(eve.db, `${room}/seats/2`), seat), 'a second seat later');
  // Moving to another seat in one write is still one seat.
  await update(ref(eve.db, room), { 'seats/1': null, 'seats/2': seat });
  await update(ref(host.db), { [room]: null });
});

test('a room is made with the time of now, and only in two linked phones is a reply text', async () => {
  const host = await player('host3'), other = await player('other3');
  const room = `rooms/V${String(Date.now()).replace(/[01]/g, '2').slice(-5)}`;
  const make = (at: unknown) => update(ref(host.db, room), { meta: { host: host.uid, started: false, at }, 'seats/0': { uid: host.uid, name: 'two-phones' } });
  await denied(make(1), 'a time long ago');
  await denied(make(Date.now() + 3_600_000), 'a time to come');
  await make(serverTimestamp());
  await set(ref(other.db, `${room}/seats/1`), { uid: other.uid, name: 'second' });
  await set(ref(host.db, `${room}/replies/${other.uid}`), '{"side":1}');
  await denied(set(ref(host.db, `${room}/replies/${other.uid}`), 'x'.repeat(1000)), 'a long text');
  await update(ref(host.db), { [room]: null });
});
