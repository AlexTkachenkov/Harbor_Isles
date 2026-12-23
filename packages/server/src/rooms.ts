/**
 * Game rooms for self-hosting. The server is the referee: it holds the full state and each
 * seat only ever receives its own redacted view.
 */
import { randomBytes, randomInt } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { apply, createGame, eventsFor, viewFor, type Action, type GameEvent, type GameState } from '../../engine/src/index.ts';

interface Member { name: string; token: string }
export interface Room { code: string; members: Member[]; state: GameState | null; touched: number }
/** What one seat is sent. */
export interface Snapshot { code: string; seat: number; names: string[]; view: GameState | null; events: GameEvent[] }

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_ROOMS = 200;
const IDLE_LIMIT = 24 * 60 * 60 * 1000;

export class RoomError extends Error {}

export class Rooms {
  private rooms = new Map<string, Room>();
  private listeners = new Map<string, Set<{ seat: number; send: (s: Snapshot) => void }>>();
  private file: string | null;

  /** file: where rooms are kept across restarts, or null to keep them in memory only. */
  constructor(file: string | null = null) {
    this.file = file;
    if (!file) return;
    try {
      for (const room of JSON.parse(readFileSync(file, 'utf8')) as Room[]) this.rooms.set(room.code, room);
    } catch { /* first run */ }
  }

  private persist() {
    if (!this.file) return;
    mkdirSync(dirname(this.file), { recursive: true });
    writeFileSync(`${this.file}.tmp`, JSON.stringify([...this.rooms.values()]));
    renameSync(`${this.file}.tmp`, this.file);
  }

  private member(name: unknown): Member {
    const clean = String(name ?? '').trim().slice(0, 14);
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

  create(name: unknown) {
    for (const [code, room] of this.rooms) if (Date.now() - room.touched > IDLE_LIMIT) this.rooms.delete(code);
    if (this.rooms.size >= MAX_ROOMS) throw new RoomError('serverFull');
    let code: string;
    do code = Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
    while (this.rooms.has(code));
    const host = this.member(name);
    this.rooms.set(code, { code, members: [host], state: null, touched: Date.now() });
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
    room.state = createGame({ players: room.members.length, seed: randomBytes(16).toString('hex') });
    this.changed(room, []);
  }

  /** Applies an action for the seat that owns the token. Returns an error code or null. */
  act(code: string, token: unknown, action: unknown): string | null {
    const room = this.get(code);
    const seat = this.seatOf(room, token);
    if (!room.state || typeof action !== 'object' || action === null) throw new RoomError('badAction');
    const result = apply(room.state, { ...(action as Action), player: seat });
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

  /** Sends the current snapshot now and again after every change. Returns an unsubscribe function. */
  watch(code: string, token: unknown, send: (s: Snapshot) => void) {
    const room = this.get(code);
    const listener = { seat: this.seatOf(room, token), send };
    const set = this.listeners.get(room.code) ?? new Set();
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
