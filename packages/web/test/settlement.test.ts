import assert from 'node:assert/strict';
import { test } from 'node:test';
import { settlementShadow, settlementShapes } from '../src/render/settlement.ts';

test('a settlement is three small buildings standing on the ground', () => {
  assert.equal(settlementShadow().length, 3);
  const points = settlementShapes('#d1495b').flatMap((shape) => shape.points);
  assert.ok(points.every((p) => p.every(Number.isFinite)));
  // It stays near its corner, and nothing stands out less than the ground it is on.
  assert.ok(points.every(([x, y, z]) => Math.abs(x) < 0.6 && Math.abs(y) < 0.6 && z >= 0 && z < 0.1));
});

test('a settlement takes its player colour', () => {
  const fills = (colour: string) => settlementShapes(colour).map((shape) => shape.fill).join();
  assert.notEqual(fills('#d1495b'), fills('#2e78c2'));
  assert.equal(settlementShapes('#2e78c2'), settlementShapes('#2e78c2'));
});
