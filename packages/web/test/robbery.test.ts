/** Who is told what the raider took. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { eventsFor, type GameEvent } from '../../engine/src/index.ts';
import type { Stage } from '../src/effects.ts';

registerHooks({
  load: (url, context, next) => url.endsWith('.svg')
    ? { format: 'module', shortCircuit: true, source: 'export default "<svg></svg>"' }
    : next(url, context),
});
const { runEffects } = await import('../src/effects.ts');

const robbery: GameEvent[] = [{ type: 'stole', player: 0, victim: 1, resource: 'ore' }];

/** What the screen of this seat shows. viewer null = one device shared by everybody. */
function screen(seat: number, viewer: number | null = seat) {
  const losses: string[][] = [], log: string[] = [];
  const stage = {
    name: (p: number) => ['Ann', 'Ben', 'Cal'][p]!,
    color: (p: number) => `color${p}`,
    shake() {}, fly() {},
    loss: (title: string, _icon: string, text: string, color: string) => losses.push([title, text, color]),
  } as unknown as Stage;
  runEffects(eventsFor(robbery, viewer), stage, log, seat);
  return { losses, log: log.join() };
}

test('R10.2 the victim is shown who robbed them and what went', () => {
  assert.deepEqual(screen(1).losses, [['Ann robbed you', 'You lost 1 Ore', 'color0']]);
});

test('R10.2 nobody else gets that message, and bystanders never learn the resource', () => {
  assert.deepEqual(screen(0).losses, []);
  for (const other of [screen(2), screen(1, null)]) {
    assert.deepEqual(other.losses, []);
    assert.doesNotMatch(other.log, /ore/i);
  }
});
