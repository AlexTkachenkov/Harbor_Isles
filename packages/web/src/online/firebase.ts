/**
 * Online play on Firebase's free plan. There is no server code, so the host's browser is the
 * referee: it holds the full game and writes each player a view only they can read.
 * (The host could peek. The self-hosted server does not have that limit.)
 *
 * Data layout (database.rules.json enforces who may touch what):
 *   rooms/CODE/meta           { host, started, at }
 *   rooms/CODE/seats/0..3     { uid, name }
 *   rooms/CODE/views/UID      that player's view, as JSON text
 *   rooms/CODE/actions/ID     moves waiting for the referee
 *   rooms/CODE/replies/UID    the referee's answer to a player's last move
 *   secrets/CODE              the full game, readable by the host only
 */
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import {
  connectDatabaseEmulator, get, getDatabase, onChildAdded, onValue, push, ref, remove, serverTimestamp, set, update,
  type DataSnapshot, type Unsubscribe,
} from 'firebase/database';
import {
  apply, cleanName, createGame, eventsFor, legalActions, shownNames, viewFor,
  type Action, type GameEvent, type GameState, type PlayerId, type RngState,
} from '../../../engine/src/index.ts';
import type { Session } from '../session/session.ts';
import { signInAsGuest } from './auth.ts';
import { keepTicket, keptTicket, type OnlineBackend, type OnlineRoom, type RoomEvents } from './backend.ts';
import { firebaseConfig } from './config.ts';
import { readSnapshot, type Snapshot } from './snapshot.ts';

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);
// Tests point the page at the local emulators.
const emulator = (globalThis as { HARBOR_EMULATOR?: boolean }).HARBOR_EMULATOR;
if (emulator) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectDatabaseEmulator(db, '127.0.0.1', 9000);
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const REPLY_WAIT = 12_000;

interface Ticket { code: string; firebase: true }
interface Member { seat: number; uid: string; name: string }
interface Secret { seq: number; state: GameState; players: { uid: string; name: string }[] }

const randoms = (n: number) => crypto.getRandomValues(new Uint32Array(n));
const newCode = () => [...randoms(6)].map((n) => ALPHABET[n % ALPHABET.length]).join('');
/** Fresh generator state for every move, so dice and cards cannot be worked out. */
const freshRng = () => [...randoms(4)] as RngState;
const room = (code: string, path = '') => ref(db, `rooms/${code}${path && `/${path}`}`);

const denied = (e: unknown) => /permission[_ ]denied/i.test(String((e as Error)?.message ?? e));
/** Turn Firebase failures into the screen's error codes. */
function fail(e: unknown): never {
  if (denied(e)) throw new Error('notSetUp');
  const message = String((e as Error)?.message ?? '');
  throw new Error(/^[a-zA-Z]+$/.test(message) ? message : 'offline');
}

function nameFrom(raw: string): string {
  const clean = cleanName(raw);
  if (!clean) throw new Error('needName');
  return clean;
}

/** Who is seated. Another player's browser wrote these names and may not have cleaned them. */
function members(snapshot: DataSnapshot): Member[] {
  const list: Member[] = [];
  snapshot.forEach((child) => {
    list.push({ seat: Number(child.key), ...(child.val() as { uid: string; name: string }) });
  });
  list.sort((a, b) => a.seat - b.seat);
  const names = shownNames(list.map((m) => m.name));
  return list.map((m, i) => ({ ...m, name: names[i]! }));
}

/** What the screen sees of an online game, for the host and for guests. */
class FirebaseSession implements Session {
  private listeners: ((events: GameEvent[]) => void)[] = [];
  private latest: Snapshot;
  private submit: (action: Action) => Promise<string | null>;

  readonly code: string;

  constructor(code: string, first: Snapshot, submit: (action: Action) => Promise<string | null>) {
    this.code = code;
    this.latest = first;
    this.submit = submit;
  }

  get names() { return this.latest.names; }
  seat() { return this.latest.seat; }
  controls(player: PlayerId) { return player === this.latest.seat; }
  view() { return this.latest.view; }
  legal() { return legalActions(this.latest.view, this.latest.seat); }
  send(action: Action) { return this.submit(action); }
  subscribe(listener: (events: GameEvent[]) => void) { this.listeners.push(listener); }
  receive(snapshot: Snapshot) {
    if (snapshot.seq <= this.latest.seq) return;
    this.latest = snapshot;
    for (const listener of this.listeners) listener(snapshot.events);
  }
}

/* ---------- host: the referee ---------- */

class Host implements OnlineRoom {
  private stops: Unsubscribe[] = [];
  private seated: Member[] = [];
  private secret: Secret | null = null;
  private session: FirebaseSession | null = null;
  private code: string;
  private uid: string;
  private events: RoomEvents;

