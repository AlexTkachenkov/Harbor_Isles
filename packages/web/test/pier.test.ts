import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clearance, pierShapes, piers } from '../src/render/pier.ts';

type Flat = [number, number];
/** The six coasts of a lone tile, with the boat where the renderer puts it. */
const HARBORS = [0, 1, 2, 3, 4, 5].map((i) => {
  const corner = (k: number): Flat => [Math.cos(Math.PI / 6 + (k * Math.PI) / 3), Math.sin(Math.PI / 6 + (k * Math.PI) / 3)];
  const a = corner(i), b = corner(i + 1);
  return { a, b, spot: [((a[0] + b[0]) / 2) * 1.85, ((a[1] + b[1]) / 2) * 1.85] as Flat };
});

test('on every side of the land, both piers reach the boat without running into it', () => {
  for (const { a, b, spot } of HARBORS) for (const { from, to } of piers(a, b, spot)) {
    const gap = clearance(to);
    assert.ok(gap > 0 && gap < 0.09, `ends ${gap} from the hull`);
    assert.ok(Math.hypot(to[0] - from[0], to[1] - from[1]) > 0.2, 'has some length');
  }
});

test('each pier starts near its own corner, and the two never meet', () => {
  for (const { a, b, spot } of HARBORS) {
    const [p, q] = piers(a, b, spot);
    for (const [pier, corner] of [[p, a], [q, b]] as const) {
      assert.ok(Math.hypot(pier.from[0] + spot[0] - corner[0], pier.from[1] + spot[1] - corner[1]) < 0.1);
    }
    assert.ok(Math.hypot(p.to[0] - q.to[0], p.to[1] - q.to[1]) > 0.15);
  }
});

test('a pier is painted after its shadow, never goes under the water, and shows the sides that face the camera', () => {
  const { a, b, spot } = HARBORS[1]!;
  const shapes = pierShapes(a, b, spot, [0, 9, 14]);
  const first = shapes.findIndex((s) => s.stroke);
  assert.ok(first > 0 && shapes.slice(first).every((s) => s.stroke));
  for (const { points } of shapes) for (const [x, y, up] of points) assert.ok(Number.isFinite(x + y) && up >= 0);
  assert.notDeepEqual(shapes, pierShapes(a, b, spot, [9, 0, 14]));
});
