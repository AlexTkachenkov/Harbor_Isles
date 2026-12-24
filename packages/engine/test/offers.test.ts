import { test } from 'node:test';
import assert from 'node:assert/strict';
import { legalActions, MAX_OFFERS, openOffers, type GameState } from '../src/index.ts';
import { blank, fails, run, setHand } from './helpers.ts';

function twoOffers(): GameState {
  let s = blank(3);
  setHand(s, 0, { timber: 2, wool: 1 });
  setHand(s, 1, { ore: 1 });
  setHand(s, 2, { grain: 1 });
  s = run(s, { type: 'offerTrade', player: 0, give: { timber: 1 }, want: { ore: 1 } });
  return run(s, { type: 'offerTrade', player: 0, give: { wool: 1 }, want: { grain: 1 } });
}
const ids = (s: GameState) => openOffers(s).map((o) => o.id);

test('R7.6: several offers are open together, and each is answered and completed on its own', () => {
  let s = twoOffers();
  const [ore, grain] = ids(s) as [number, number];
  s = run(s, { type: 'respondTrade', player: 1, offer: ore, response: 'accept' });
  s = run(s, { type: 'respondTrade', player: 2, offer: grain, response: 'accept' });
  fails(s, { type: 'respondTrade', player: 1, offer: grain, response: 'accept' }, 'notEnoughResources');
  fails(s, { type: 'confirmTrade', player: 0, offer: ore, partner: 2 }, 'noTradeOpen');
  s = run(s, { type: 'confirmTrade', player: 0, offer: ore, partner: 1 });
  assert.deepEqual(ids(s), [grain]);
  s = run(s, { type: 'confirmTrade', player: 0, offer: grain, partner: 2 });
  assert.deepEqual(ids(s), []);
  assert.deepEqual(s.players[0]!.resources, { timber: 1, clay: 0, wool: 0, grain: 1, ore: 1 });
});

test('R7.6: one offer can be withdrawn, its number is not used again, and there is a limit', () => {
  let s = twoOffers();
  const [first, second] = ids(s) as [number, number];
  fails(s, { type: 'cancelTrade', player: 0 }, 'noTradeOpen'); // which one?
  s = run(s, { type: 'cancelTrade', player: 0, offer: second });
  assert.deepEqual(ids(s), [first]);
  while (ids(s).length < MAX_OFFERS) s = run(s, { type: 'offerTrade', player: 0, give: { wool: 1 }, want: { clay: 1 } });
  assert.ok(!ids(s).includes(second));
  fails(s, { type: 'respondTrade', player: 1, offer: second, response: 'decline' }, 'noTradeOpen');
  fails(s, { type: 'offerTrade', player: 0, give: { wool: 1 }, want: { ore: 1 } }, 'tooManyOffers');
  assert.deepEqual(ids(run(s, { type: 'endTurn', player: 0 })), []);
});

test('R7.6: a trade closes offers that can no longer be paid and takes back such answers', () => {
  let s = blank(2);
  setHand(s, 0, { timber: 1, wool: 1 });
  setHand(s, 1, { ore: 1 });
  s = run(s, { type: 'offerTrade', player: 0, give: { timber: 1 }, want: { ore: 1 } });
  s = run(s, { type: 'offerTrade', player: 0, give: { timber: 1 }, want: { clay: 1 } });
  s = run(s, { type: 'offerTrade', player: 0, give: { wool: 1 }, want: { ore: 1 } });
  const [a, , c] = ids(s) as [number, number, number];
  for (const offer of [a, c]) s = run(s, { type: 'respondTrade', player: 1, offer, response: 'accept' });
  s = run(s, { type: 'confirmTrade', player: 0, offer: a, partner: 1 });
  assert.deepEqual(openOffers(s), [{ id: c, give: { wool: 1 }, want: { ore: 1 }, responses: {} }]);
});

test('a game saved with one open offer goes on', () => {
  let s = blank(2);
  setHand(s, 0, { timber: 1 });
  setHand(s, 1, { ore: 1 });
  const old = s as unknown as Record<string, unknown>;
  delete old.trades;
  delete old.nextOffer;
  assert.deepEqual(ids(s), []); // saved without an offer
  old.trade = { give: { timber: 1 }, want: { ore: 1 }, responses: {} };
  const accept = legalActions(s, 1).find((a) => a.type === 'respondTrade' && a.response === 'accept')!;
  s = run(run(s, accept), { type: 'confirmTrade', player: 0, partner: 1 });
  assert.equal(s.players[0]!.resources.ore, 1);
  s = run(s, { type: 'offerTrade', player: 0, give: { ore: 1 }, want: { timber: 1 } });
  assert.deepEqual(ids(s), [1]);
});
