/**
 * Game rooms for self-hosting. The server is the referee: it holds the full state and each
 * seat only ever receives its own redacted view.
 */
import { createHmac, randomBytes, randomInt } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { apply, cleanName, createGame, eventsFor, shownNames, viewFor, type Action, type GameEvent, type GameState, type RngState } from '../../engine/src/index.ts';

interface Member { name: string; token: string }
/** owner: who made it, as a keyed hash (see `salt`); empty after a restart. Never saved. */
export interface Room { code: string; members: Member[]; state: GameState | null; touched: number; owner: string }
/** What one seat is sent. */
export interface Snapshot { code: string; seat: number; names: string[]; view: GameState | null; events: GameEvent[] }

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_ROOMS = 200;
const MAX_PER_VISITOR = 5;
const IDLE_LIMIT = 24 * 60 * 60 * 1000;
/** A lobby nobody started is dropped much sooner. */
const LOBBY_LIMIT = 60 * 60 * 1000;
/** Live update streams one seat may hold open, for a few tabs and reconnects. */
const MAX_STREAMS_PER_SEAT = 3;

/** Fresh random state for the whole generator, so dice and cards cannot be worked out. */
const freshRng = (): RngState => [randomInt(2 ** 32), randomInt(2 ** 32), randomInt(2 ** 32), randomInt(2 ** 32)];

export class RoomError extends Error {}

export class Rooms {
  private rooms = new Map<string, Room>();
  private listeners = new Map<string, Set<{ seat: number; send: (s: Snapshot) => void; close: () => void }>>();
  private file: string | null;
  /** Keys the hashes of visitors' addresses. Never saved, so they mean nothing outside this run. */
  private salt = randomBytes(32);

  /** file: where rooms are kept across restarts, or null to keep them in memory only. */
  constructor(file: string | null = null) {
    this.file = file;
    if (!file) return;
    try {
      for (const room of JSON.parse(readFileSync(file, 'utf8')) as Room[]) {
        const names = shownNames(room.members.map((m) => m.name));
        const members = room.members.map((m, seat) => ({ ...m, name: names[seat]! }));
        this.rooms.set(room.code, { ...room, members, owner: '' });
      }
    } catch { return; /* first run */ }
    this.expire();
    // Older versions saved a hash of each creator's address: write the file again without it.
    try { this.persist(); } catch (e) { console.error(e); }
  }

  /** Forgets games past their time, in the file too. Called now and then, so names don't outstay them. */
  sweep() {
    const before = this.rooms.size;
    this.expire();
    if (this.rooms.size < before) this.persist();
  }

  private persist() {
    if (!this.file) return;
    mkdirSync(dirname(this.file), { recursive: true });
    writeFileSync(`${this.file}.tmp`, JSON.stringify([...this.rooms.values()].map(({ owner, ...room }) => room)));
    renameSync(`${this.file}.tmp`, this.file);
  }

  private member(name: unknown): Member {
    const clean = cleanName(name);
    if (!clean) throw new RoomError('needName');
    return { name: clean, token: randomBytes(24).toString('base64url') };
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

  private expire() {
    for (const [code, room] of this.rooms)
      if (!this.watched(code) && Date.now() - room.touched > (room.state ? IDLE_LIMIT : LOBBY_LIMIT)) this.rooms.delete(code);
  }

  /**
   * One visitor may keep only a few games. At the limit their oldest game that nobody is
   * connected to makes way; if all are in use, the new one is refused.
   */
  private makeSpaceFor(owner: string) {
    const own = [...this.rooms.values()].filter((r) => r.owner === owner);
    if (own.length < MAX_PER_VISITOR) return;
    const unused = own.filter((r) => !this.watched(r.code)).sort((a, b) => a.touched - b.touched)[0];
    if (!unused) throw new RoomError('tooManyGames');
    this.rooms.delete(unused.code);
  }

  /** visitor: whatever identifies the person asking, normally their network address. */
  create(name: unknown, visitor = 'local') {
    this.expire();
    const host = this.member(name);
    const owner = createHmac('sha256', this.salt).update(visitor).digest('hex');
    this.makeSpaceFor(owner);
    if (this.rooms.size >= MAX_ROOMS) throw new RoomError('serverFull');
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
    const member = this.member(name);
    room.members.push(member);
    this.changed(room, []);
    return { code: room.code, token: member.token };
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
      code: room.code, seat, names: room.members.map((m) => m.name),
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
    return () => { set.delete(listener); };
  }

  private changed(room: Room, events: GameEvent[]) {
    room.touched = Date.now();
    this.persist();
    for (const l of this.listeners.get(room.code) ?? []) l.send(this.seatSnapshot(room, l.seat, events));
  }
}
