import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGame } from '../../engine/src/index.ts';
import { junction, junctionShadow, meetings } from '../src/render/junction.ts';
import { KERB, OPEN, WIDE, causeway, roadShadow, tones, type End, type Spot } from '../src/render/paving.ts';

const RED = '#d1495b', BLUE = '#2e78c7';
/** The ends of the three edges at a corner of the map, a third of a turn apart. */
const ends = [-90, 30, 150].map((angle): End => ({ x: 2 + Math.cos((angle * Math.PI) / 180), y: 1 + Math.sin((angle * Math.PI) / 180) }));
const corner = { x: 2, y: 1 };
const arms = (...colours: string[]) => colours.map((colour, i) => ({ to: ends[i]!, colour }));
/** Twice the area an outline goes round; the sign says which way. */
const area = (points: Spot[]) => points.reduce((sum, [x, y], i) => { const [u, v] = points[(i + 1) % points.length]!; return sum + x * v - u * y; }, 0);
/** Whether two outlines without dents overlap: they don't when a side of one has all of the other behind it. */
const apart = (p: Spot[], q: Spot[]) => [[p, q], [q, p]].some(([a, b]) => a!.some(([x, y], i) => {
  const [u, v] = a![(i + 1) % a!.length]!, way = Math.sign(area(a!));
  return b!.every(([s, t]) => way * ((u - x) * (t - y) - (v - y) * (s - x)) < 0.0035 * Math.hypot(u - x, v - y));
}));

test('roads meet at the corners without a building that two or three of them share', () => {
  const { edges, vertices } = createGame({ players: 2, seed: 'corners' }).board;
  const middle = vertices.findIndex((_, v) => edges.filter(({ a, b }) => a === v || b === v).length === 3);
  const at = edges.flatMap(({ a, b }, id) => (a === middle || b === middle ? [{ id }] : []));
  assert.deepEqual(meetings(edges, at.slice(0, 1), () => false), []);
  assert.deepEqual(meetings(edges, at.slice(0, 2), () => false), [{ vertex: middle, roads: at.slice(0, 2) }]);
  assert.deepEqual(meetings(edges, at, () => false), [{ vertex: middle, roads: at }]);
  assert.deepEqual(meetings(edges, at, (vertex) => vertex === middle), []);
});

test('a junction fills the gap at its corner and stays within the width of the roads', () => {
  for (const colours of [[RED, RED], [RED, RED, RED], [RED, BLUE]]) {
    const joints = junction(corner, arms(...colours));
    for (const { piece } of joints) {
      for (const [x, y] of piece.low) assert.ok(Math.hypot(x - corner.x, y - corner.y) < WIDE * 0.65);
      assert.ok(piece.sides.length >= 1);
      assert.ok(piece.high[0]![2] > 0 && piece.high[0]![2] <= KERB.tall * 1.25);
    }
    assert.deepEqual(junction(corner, arms(...colours)), joints);
  }
});

test('the stones of a junction do not run into those of its roads', () => {
  const foot = (points: [number, number, number][]) => points.map(([x, y]): Spot => [x, y]);
  const roads = ends.flatMap((to) => causeway(corner, to, RED)).filter(({ centre: [x, y] }) => Math.hypot(x - 2, y - 1) < 0.15);
  assert.ok(roads.length > 10);
  for (const { piece } of junction(corner, arms(RED, RED, RED))) {
    for (const road of roads) assert.ok(apart(foot(piece.low), foot(road.low)));
  }
});

test('each half of a junction has the colour of its road, and only different players share a pale middle stone', () => {
  const of = (colour: string) => { const { stones, kerbs } = tones(colour); return [...stones, ...kerbs]; };
  const joints = junction(corner, arms(RED, BLUE));
  for (const { piece, arm } of joints) if (arm !== null) assert.ok(of([RED, BLUE][arm]!).includes(piece.colour));
  for (const arm of [0, 1]) assert.ok(joints.filter((joint) => joint.arm === arm).length >= 4);
  const middle = (colours: string[]) => junction(corner, arms(...colours)).filter(({ arm }) => arm === null).map(({ piece }) => piece.colour);
  assert.equal(middle([RED, BLUE]).length, 1);
  assert.ok(!of(RED).includes(middle([RED, BLUE])[0]!) && !of(BLUE).includes(middle([RED, BLUE])[0]!));
  assert.ok(of(RED).includes(middle([RED, RED, RED])[0]!));
});

test('the shadow of a junction starts where those of its roads end and goes round the same way', () => {
  for (const count of [2, 3]) {
    const shadow = junctionShadow(corner, ends.slice(0, count));
    for (const to of ends.slice(0, count)) {
      const road = roadShadow(corner, to), back = roadShadow(to, corner);
      assert.ok(area(road) * area(shadow) > 0 && area(back) * area(shadow) > 0);
      const near = road.filter(([x, y]) => Math.hypot(x - 2, y - 1) < OPEN * 2);
      assert.equal(near.length, 2);
      for (const [x, y] of near) assert.ok(shadow.some(([u, v]) => Math.hypot(u - x, v - y) < 1e-9));
    }
  }
});