  constructor(code: string, uid: string, events: RoomEvents) {
    this.code = code;
    this.uid = uid;
    this.events = events;
  }

  async open() {
    keepTicket<Ticket>({ code: this.code, firebase: true });
    const saved = (await get(ref(db, `secrets/${this.code}`))).val() as string | null;
    if (saved) this.begin(JSON.parse(saved) as Secret);
    this.stops.push(onValue(room(this.code, 'seats'), (snapshot) => {
      this.seated = members(snapshot);
      if (!this.secret) this.events.lobby({ code: this.code, seat: 0, names: this.seated.map((m) => m.name) });
    }));
  }

  async start() {
    if (this.secret) throw new Error('alreadyStarted');
    if (this.seated.length < 2) throw new Error('needPlayers');
    const players = this.seated.map(({ uid, name }) => ({ uid, name }));
    const seed = [...randoms(4)].join('-');
    const secret: Secret = { seq: 1, state: createGame({ players: players.length, seed }), players };
    await this.write(secret, []).catch(fail);
    this.begin(secret);
  }

  private snapshot(secret: Secret, seat: number, events: GameEvent[]): Snapshot {
    return {
      seq: secret.seq, seat, names: shownNames(secret.players.map((p) => p.name)),
      view: viewFor(secret.state, seat), events: eventsFor(events, seat),
    };
  }

  /** Save the game and send every player their own view, all at once. */
  private write(secret: Secret, events: GameEvent[], extra: Record<string, unknown> = {}) {
    const changes: Record<string, unknown> = { [`secrets/${this.code}`]: JSON.stringify(secret), ...extra };
    secret.players.forEach((p, seat) => {
      changes[`rooms/${this.code}/views/${p.uid}`] = JSON.stringify(this.snapshot(secret, seat, events));
    });
    changes[`rooms/${this.code}/meta/started`] = true;
    return update(ref(db), changes);
  }

  private begin(secret: Secret) {
    this.secret = secret;
    this.session = new FirebaseSession(this.code, this.snapshot(secret, 0, []), async (action) => this.play(0, action));
    this.stops.push(onChildAdded(room(this.code, 'actions'), (child) => this.receive(child)));
    this.events.session(this.session);
  }

  /** Apply a move for a seat. Returns an error code, or null. */
  private play(seat: number, action: Action, extra: Record<string, unknown> = {}): string | null {
    const secret = this.secret!;
    let result;
    try { result = apply({ ...secret.state, rng: freshRng() }, { ...action, player: seat }); }
    catch { return 'badAction'; }
    if (!result.ok) return result.error;
    this.secret = { ...secret, seq: secret.seq + 1, state: result.state };
    // Firebase applies writes locally at once and in order, so there is no need to wait.
    void this.write(this.secret, result.events, extra).catch(() => {});
    this.session!.receive(this.snapshot(this.secret, 0, result.events));
    return null;
  }

  private receive(child: DataSnapshot) {
    const { uid, id, action } = child.val() as { uid: string; id: number; action: string };
    const seat = this.secret!.players.findIndex((p) => p.uid === uid);
    const done = { [`rooms/${this.code}/actions/${child.key}`]: null };
    if (seat < 1) return void update(ref(db), done);
    let error: string | null = 'badAction';
    try {
      const parsed = JSON.parse(action) as Action;
      if (parsed && typeof parsed === 'object') error = this.play(seat, parsed, done);
    } catch { /* not JSON */ }
    const reply = { [`rooms/${this.code}/replies/${uid}`]: { id, error } };
    void update(ref(db), error ? { ...reply, ...done } : reply);
  }

  /** The game cannot go on without its referee, so leaving closes the room. */
  leave() {
    this.stops.forEach((stop) => stop());
    this.stops = [];
    keepTicket(null);
    void update(ref(db), { [`rooms/${this.code}`]: null, [`secrets/${this.code}`]: null }).catch(() => {});
  }
}

/* ---------- guests ---------- */

class Guest implements OnlineRoom {
  private stops: Unsubscribe[] = [];
  private session: FirebaseSession | null = null;
  private moves = 0;
  private code: string;
  private uid: string;
  private events: RoomEvents;

  constructor(code: string, uid: string, events: RoomEvents) {
    this.code = code;
    this.uid = uid;
    this.events = events;
  }

