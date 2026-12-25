import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eventsFor, type GameEvent } from '../../engine/src/index.ts';
import { News } from '../src/news.ts';

const rolled: GameEvent = { type: 'produced', gains: [
  { player: 0, hex: 1, resource: 'wool', amount: 1 }, { player: 0, hex: 2, resource: 'wool', amount: 2 }, { player: 1, hex: 1, resource: 'ore', amount: 1 },
] };
const turn = (player: number): GameEvent => ({ type: 'turnStarted', player });

test('rolls add up, and the newest thing comes first', () => {
  const news = new News(1);
  news.add([rolled, { type: 'bankTraded', player: 0, give: 'wool', ratio: 3, receive: 'clay' }, rolled]);
  assert.deepEqual(news.of(0), [
    { cause: 'roll', other: null, got: { wool: 6 }, lost: {} },
    { cause: 'bank', other: null, got: { clay: 1 }, lost: { wool: 3 } },
  ]);
  assert.deepEqual(news.of(2), []);
});

test('news lasts through the others\u2019 turns and your own, and goes when yours ends', () => {
  const news = new News(0);
  news.add([rolled, turn(1)]);
  assert.deepEqual(news.of(0), []);
  news.add([rolled, turn(2), rolled, turn(0)]);
  assert.deepEqual(news.of(0)[0]!.got, { wool: 6 });
  assert.deepEqual(news.of(1)[0]!.got, { ore: 1 }, 'the roll after their turn');
  news.add([turn(1)]);
  assert.deepEqual(news.of(0), []);
});

test('a robbery names the resource only to the two players in it', () => {
  const stole: GameEvent[] = [{ type: 'stole', player: 0, victim: 1, resource: 'ore' }];
  for (const [viewer, what] of [[0, 'ore'], [1, 'ore'], [2, 'unknown'], [null, 'unknown']] as const) {
    const news = new News();
    news.add(eventsFor(stole, viewer));
    assert.deepEqual(news.of(0), [{ cause: 'raider', other: 1, got: { [what]: 1 }, lost: {} }]);
    assert.deepEqual(news.of(1), [{ cause: 'raider', other: 0, got: {}, lost: { [what]: 1 } }]);
  }
});

test('a trade shows each side its own part', () => {
  const news = new News();
  news.add([{ type: 'tradeCompleted', player: 0, partner: 2, give: { grain: 2 }, want: { ore: 1 } }]);
  assert.deepEqual(news.of(0), [{ cause: 'trade', other: 2, got: { ore: 1 }, lost: { grain: 2 } }]);
  assert.deepEqual(news.of(2), [{ cause: 'trade', other: 0, got: { grain: 2 }, lost: { ore: 1 } }]);
});

test('only your own discard says which cards', () => {
  const news = new News();
  news.willDiscard(0, { clay: 3, ore: 1 });
  news.add([{ type: 'discarded', player: 1, count: 5 }]);
  news.add([{ type: 'discarded', player: 0, count: 4 }]);
  assert.deepEqual(news.of(0)[0]!.lost, { clay: 3, ore: 1 });
  assert.deepEqual(news.of(1)[0]!.lost, { unknown: 5 });
});

test('a cornered market is one line for the taker and one for each who lost', () => {
  const news = new News();
  news.add([{ type: 'cornerTaken', player: 0, resource: 'grain', taken: [{ from: 1, amount: 2 }, { from: 2, amount: 1 }] }]);
  assert.deepEqual(news.of(0), [{ cause: 'corner', other: null, got: { grain: 3 }, lost: {} }]);
  assert.deepEqual(news.of(2), [{ cause: 'corner', other: 0, got: {}, lost: { grain: 1 } }]);
});
