/**
 * Game rooms for self-hosting. The server is the referee: it holds the full state and each
 * seat only ever receives its own redacted view.
 */
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { apply, createGame, eventsFor, viewFor, type Action, type GameEvent, type GameState, type RngState } from '../../engine/src/index.ts';

interface Member { name: string; token: string; color: number }
/** touched: the last change, or the last time a connected player dropped off. */
export interface Room { code: string; members: Member[]; state: GameState | null; touched: number; owner: string }
/** What one seat is sent. */
export interface Snapshot { code: string; seat: number; names: string[]; colors: number[]; view: GameState | null; events: GameEvent[] }

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
/** As many as the page has (COLOR_CHOICES in web/src/theme.ts). */
const COLORS = [0, 1, 2, 3];
const MAX_ROOMS = 200;
const MAX_PER_VISITOR = 5;
/** Idle means nobody is connected and nothing changes. A game this idle is dropped. */
const IDLE_LIMIT = 24 * 60 * 60 * 1000;
/** A lobby nobody started, or a game still placing its first pieces, is dropped much sooner. */
const LOBBY_LIMIT = 60 * 60 * 1000;
/** Lobbies and finished games make way for a new game only when idle this long: a phone drops off whenever its screen locks. */
const AWAY_LIMIT = 5 * 60 * 1000;
const SWEEP_EVERY = 60 * 60 * 1000;
/** Live update streams one seat may hold open, for a few tabs and reconnects. */
const MAX_STREAMS_PER_SEAT = 3;

/** Fresh random state for the whole generator, so dice and cards cannot be worked out. */
const freshRng = (): RngState => [randomInt(2 ** 32), randomInt(2 ** 32), randomInt(2 ** 32), randomInt(2 ** 32)];

export class RoomError extends Error {}

export class Rooms {
  private rooms = new Map<string, Room>();
  private listeners = new Map<string, Set<{ seat: number; send: (s: Snapshot) => void; close: () => void }>>();
  private file: string | null;
  private startedAt = Date.now();

  /** file: where rooms are kept across restarts, or null to keep them in memory only. */
  constructor(file: string | null = null) {
    this.file = file;
    setInterval(() => {
      // A full disk must not take the server down from a timer.
      try { this.expire(); } catch (e) { console.error(e); }
    }, SWEEP_EVERY).unref();
    if (!file) return;
    try {
      for (const room of JSON.parse(readFileSync(file, 'utf8')) as Room[]) {
        room.members.forEach((m, seat) => { m.color ??= seat; }); // kept before colours could be picked
        this.rooms.set(room.code, room);
      }
    } catch { /* first run */ }
  }

  private persist() {
    if (!this.file) return;
    mkdirSync(dirname(this.file), { recursive: true });
    writeFileSync(`${this.file}.tmp`, JSON.stringify([...this.rooms.values()]));
    renameSync(`${this.file}.tmp`, this.file);
  }

  private cleanName(name: unknown): string {
    const clean = String(name ?? '').trim().slice(0, 14);
    if (!clean) throw new RoomError('needName');
    return clean;
  }

  /** A newcomer gets the usual colour of their seat, or the first free one if that is taken. */
  private member(name: unknown, others: Member[] = []): Member {
    const free = COLORS.filter((c) => !others.some((m) => m.color === c));
    const color = free.includes(others.length) ? others.length : free[0]!;
    return { name: this.cleanName(name), token: randomBytes(24).toString('base64url'), color };
  }

  private get(code: string): Room {
    const room = this.rooms.get(code.toUpperCase());
    if (!room) throw new RoomError('noRoom');
    return room;
  }

  private seatOf(room: Room, token: unknown): number {
    const seat = room.members.findIndex((m) => m.token === token);
    if (seat < 0) throw new RoomError('notSeated');
    return seat;
  }

  private watched(code: string) { return (this.listeners.get(code)?.size ?? 0) > 0; }

  /** How long nobody has been connected and nothing has changed. Time the server was down does not count. */
  private idle(room: Room) {
    return this.watched(room.code) ? 0 : Date.now() - Math.max(room.touched, this.startedAt);
  }

  private drop(room: Room) {
    this.rooms.delete(room.code);
    this.listeners.delete(room.code);
  }

  /** Drops everything idle for too long. Runs every hour and before each new game. */
  private expire() {
    const old = [...this.rooms.values()].filter((r) => {
      const begun = r.state && !r.state.turn.phase.startsWith('setup');
      return this.idle(r) > (begun ? IDLE_LIMIT : LOBBY_LIMIT);
    });
    if (!old.length) return;
    old.forEach((r) => this.drop(r));
    this.persist();
  }