  open() {
    keepTicket<Ticket>({ code: this.code, firebase: true });
    this.stops.push(
      onValue(room(this.code, 'meta'), (snapshot) => {
        if (snapshot.exists()) return;
        const finished = this.session !== null && this.session.view().winner !== null;
        this.stop();
        // After a finished game the host leaving must not clear the final screen.
        if (!finished) this.events.gone();
      }),
      onValue(room(this.code, 'seats'), (snapshot) => {
        if (this.session) return;
        const list = members(snapshot);
        const seat = list.findIndex((m) => m.uid === this.uid);
        if (seat >= 0) this.events.lobby({ code: this.code, seat, names: list.map((m) => m.name) });
      }),
      onValue(room(this.code, `views/${this.uid}`), (snapshot) => {
        const text = snapshot.val() as string | null;
        if (!text) return;
        const view = readSnapshot(text);
        if (!view) return;
        if (this.session) return this.session.receive(view);
        this.session = new FirebaseSession(this.code, view, (action) => this.send(action));
        this.events.session(this.session);
      }),
    );
  }

  /** Put a move in the queue and wait for the referee's answer. */
  private send(action: Action): Promise<string | null> {
    const id = Date.now() * 100 + (this.moves++ % 100);
    return new Promise((resolve) => {
      let stop: Unsubscribe | null = null;
      const finish = (error: string | null) => {
        clearTimeout(timer);
        stop?.();
        resolve(error);
      };
      const timer = setTimeout(() => finish('hostAway'), REPLY_WAIT);
      stop = onValue(room(this.code, `replies/${this.uid}`), (snapshot) => {
        const reply = snapshot.val() as { id: number; error?: string } | null;
        if (reply?.id === id) finish(reply.error ?? null);
      });
      set(push(room(this.code, 'actions')), { uid: this.uid, id, action: JSON.stringify(action) })
        .catch(() => finish('offline'));
    });
  }

  async start() { throw new Error('hostOnly'); }

  private stop() {
    this.stops.forEach((stop) => stop());
    this.stops = [];
    keepTicket(null);
  }

  leave() {
    const seated = this.session === null;
    this.stop();
    // Before the game starts, free the seat for someone else.
    if (seated) void get(room(this.code, 'seats')).then((snapshot) => {
      const mine = members(snapshot).find((m) => m.uid === this.uid);
      if (mine) return remove(room(this.code, `seats/${mine.seat}`));
    }).catch(() => {});
  }
}

/* ---------- entry ---------- */

async function create(rawName: string, events: RoomEvents): Promise<OnlineRoom> {
  const name = nameFrom(rawName);
  const uid = await signInAsGuest(auth).catch(fail);
  // A code that is already taken is refused by the rules, so try another.
  for (let attempt = 0; attempt < 3; attempt++) {
    const code = newCode();
    try {
      await update(room(code), { meta: { host: uid, started: false, at: serverTimestamp() }, 'seats/0': { uid, name } });
    } catch (e) {
      if (denied(e)) continue;
      fail(e);
    }
    const host = new Host(code, uid, events);
    await host.open().catch(fail);
    return host;
  }
  throw new Error('notSetUp');
}

async function join(rawCode: string, rawName: string, events: RoomEvents): Promise<OnlineRoom> {
  const name = nameFrom(rawName);
  const code = rawCode.toUpperCase();
  if (!/^[A-Z2-9]{6}$/.test(code)) throw new Error('noRoom');
  const uid = await signInAsGuest(auth).catch(fail);
  const meta = (await get(room(code, 'meta')).catch(fail)).val() as { host: string; started: boolean } | null;
  if (!meta) throw new Error('noRoom');
  if (meta.host === uid) throw new Error('alreadySeated');
  const list = members(await get(room(code, 'seats')).catch(fail));
  if (!list.some((m) => m.uid === uid)) {
    if (meta.started) throw new Error('alreadyStarted');
    let taken = false;
    for (const seat of [1, 2, 3].filter((n) => !list.some((m) => m.seat === n))) {
      try {
        await set(room(code, `seats/${seat}`), { uid, name });
        taken = true;
        break;
      } catch (e) {
        if (!denied(e)) fail(e); // someone else got that seat first
      }
    }
    if (!taken) throw new Error('roomFull');
  }
  const guest = new Guest(code, uid, events);
  guest.open();
  return guest;
}

async function resume(events: RoomEvents): Promise<OnlineRoom | null> {
  const ticket = keptTicket<Ticket>();
  if (!ticket?.firebase) return null;
  try {
    const uid = await signInAsGuest(auth);
    const meta = (await get(room(ticket.code, 'meta'))).val() as { host: string } | null;
    if (!meta) { keepTicket(null); return null; }
    if (meta.host === uid) {
      const host = new Host(ticket.code, uid, events);
      await host.open();
      return host;
    }
    const guest = new Guest(ticket.code, uid, events);
    guest.open();
    return guest;
  } catch { return null; }
}

export const backend: OnlineBackend = { create, join, resume };
