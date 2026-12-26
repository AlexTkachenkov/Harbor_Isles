/**
 * Stands in for the Firebase packages in online.test.ts: one database in memory, shared by everybody, that
 * follows database.rules.json. It covers what online/firebase.ts uses and no more. The real rules engine is
 * checked by `npm run test:firebase`.
 */
import { readFileSync } from 'node:fs';

type Tree = Record<string, unknown>;
interface Auth { currentUser: { uid: string } | null; authStateReady(): Promise<void> }
export interface Db { auth: Auth }
interface Ref { db: Db; path: string[] }
interface Listener { ref: Ref; seen: string; call(value: unknown): void }

const rules = JSON.parse(readFileSync(new URL('../../../../database.rules.json', import.meta.url), 'utf8')).rules as Tree;
let tree: Tree = {};
let listeners: Listener[] = [];
/** Who signs in next. */
export const people = { next: '' };
/** Writes to these places are refused as well, as by rules that are older than the page. */
export const older = { refuse: null as RegExp | null };
/** Every write that the rules refused. */
export const refused: string[] = [];

/* ---------- the tree ---------- */

const parts = (path: string) => path.split('/').filter(Boolean);
const at = (from: unknown, path: string[]): unknown => path.reduce<unknown>((node, key) => (node as Tree | null)?.[key] ?? null, from);
function put(from: Tree, [key, ...rest]: string[], value: unknown) {
  if (rest.length) put((from[key!] ??= {}) as Tree, rest, value);
  else if (value === null) delete from[key!];
  else from[key!] = structuredClone(value);
  const child = from[key!];
  if (child && typeof child === 'object' && !Object.keys(child).length) delete from[key!];
}

/** What is kept at a place, for tests to look at. */
export const stored = (path: string) => structuredClone(at(tree, parts(path)));
let onWrite: ((path: string) => void) | null = null;
/** Hears every place that is written to. Returns how to stop. */
export function watchWrites(call: (path: string) => void) { onWrite = call; return () => { onWrite = null; }; }
/** A write by hand, past the page's own code, as a dishonest player could make. */
export const hostWrites = (uid: string, path: string, value: unknown) =>
  update({ db: { auth: { currentUser: { uid }, authStateReady: async () => {} } }, path: [] }, { [path]: value });

/* ---------- the rules ---------- */