  /**
   * Drops one of these rooms to make way for a new game: a finished one, else a lobby, longest
   * idle first. A game being played never makes way, connected or not. False if none can go.
   */
  private makeWay(among: Room[]): boolean {
    const spare = among
      .filter((r) => (!r.state || r.state.winner !== null) && this.idle(r) > AWAY_LIMIT)
      .sort((a, b) => Number(!a.state) - Number(!b.state) || this.idle(b) - this.idle(a))[0];
    if (spare) this.drop(spare);
    return !!spare;
  }

  /** visitor: whatever identifies the person asking, normally their network address. */
  create(name: unknown, visitor = 'local') {
    this.expire();
    const host = this.member(name);
    const owner = createHash('sha256').update(visitor).digest('hex').slice(0, 16);
    const own = [...this.rooms.values()].filter((r) => r.owner === owner);
    if (own.length >= MAX_PER_VISITOR && !this.makeWay(own)) throw new RoomError('tooManyGames');
    if (this.rooms.size >= MAX_ROOMS && !this.makeWay([...this.rooms.values()])) throw new RoomError('serverFull');
    let code: string;
    do code = Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
    while (this.rooms.has(code));
    this.rooms.set(code, { code, members: [host], state: null, touched: Date.now(), owner });
    this.persist();
    return { code, token: host.token };
  }

  join(code: string, name: unknown) {
    const room = this.get(code);
    if (room.state) throw new RoomError('alreadyStarted');
    if (room.members.length >= 4) throw new RoomError('roomFull');
    const member = this.member(name, room.members);
    room.members.push(member);
    this.changed(room, []);
    return { code: room.code, token: member.token };
  }

  /** Change a player's own name, colour or both, until the game starts. */
  profile(code: string, token: unknown, name: unknown, color: unknown) {
    const room = this.get(code);
    const me = room.members[this.seatOf(room, token)]!;
    if (room.state) throw new RoomError('alreadyStarted');
    const newName = name === undefined ? me.name : this.cleanName(name);
    if (color !== undefined) {
      if (!COLORS.includes(color as number)) throw new RoomError('badRequest');
      if (room.members.some((m) => m !== me && m.color === color)) throw new RoomError('colorTaken');
      me.color = color as number;
    }
    me.name = newName;
    this.changed(room, []);
  }

  start(code: string, token: unknown) {
    const room = this.get(code);
    if (this.seatOf(room, token) !== 0) throw new RoomError('hostOnly');
    if (room.state) throw new RoomError('alreadyStarted');
    if (room.members.length < 2) throw new RoomError('needPlayers');
    room.state = createGame({ players: room.members.length, seed: freshRng() });
    this.changed(room, []);
  }

  /** Applies an action for the seat that owns the token. Returns an error code or null. */
  act(code: string, token: unknown, action: unknown): string | null {
    const room = this.get(code);
    const seat = this.seatOf(room, token);
    if (!room.state || typeof action !== 'object' || action === null) throw new RoomError('badAction');
    // New randomness for every action: what was seen so far says nothing about the next roll or steal.
    const result = apply({ ...room.state, rng: freshRng() }, { ...(action as Action), player: seat });
    if (!result.ok) return result.error;
    room.state = result.state;
    this.changed(room, result.events);
    return null;
  }

  snapshot(code: string, token: unknown, events: GameEvent[] = []): Snapshot {
    const room = this.get(code);
    return this.seatSnapshot(room, this.seatOf(room, token), events);
  }

  private seatSnapshot(room: Room, seat: number, events: GameEvent[]): Snapshot {
    return {
      code: room.code, seat, names: room.members.map((m) => m.name), colors: room.members.map((m) => m.color),
      view: room.state && viewFor(room.state, seat), events: eventsFor(events, seat),
    };
  }

  /**
   * Sends the current snapshot now and again after every change. Returns an unsubscribe function.
   * A seat holds only a few streams: opening one more calls close on its oldest.
   */
  watch(code: string, token: unknown, send: (s: Snapshot) => void, close: () => void = () => {}) {
    const room = this.get(code);
    const listener = { seat: this.seatOf(room, token), send, close };
    const set = this.listeners.get(room.code) ?? new Set();
    const mine = [...set].filter((l) => l.seat === listener.seat);
    for (const old of mine.slice(0, mine.length - MAX_STREAMS_PER_SEAT + 1)) { set.delete(old); old.close(); }
    this.listeners.set(room.code, set.add(listener));
    send(this.seatSnapshot(room, listener.seat, []));
    return () => { if (set.delete(listener)) room.touched = Date.now(); };
  }

  private changed(room: Room, events: GameEvent[]) {
    room.touched = Date.now();
    this.persist();
    for (const l of this.listeners.get(room.code) ?? []) l.send(this.seatSnapshot(room, l.seat, events));
  }
}
