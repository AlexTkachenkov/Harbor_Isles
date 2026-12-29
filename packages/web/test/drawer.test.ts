import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { createBurger, createDrawer, type Burger } from '../src/stereo/drawer.ts';

/* Just enough of a page for drawer.ts: the game, the bar, the burger, the cover behind the open bar, and a drawer button per copy. */
const part = () => {
  const classes = new Set<string>(), attributes: Record<string, string> = {}, heard: ((e: unknown) => void)[] = [];
  return {
    id: '', textContent: '', hidden: true, offsetWidth: 0, attributes, heard, onclick: () => {},
    classList: { toggle: (c: string, on: boolean) => { if (on) classes.add(c); else classes.delete(c); }, contains: (c: string) => classes.has(c) },
    setAttribute: (k: string, v: string) => { attributes[k] = v; },
    addEventListener: (_: string, f: (e: unknown) => void) => heard.push(f),
  };
};
const page = new EventTarget(), kept = new Map<string, string>();
Object.assign(globalThis, { document: page });
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v) } });
type Part = ReturnType<typeof part>;
let bar: Part, corner: Part, away: Part, left: Part, right: Part, game: Part, element: HTMLElement, burger: Burger;
const isOpen = () => {
  const open = game.classList.contains('bar-open');
  assert.equal(corner.attributes['aria-expanded'] ?? 'false', String(open));
  assert.equal(away.hidden, !open, 'the cover is there exactly while the bar is open');
  return open;
};
/** Press a button of the bar that answers to `kind`. */
const press = (kind: string) => bar.heard.forEach((f) => f({ target: { closest: () => ({ matches: (s: string) => s.includes(kind) }) } }));

beforeEach(() => {
  kept.clear();
  [bar, corner, away, left, right, game] = [part(), part(), part(), part(), part(), part()];
  const parts: Record<string, unknown> = { '.stereo-bar': bar, '.burger': corner, '.bar-away': away };
  element = Object.assign(game, { insertAdjacentHTML() {}, querySelector: (s: string) => parts[s], querySelectorAll: () => [left, right] }) as unknown as HTMLElement;
  burger = createBurger(element);
});

test('the burger opens the bar and closes it again, and so does a tap outside', () => {
  assert.equal(isOpen(), false);
  corner.onclick();
  assert.equal(isOpen(), true);
  corner.onclick();
  assert.equal(isOpen(), false);
  corner.onclick();
  away.onclick();
  assert.equal(isOpen(), false);
});

test('the bar stays for the size and the way of looking, and closes after its other buttons', () => {
  corner.onclick();
  press('[data-size]');
  press('[data-cross]');
  assert.equal(isOpen(), true);
  press('[data-full]');
  assert.equal(isOpen(), false);
});

test('Escape closes the bar', () => {
  corner.onclick();
  page.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Escape' }));
  assert.equal(isOpen(), false);
});

test('the phone counts as held sideways only where the style sheet shows the burger', () => {
  assert.equal(burger.shown(), false);
  corner.offsetWidth = 40;
  assert.equal(burger.shown(), true);
});

test('the drawer starts closed, opens from either copy in both, and is left as it was', () => {
  let changes = 0;
  const open = () => {
    const now = game.classList.contains('drawer-open');
    for (const button of [left, right]) {
      assert.equal(button.attributes['aria-expanded'], String(now));
      assert.equal(button.textContent, now ? '▼' : '▲');
    }
    return now;
  };
  createDrawer(element, () => { changes++; });
  assert.equal(open(), false);
  right.onclick();
  assert.equal(open(), true);
  assert.equal(changes, 1);
  createDrawer(element, () => {});
  assert.equal(open(), true);
  left.onclick();
  assert.equal(open(), false);
});
