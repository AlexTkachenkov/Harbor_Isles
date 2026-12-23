import assert from 'node:assert/strict';
import { test } from 'node:test';
import { settlementShadow, settlementShapes } from '../src/render/settlement.ts';

test('a settlement is a house with a wing, standing on the ground', () => {
  assert.equal(settlementShadow().length, 2);
  const points = settlementShapes('#d1495b').flatMap((shape) => shape.points);
  assert.ok(points.every((p) => p.every(Number.isFinite)));
  // It stays near its corner, and nothing is under the ground.
  assert.ok(points.every(([x, y, up]) => Math.abs(x) < 0.6 && Math.abs(y) < 0.6 && up >= 0 && up < 0.5));
});

test('a settlement takes its player colour', () => {
  const fills = (colour: string) => settlementShapes(colour).map((shape) => shape.fill).join();
  assert.notEqual(fills('#d1495b'), fills('#2e78c2'));
  assert.equal(settlementShapes('#2e78c2'), settlementShapes('#2e78c2'));
});

test('a settlement shows the sides that face its camera', () => {
  const faces = (x: number) => JSON.stringify(settlementShapes('#d1495b', [x, 0.6, Math.sqrt(0.64 - x * x)]));
  assert.notEqual(faces(0.4), faces(-0.4));
});
