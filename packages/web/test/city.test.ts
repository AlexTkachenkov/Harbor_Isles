import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CITY_MODELS, cityShadow, cityShapes, underCity } from '../src/render/city.ts';
import { PARALLEL, settlementShapes, underSettlement } from '../src/render/settlement.ts';

const RED = '#d1495b';
const top = (shapes: { points: [number, number, number][] }[]) => Math.max(...shapes.flatMap((s) => s.points.map((p) => p[2])));

for (const model of CITY_MODELS) {
  test(`the city "${model}" stands on its corner, clear of the numbers, and towers over a settlement`, () => {
    const shapes = cityShapes(RED, PARALLEL, model);
    const points = shapes.flatMap((shape) => shape.points);
    // A number's coin starts 0.69 from the corner.
    assert.ok(points.every(([x, y, up]) => Math.hypot(x, y) < 0.5 && up >= 0 && up < 0.7));
    assert.ok(top(shapes) > 1.8 * top(settlementShapes(RED)));
    assert.equal(cityShadow(model).length, 1);
  });

  test(`the city "${model}" takes its player colour and faces its camera`, () => {
    assert.notDeepEqual(cityShapes(RED, PARALLEL, model), cityShapes('#2e78c2', PARALLEL, model));
    assert.equal(cityShapes(RED, PARALLEL, model), cityShapes(RED, PARALLEL, model));
    const from = (x: number) => cityShapes(RED, [x, 0.6, Math.sqrt(0.64 - x * x)], model);
    assert.notDeepEqual(from(0.4), from(-0.4));
  });

  test(`roads stop at the city "${model}"`, () => {
    for (let i = 0; i < 12; i++) {
      const [x, y] = [Math.cos(i * Math.PI / 6), Math.sin(i * Math.PI / 6)];
      assert.ok(underCity(x * 0.15, y * 0.15, model));
      assert.ok(!underCity(x * 0.45, y * 0.45, model));
    }
    assert.ok(underSettlement(0, 0));
  });
}
