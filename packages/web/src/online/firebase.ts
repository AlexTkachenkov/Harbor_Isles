/**
 * Online play on Firebase's free plan. There is no server code, so the host's browser is the
 * referee: it holds the full game and writes each player a view only they can read.
 * (The host could peek. The self-hosted server does not have that limit.)
 *
 * Data layout (database.rules.json enforces who may touch what):
 *   rooms/CODE/meta           { host, started, at }
 *   rooms/CODE/seats/0..3     { uid, name }
 *   rooms/CODE/views/UID      that player's view, as JSON text; before the start, everyone's colours (lobby.ts)
 *   rooms/CODE/actions/UID    a player's move or message waiting for the referee, one at a time; before the start, a change of name or colour
 *   rooms/CODE/replies/UID    the referee's answer to a player's last move, and under it:
 *   .../UID/chat              what that player may read of the chat, as JSON text
 *   .../UID/said              the answer to that player's last message
 *   secrets/CODE              the full game, readable by the host only
 */
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import {
  connectDatabaseEmulator, get, getDatabase, onChildAdded, onValue, ref, remove, serverTimestamp, set, update,
  type DataSnapshot, type Unsubscribe,
} from 'firebase/database';
import {
  apply, cleanText, createGame, eventsFor, heardBy, legalActions, readChat, say, viewFor,
  type Action, type ChatMessage, type GameEvent, type GameState, type PlayerId, type RngState,
} from '../../../engine/src/index.ts';
import { Chat } from '../session/chat.ts';
import type { Session } from '../session/session.ts';
import { signInAsGuest } from './auth.ts';
import { keepTicket, keptTicket, type Lobby, type OnlineBackend, type OnlineRoom, type Profile, type RoomEvents } from './backend.ts';
import { firebaseConfig } from './config.ts';
import { profileRequest, readColors, readProfileRequest, seatColors, writeColors, type Colors } from './lobby.ts';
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
/** How long a move or message waits for the one before it. */
const TURN_WAIT = 1500;
/** How long until a move without an answer is sent again. */
const SEND_AGAIN = 3000;

interface Ticket { code: string; firebase: true }
interface Member { seat: number; uid: string; name: string }
interface Secret { seq: number; state: GameState; players: { uid: string; name: string; color?: number }[]; chat?: ChatMessage[] }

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

function cleanName(name: string): string {
  const clean = name.trim().slice(0, 14);
  if (!clean) throw new Error('needName');
  return clean;
}

function members(snapshot: DataSnapshot): Member[] {
  const list: Member[] = [];
  snapshot.forEach((child) => {
    list.push({ seat: Number(child.key), ...(child.val() as { uid: string; name: string }) });
  });
  return list.sort((a, b) => a.seat - b.seat);
}

/** What the screen shows of a room before the game starts. */
function lobbyOf(code: string, uid: string, seated: Member[], known: Colors): Lobby {
  const colors = seatColors(seated, known);
  return {
    code, seat: seated.findIndex((m) => m.uid === uid),
    names: seated.map((m) => m.name), colors: seated.map((m) => colors[m.uid]!),
  };
}

/** What the screen sees of an online game, for the host and for guests. */
class FirebaseSession implements Session {
  private listeners: ((events: GameEvent[]) => void)[] = [];
  private latest: Snapshot;
  private submit: (action: Action) => Promise<string | null>;

  readonly code: string;
  readonly chat: Chat;

  constructor(code: string, first: Snapshot, submit: (action: Action) => Promise<string | null>, chat: Chat) {
    this.chat = chat;
    this.code = code;
    this.latest = first;
    this.submit = submit;
  }

