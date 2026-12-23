/**
 * Checks database.rules.json against the local emulators (needs Java):
 *   npm run test:firebase
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, inMemoryPersistence, setPersistence, signInAnonymously } from 'firebase/auth';
import { connectDatabaseEmulator, get, getDatabase, goOffline, push, ref, serverTimestamp, set, update } from 'firebase/database';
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

  const move = push(at(ben, `${room}/actions`));
  await set(move, { uid: ben.uid, id: 1, action: '{}' });
  await denied(set(push(at(eve, `${room}/actions`)), { uid: eve.uid, id: 1, action: '{}' }), 'a move from outside');
  await denied(set(push(at(ben, `${room}/actions`)), { uid: host.uid, id: 2, action: '{}' }), 'a move as someone else');
  await denied(get(at(ben, `${room}/actions`)), 'reading the queue');
  assert.ok((await get(at(host, `${room}/actions`))).exists());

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
