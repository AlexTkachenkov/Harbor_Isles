import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { createDock, type Dock } from '../src/stereo/dock.ts';

/* Just enough of a page for dock.ts: the bar, the burger, the cover behind the open bar, and the buttons' place. */
const part = () => {
  const classes = new Set<string>(), attributes: Record<string, string> = {}, heard: ((e: unknown) => void)[] = [];
  return {
    id: '', innerHTML: '', hidden: true, inert: false, offsetWidth: 0, attributes, heard, onclick: () => {},
    classList: { toggle: (c: string, on: boolean) => { if (on) classes.add(c); else classes.delete(c); }, contains: (c: string) => classes.has(c) },
    setAttribute: (k: string, v: string) => { attributes[k] = v; },
    addEventListener: (_: string, f: (e: unknown) => void) => heard.push(f),
  };
};
const page = new EventTarget();
Object.assign(globalThis, { document: page });
let bar: ReturnType<typeof part>, burger: typeof bar, grid: typeof bar, away: typeof bar, dock: Dock;
const isOpen = () => {
  const open = bar.classList.contains('open');
  assert.equal(burger.attributes['aria-expanded'] ?? 'false', String(open));
  assert.equal(away.hidden, !open, 'the cover is there exactly while the bar is open');
  return open;
};
/** Press a button of the bar that answers to `kind`. */
const press = (kind: string) => bar.heard.forEach((f) => f({ target: { closest: () => ({ matches: (s: string) => s.includes(kind) }) } }));

beforeEach(() => {
  [bar, burger, grid, away] = [part(), part(), part(), part()];
  const parts: Record<string, unknown> = { '.stereo-bar': bar, '.burger': burger, '.dock-buttons': grid, '.dock-away': away };
  dock = createDock({ insertAdjacentHTML() {}, querySelector: (s: string) => parts[s] } as unknown as HTMLElement);
});

test('the burger opens the bar and closes it again, and so does a tap outside', () => {
  assert.equal(isOpen(), false);
  burger.onclick();
  assert.equal(isOpen(), true);
  burger.onclick();
  assert.equal(isOpen(), false);
  burger.onclick();
  away.onclick();
  assert.equal(isOpen(), false);
});

test('the bar stays for the size and the way of looking, and closes after its other buttons', () => {
  burger.onclick();
  press('[data-size]');
  press('[data-cross]');
  assert.equal(isOpen(), true);
  press('[data-full]');
  assert.equal(isOpen(), false);
});

test('Escape closes the bar', () => {
  burger.onclick();
  page.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Escape' }));
  assert.equal(isOpen(), false);
});

test('the buttons are repeated as written, and cannot be pressed under a dialog', () => {
  const actions = { innerHTML: '<button data-act="end">End turn</button>' } as HTMLElement;
  dock.update(actions, true);
  assert.equal(grid.innerHTML, actions.innerHTML);
  assert.equal(grid.inert, true);
  dock.update(actions, false);
  assert.equal(grid.inert, false);
});

test('it counts as shown only where the style sheet gives it room', () => {
  assert.equal(dock.shown(), false);
  grid.offsetWidth = 152;
  assert.equal(dock.shown(), true);
});