  get names() { return this.latest.names; }
  get colors() { return this.latest.colors; }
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
  private colors: Colors = {};
  /** While the first deal is being written. */
  private starting: Promise<void> | null = null;
  private secret: Secret | null = null;
  private session: FirebaseSession | null = null;
  /** The last move taken from each guest. */
  private handled = new Map<string, number>();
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
    // After a reload in the lobby, the colours are in the host's own view.
    else this.colors = readColors((await get(room(this.code, `views/${this.uid}`))).val()) ?? {};
    this.stops.push(
      onValue(room(this.code, 'seats'), (snapshot) => {
        this.seated = members(snapshot);
        this.lobby();
      }),
      onChildAdded(room(this.code, 'actions'), (child) => this.receive(child)),
    );
  }

  /** Show the room as it is now, and tell everyone their colours if somebody came or went. */
  private lobby() {
    if (this.secret || this.starting) return;
    const colors = seatColors(this.seated, this.colors);
    const news = writeColors(colors) !== writeColors(this.colors);
    this.colors = colors;
    if (news) void update(ref(db), this.colorViews()).catch(() => {});
    this.events.lobby(lobbyOf(this.code, this.uid, this.seated, colors));
  }

  private colorViews(): Record<string, unknown> {
    return Object.fromEntries(this.seated.map((m) => [`rooms/${this.code}/views/${m.uid}`, writeColors(this.colors)]));
  }

  async change(profile: Profile) {
    const error = this.setProfile(this.uid, profile);
    if (error) throw new Error(error);
  }

  /** Give a player a new name or colour, if they may have it. Returns an error code, or null. */
  private setProfile(uid: string, { name, color }: Profile, extra: Record<string, unknown> = {}): string | null {
    if (this.secret || this.starting) return 'alreadyStarted';
    const member = this.seated.find((m) => m.uid === uid);
    if (!member) return 'notSeated';
    const changes = { ...extra };
    if (name !== undefined) {
      try { changes[`rooms/${this.code}/seats/${member.seat}/name`] = cleanName(name); } catch { return 'needName'; }
    }
    if (color !== undefined) {
      if (this.seated.some((m) => m.uid !== uid && this.colors[m.uid] === color)) return 'colorTaken';
      this.colors = { ...this.colors, [uid]: color };
      Object.assign(changes, this.colorViews());
    }
    // As with moves, this browser sees its own writes at once.
    void update(ref(db), changes).catch(() => {});
    this.lobby();
    return null;
  }

  async start() {
    if (this.secret || this.starting) throw new Error('alreadyStarted');
    if (this.seated.length < 2) throw new Error('needPlayers');
    const players = this.seated.map(({ uid, name }) => ({ uid, name, color: this.colors[uid]! }));
    // Not a text seed: that is cut to 32 bits, few enough to find the whole deck by trying them against the board.
    const secret: Secret = { seq: 1, state: createGame({ players: players.length, seed: freshRng() }), players };
    this.starting = this.write(secret, []);
    try {
      await this.starting;
      this.begin(secret);
    } catch (e) {
      fail(e);
    } finally {
      this.starting = null;
      this.lobby(); // shows nothing once the game is on
    }
  }

  private snapshot(secret: Secret, seat: number, events: GameEvent[]): Snapshot {
    return {
      seq: secret.seq, seat, names: secret.players.map((p) => p.name),
      // A game saved before colours could be picked has the usual ones.
      colors: secret.players.map((p, i) => p.color ?? i),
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
    this.session = new FirebaseSession(this.code, this.snapshot(secret, 0, []), async (action) => this.play(0, action),
      new Chat('host', heardBy(secret.chat ?? [], 0), async (text, to) => this.say(0, text, to)));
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

  /**
   * Pass on what a player said, to those who may read it. Returns an error code, or null. A refused message is only
   * answered: sending the chat along would let a few bytes of spam cost many thousands, again and again.
   */
  private say(seat: number, text: unknown, to: unknown, id?: number, extra: Record<string, unknown> = {}): string | null {
    const secret = this.secret!;
    const result = say(secret.chat ?? [], seat, to, text, secret.players.length, Date.now());
    const error = result.ok ? null : result.error;
    const place = (other: number) => `rooms/${this.code}/replies/${secret.players[other]!.uid}`;
    const changes = { ...extra };
    if (seat) changes[`${place(seat)}/said`] = { id, error };
    if (result.ok) {
      const { chat } = result;
      this.secret = { ...secret, chat };
      changes[`secrets/${this.code}`] = JSON.stringify(this.secret);
      secret.players.forEach((_, other) => {
        if (other && heardBy(chat.slice(-1), other).length) changes[`${place(other)}/chat`] = JSON.stringify(heardBy(chat, other));
      });
      this.session!.chat.receive(heardBy(chat, 0));
    }
    // Rules that don't know the chat refuse all of this. The queue must be freed all the same, or the player is stuck.
    void update(ref(db), changes).catch(() => update(ref(db), extra)).catch(() => {});
    return error;
  }

  private receive(child: DataSnapshot) {
    // A guest can be quicker than the answer to the first deal, so their move waits for it.
    if (this.starting) return void this.starting.catch(() => {}).then(() => this.receive(child));
    const { uid, id, action } = child.val() as { uid: string; id: number; action: string };
    const done = { [`rooms/${this.code}/actions/${child.key}`]: null };
    // Sent again before the answer arrived: that is on its way already.
    if (this.handled.get(uid) === id) return void update(ref(db), done).catch(() => {});
    this.handled.set(uid, id);
    if (!this.secret) {
      const profile = readProfileRequest(action);
      return this.answer(uid, id, profile ? this.setProfile(uid, profile, done) : 'badAction', done);
    }
    const seat = this.secret.players.findIndex((p) => p.uid === uid);
    if (seat < 1) return void update(ref(db), done);
    let error: string | null = 'badAction';
    try {
      const parsed = JSON.parse(action) as Action;
      const words = parsed as unknown as { type: string; text: unknown; to: unknown } | null;
      if (words?.type === 'chat') return void this.say(seat, words.text, words.to, id, done);
      if (parsed && typeof parsed === 'object') error = this.play(seat, parsed, done);
    } catch { /* not JSON */ }
    this.answer(uid, id, error, done);
  }

  /** Tell a player what became of their request. One that went through has already left the queue. */
  private answer(uid: string, id: number, error: string | null, done: Record<string, unknown>) {
    const place = `rooms/${this.code}/replies/${uid}`;
    const reply = { [`${place}/id`]: id, [`${place}/error`]: error };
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
  private seated: Member[] = [];
  private colors: Colors = {};
  private moves = 0;
  private asking: Promise<unknown> = Promise.resolve();
  private caughtUp = false;
  private chat = new Chat('host', [], (text, to) => this.say(text, to));
  /** Changes of name and colour go one at a time, because there is one place for the answer. */
  private changing: Promise<unknown> = Promise.resolve();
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
        this.seated = members(snapshot);
        this.lobby();
      }),
      onValue(room(this.code, `views/${this.uid}`), (snapshot) => {
        const text = snapshot.val() as string | null;
        if (!text) return;
        const view = readSnapshot(text);
        if (!view) {
          this.colors = readColors(text) ?? this.colors;
          return this.lobby();
        }
        if (this.session) return this.session.receive(view);
        this.session = new FirebaseSession(this.code, view, (action) => this.send(action), this.chat);
        this.events.session(this.session);
      }),
      onValue(room(this.code, `replies/${this.uid}/chat`), (snapshot) => {
        // The first answer is what was said before this page was opened.
        this.chat.receive(readChat(snapshot.val()), !this.caughtUp);
        this.caughtUp = true;
      }),
    );
  }

  private lobby() {
    if (this.session) return;
    const lobby = lobbyOf(this.code, this.uid, this.seated, this.colors);
    if (lobby.seat >= 0) this.events.lobby(lobby);
  }

  async change(profile: Profile) {
    const wish = profile.name === undefined ? profile : { ...profile, name: cleanName(profile.name) };
    const answer = this.changing.then(() => this.send(profileRequest(wish)));
    this.changing = answer;
    const error = await answer;
    if (error) throw new Error(error);
  }

  /** Put a move, or a change in the lobby, in the queue and wait for the referee's answer. */
  private send(action: object): Promise<string | null> {
    return this.ask(action, `replies/${this.uid}`);
  }

  /** Messages have their own place for the answer, so it can't be mistaken for that to a move. */
  private say(text: string, to: PlayerId | null) {
    return this.ask({ type: 'chat', text: cleanText(text), to }, `replies/${this.uid}/said`);
  }

  /**
   * The queue has room for one, so a move made while a message is on its way goes right after it. If that takes long, the
   * host is away: then it is tried all the same, and the rules refuse it.
   */
  private ask(action: object, place: string): Promise<string | null> {
    const answer = Promise.race([this.asking, new Promise((next) => setTimeout(next, TURN_WAIT))]).then(() => this.put(action, place));
    this.asking = answer;
    return answer;
  }

  private put(action: object, place: string): Promise<string | null> {
    const id = Date.now() * 100 + (this.moves++ % 100);
    return new Promise((resolve) => {
      let stop: Unsubscribe | null = null;
      const put = () => set(room(this.code, `actions/${this.uid}`), { uid: this.uid, id, action: JSON.stringify(action) });
      // A host who loses the connection while emptying this place empties it once more when back, and this move could be
      // what is there by then. If it still waits, the rules refuse the second copy; if the host has it, it is ignored.
      const again = setInterval(() => { put().catch(() => {}); }, SEND_AGAIN);
      const finish = (error: string | null) => {
        clearTimeout(timer);
        clearInterval(again);
        stop?.();
        resolve(error);
      };
      const timer = setTimeout(() => finish('hostAway'), REPLY_WAIT);
      stop = onValue(room(this.code, place), (snapshot) => {
        const reply = snapshot.val() as { id: number; error?: string } | null;
        if (reply?.id === id) finish(reply.error ?? null);
      });
      // The rules refuse another move while the referee has not taken the first, so nothing piles up while the host is away.
      put().catch((e) => finish(denied(e) ? 'hostAway' : 'offline'));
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
  const name = cleanName(rawName);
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
  const name = cleanName(rawName);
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