const node = (from: Tree, path: string[]): any => ({
  val: () => { const v = at(from, path); return v !== null && typeof v === 'object' ? {} : v; },
  exists: () => at(from, path) !== null,
  child: (sub: string) => node(from, [...path, ...parts(sub)]),
  parent: () => node(from, path.slice(0, -1)),
  hasChildren: (keys?: string[]) => {
    const v = at(from, path);
    return v !== null && typeof v === 'object' && (keys ?? []).every((key) => at(from, [...path, key]) !== null);
  },
  isString: () => typeof at(from, path) === 'string',
  isNumber: () => typeof at(from, path) === 'number',
  isBoolean: () => typeof at(from, path) === 'boolean',
});
function holds(rule: unknown, uid: string | undefined, now: Tree, next: Tree, path: string[], names: Record<string, string>): boolean {
  if (rule === undefined) return false;
  const code = String(rule).replace(/\.matches\(/g, '.match(');
  const run = new Function('auth', 'data', 'newData', 'root', 'now', ...Object.keys(names), `return ${code};`);
  try { return Boolean(run(uid ? { uid } : null, node(now, path), node(next, path), node(now, []), Date.now(), ...Object.values(names))); } catch { return false; }
}
/** The rules at every step of the way down to a path. */
function* steps(path: string[]) {
  let rule: Tree | undefined = rules;
  const names: Record<string, string> = {};
  for (let i = 0; rule; i++) {
    yield { rule, here: path.slice(0, i), names: { ...names } };
    if (i === path.length) return;
    const wild: string | undefined = path[i]! in rule ? undefined : Object.keys(rule).find((key) => key.startsWith('$'));
    if (wild) names[wild] = path[i]!;
    rule = rule[wild ?? path[i]!] as Tree | undefined;
  }
}
const allowed = (kind: '.read' | '.write', uid: string | undefined, next: Tree, path: string[]) =>
  [...steps(path)].some(({ rule, here, names }) => holds(rule[kind], uid, tree, next, here, names));
function valid(uid: string | undefined, next: Tree, path: string[]): boolean {
  const value = at(next, path);
  if (value === null) return true;
  const way = [...steps(path)];
  return way.every(({ rule, here, names }) => !('.validate' in rule) || holds(rule['.validate'], uid, tree, next, here, names))
    && (typeof value !== 'object' || Object.keys(value as Tree).every((key) => valid(uid, next, [...path, key])));
}

/* ---------- firebase/app and firebase/auth ---------- */

export const initializeApp = (): Db => ({ auth: { currentUser: null, authStateReady: async () => {} } });
export const getAuth = (app: Db) => app.auth;
export const signInAnonymously = async (auth: Auth) => ({ user: (auth.currentUser = { uid: people.next }) });
export const setPersistence = async () => {};
export const browserSessionPersistence = {};
export const connectAuthEmulator = () => {};

/* ---------- firebase/database ---------- */

export const connectDatabaseEmulator = () => {};
export const getDatabase = (app: Db) => app;
export const ref = (db: Db, path = ''): Ref => ({ db, path: parts(path) });
export const serverTimestamp = () => Date.now();
/** A person's tab closes: it hears nothing any more. */
export function closeTab(uid: string) { listeners = listeners.filter((l) => l.ref.db.auth.currentUser?.uid !== uid); }
const denied = () => new Error('PERMISSION_DENIED: Permission denied');
const snapshot = (value: unknown, key: string | null = null, from?: Ref): any => ({
  key,
  ref: from,
  val: () => structuredClone(value),
  exists: () => value !== null,
  forEach: (each: (child: unknown) => void) => { for (const [k, v] of Object.entries((value ?? {}) as Tree)) each(snapshot(v, k, from && { db: from.db, path: [...from.path, k] })); },
});

function tell() {
  for (const listener of [...listeners]) {
    const value = at(tree, listener.ref.path);
    const seen = JSON.stringify(value);
    if (!listeners.includes(listener) || seen === listener.seen) continue;
    listener.seen = seen;
    listener.call(value);
  }
}
export async function update(to: Ref, changes: Tree) {
  const uid = to.db.auth.currentUser?.uid;
  const next = structuredClone(tree);
  const paths = Object.entries(changes).map(([path, value]) => ({ path: [...to.path, ...parts(path)], value }));
  for (const { path, value } of paths) put(next, path, value);
  for (const { path } of paths) {
    if (allowed('.write', uid, next, path) && valid(uid, next, path) && !older.refuse?.test(path.join('/'))) continue;
    refused.push(`${uid}: ${path.join('/')}`);
    throw denied();
  }
  tree = next;
  for (const { path } of paths) onWrite?.(path.join('/'));
  tell();
}
export const set = (to: Ref, value: unknown) => update({ db: to.db, path: to.path.slice(0, -1) }, { [to.path.at(-1)!]: value });
export const remove = (to: Ref) => set(to, null);
export async function get(from: Ref) {
  if (!allowed('.read', from.db.auth.currentUser?.uid, tree, from.path)) throw denied();
  return snapshot(at(tree, from.path));
}
export function onValue(from: Ref, call: (s: unknown) => void) {
  if (!allowed('.read', from.db.auth.currentUser?.uid, tree, from.path)) return () => {};
  const listener: Listener = { ref: from, seen: '', call: (value) => call(snapshot(value, null, from)) };
  listeners.push(listener);
  // The first answer comes a moment later, as it does over the network.
  setTimeout(tell);
  return () => { listeners = listeners.filter((l) => l !== listener); };
}
export function onChildAdded(from: Ref, call: (s: unknown) => void) {
  let known: string[] = [];
  return onValue(from, (all: any) => {
    const added: any[] = [];
    const keys: string[] = [];
    all.forEach((child: any) => { keys.push(child.key); if (!known.includes(child.key)) added.push(child); });
    known = keys; // one that was removed counts as new when it comes back
    added.forEach((child) => call(child));
  });
}
