import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ownTheft, Receipts, receipts, SHOWN_FOR } from '../src/receipts.ts';

test('every way to receive resources counts, for the player who gets them', () => {
  assert.deepEqual(receipts([
    { type: 'produced', gains: [{ player: 0, hex: 1, resource: 'ore', amount: 2 }, { player: 1, hex: 1, resource: 'ore', amount: 1 }] },
    { type: 'setupResources', player: 2, gains: [{ hex: 3, resource: 'wool' }] },
    { type: 'stole', player: 0, victim: 1, resource: 'clay' },
    { type: 'windfallTaken', player: 1, resources: ['grain'] },
    { type: 'cornerTaken', player: 0, resource: 'wool', taken: [{ from: 1, amount: 3 }] },
    { type: 'bankTraded', player: 0, give: 'ore', ratio: 4, receive: 'timber' },
  ]), [
    { player: 0, resource: 'ore', amount: 2 }, { player: 1, resource: 'ore', amount: 1 },
    { player: 2, resource: 'wool', amount: 1 },
    { player: 0, resource: 'clay', amount: 1 },
    { player: 1, resource: 'grain', amount: 1 },
    { player: 0, resource: 'wool', amount: 3 },
    { player: 0, resource: 'timber', amount: 1 },
  ]);
});

test('in a trade each side receives what the other gave', () => {
  assert.deepEqual(receipts([{ type: 'tradeCompleted', player: 0, partner: 2, give: { ore: 1 }, want: { wool: 2 } }]),
    [{ player: 2, resource: 'ore', amount: 1 }, { player: 0, resource: 'wool', amount: 2 }]);
});

test('a theft this screen may not know about is not shown', () => {
  assert.deepEqual(receipts([{ type: 'stole', player: 0, victim: 1, resource: null }]), []);
});

const roll = (amount: number) => [{ type: 'produced' as const, gains: [{ player: 1, hex: 0, resource: 'ore' as const, amount }, { player: 1, hex: 4, resource: 'ore' as const, amount: 1 }] }];

test('a receipt adds up, stays its time and then goes', () => {
  const kept = new Receipts();
  kept.note(roll(1), 0);
  assert.deepEqual(kept.show(1, 'ore', 100), { amount: 2, age: 0 });
  assert.equal(kept.show(0, 'ore', 100), null);
  assert.deepEqual(kept.show(1, 'ore', 1100), { amount: 2, age: 1000 });
  kept.note(roll(2), 1200);
  assert.deepEqual(kept.show(1, 'ore', 1200), { amount: 5, age: 0 });
  assert.equal(kept.show(1, 'ore', 1200 + SHOWN_FOR), null);
  kept.note(roll(1), 9000);
  assert.deepEqual(kept.show(1, 'ore', 9000), { amount: 2, age: 0 });
  kept.note(roll(1), 9000 + SHOWN_FOR);
  assert.deepEqual(kept.show(1, 'ore', 9000 + SHOWN_FOR), { amount: 2, age: 0 }, 'an old one that ran out is not added');
});

test('a receipt waits until its player sees their hand', () => {
  const kept = new Receipts();
  kept.note(roll(1), 0);
  assert.deepEqual(kept.show(1, 'ore', 60_000), { amount: 2, age: 0 });
});

test('on a shared screen the thief still sees what they stole, and nobody else does', () => {
  const before = { timber: 1, clay: 0, wool: 0, grain: 2, ore: 0 }, after = { ...before, grain: 3 };
  const theft = [{ type: 'stole' as const, player: 0, victim: 1, resource: null }];
  assert.deepEqual(receipts(ownTheft(theft, 0, before, after)), [{ player: 0, resource: 'grain', amount: 1 }]);
  assert.deepEqual(receipts(ownTheft(theft, 1, before, after)), []);
});
