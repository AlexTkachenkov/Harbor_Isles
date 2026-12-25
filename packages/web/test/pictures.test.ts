import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { Camera } from '../src/render/camera.ts';
import { Pictures, outside, steps, type Part } from '../src/render/pictures.ts';

test('a move is split into whole pixels and a part, both ways, and is never off by more than half a part', () => {
  assert.deepEqual(steps(1.5, 4), { whole: 1, part: 2 });
  assert.deepEqual(steps(-0.25, 4), { whole: -1, part: 3 });
  assert.deepEqual(steps(0.9, 4), { whole: 1, part: 0 });
  for (const parts of [1, 4]) for (let down = -3; down < 3; down += 0.07) {
    const { whole, part } = steps(down, parts);
    assert.ok(Number.isInteger(whole) && Number.isInteger(part) && part >= 0 && part < parts);
    assert.ok(Math.abs(whole + part / parts - down) <= 0.5 / parts + 1e-9);
  }
});

test('how far something is outside the window', () => {
  assert.equal(outside({ left: -10, top: 0, right: 5, bottom: 10 }, 100, 50), 0);
  assert.equal(outside({ left: 150, top: 0, right: 160, bottom: 10 }, 100, 50), 0.5);
  assert.equal(outside({ left: 0, top: -60, right: 10, bottom: -50 }, 100, 50), 1);
});

test('a board in a window with pixels is dragged by whole ones', () => {
  const camera = new Camera();
  camera.fit(400, 300, [[-5, -5], [5, 5]]);
  camera.grid = 2.625;
  const { x, y } = camera.look(3, 10.3, -7.9);
  for (const pan of [x, y]) assert.ok(Math.abs(pan * 2.625 - Math.round(pan * 2.625)) < 1e-9);
  assert.ok(Math.abs(x - 10.3) < 0.5 && Math.abs(y + 7.9) < 0.5);
});

/* A canvas that only counts, and a clock that is turned by hand. */
const real = { document: globalThis.document, window: globalThis.window, clearTimeout: globalThis.clearTimeout };
afterEach(() => { Object.assign(globalThis, real); });
function setting(slow = false) {
  let due: (() => void) | null = null, redraws = 0;
  const context = (canvas: object) => ({ canvas, puts: [] as number[][], getTransform: () => ({ a: 2 }), setTransform() {}, save() {}, restore() {}, drawImage(_: unknown, ...at: number[]) { this.puts.push(at); } });
  Object.assign(globalThis, {
    document: { createElement: () => { const canvas = { width: 0, height: 0, getContext: () => context(canvas) }; return canvas; } },
    window: { setTimeout: (f: () => void) => { due = f; return 1; } }, clearTimeout: () => { due = null; },
  });
  const pictures = new Pictures(() => { redraws++; }), c = context({ width: 200, height: 200 });
  let painted = 0;
  const part = (x: number, scale = 10): Part => ({ key: 'house', at: { x, y: 50, scale }, box: () => ({ left: x - scale, right: x + scale, top: 50 - scale, bottom: 50 + scale }), paint: () => { painted++; }, slow });
  const draw = (x: number, scale = 10) => { pictures.begin(`${x} ${scale}`, 100, 100); pictures.put(c as unknown as CanvasRenderingContext2D, part(x, scale)); pictures.end(); return c.puts.at(-1)!; };
  return { draw, painted: () => painted, redraws: () => redraws, wait: () => { const f = due; due = null; f?.(); } };
}

test('dragging moves a picture without painting it again, zooming stretches it until the board rests', () => {
  const { draw, painted, redraws, wait } = setting();
  assert.deepEqual(draw(50), [80, 80]);
  assert.deepEqual(draw(57.5), [95, 80]);
  assert.equal(painted(), 1);
  assert.deepEqual(draw(50, 20), [30, 30, 40, 40], 'twice the size, about its own spot');
  assert.equal(painted(), 1);
  wait();
  assert.equal(redraws(), 1);
  assert.deepEqual(draw(50, 20), [60, 60]);
  assert.equal(painted(), 2);
});

test('what lies just outside the window is painted while the board rests, and what is far away is not', () => {
  const { draw, painted, wait } = setting();
  draw(130);
  assert.equal(painted(), 0);
  wait();
  assert.equal(painted(), 1);
  // A slow one that is far away gets a small picture, so that there is something to show when it comes near.
  const slow = setting(true);
  slow.draw(300);
  slow.wait();
  assert.equal(slow.painted(), 1);
  const far = setting();
  far.draw(300);
  far.wait();
  assert.equal(far.painted(), 0);
});
