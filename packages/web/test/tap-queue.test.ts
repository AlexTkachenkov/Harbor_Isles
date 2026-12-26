import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTapQueue } from '../src/stereo/tap-queue.ts';

const later = (ms = 30) => new Promise((done) => setTimeout(done, ms));
const press = (arg: string) => JSON.stringify({ do: 'press', act: 'a', arg, on: '' });
const finger = (x: number | null) => JSON.stringify({ do: 'finger', at: x === null ? null : { x, y: 0, inner: 0, down: 0 }, pinch: 0 });
const look = (x: number) => JSON.stringify({ do: 'look', look: { zoom: 1, x, y: 0 }, pinch: 0 });

test('only the latest of a stream of moves waits, and presses and lifted fingers all arrive in order', async () => {
  let open = false;
  const got: string[] = [];
  const queue = createTapQueue(async (text) => { if (open) got.push(text); return open; }, { first: 2, most: 4 });
  for (const tap of [press('1'), finger(1), look(1), finger(2), look(2), finger(null), finger(3), finger(4), press('2'), look(3)]) queue.add(tap);
  await later();
  assert.deepEqual(got, []);
  open = true;
  await later();
  assert.deepEqual(got, [press('1'), finger(2), look(2), finger(null), finger(4), press('2'), look(3)]);
});

test('a refused move is not tried again once a newer one waits, and a stopped queue stays quiet', async () => {
  let tries = 0;
  let open = false;
  const got: string[] = [];
  const queue = createTapQueue(async (text) => { tries++; if (open) got.push(text); return open; }, { first: 5, most: 5 });
  queue.add(finger(1));
  queue.add(finger(2));
  await later();
  open = true;
  await later();
  assert.deepEqual(got, [finger(2)]);
  open = false;
  queue.add(press('1'));
  await later();
  queue.stop();
  await later();
  const before = tries;
  await later();
  assert.equal(tries, before);
});
