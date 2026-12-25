import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGame, viewFor } from '../../engine/src/index.ts';
import {
  fingerOf, moment, readFrame, readSettings, readTap, SEAM, touchOf, unplayed, type Screen,
} from '../src/stereo/duo-protocol.ts';

const screen = (): Screen => ({
  game: 1, names: ['A <b>', 'AI 1'], seat: 0, solo: true, hide: false, color: 0,
  view: viewFor(createGame({ players: 2, seed: 'duo' }), 0),
  ui: { visuals: 'illustrated', mode: null, dialog: null, ghost: null, tab: 'bank', give: { timber: 0, clay: 0, wool: 0, grain: 0, ore: 0 },
    want: { timber: 0, clay: 0, wool: 0, grain: 0, ore: 0 }, bankGive: null, counterFor: null, seenSeat: null, log: ["A's turn <i>"] },
  effects: [{ n: 4, events: [{ type: 'turnStarted', player: 0 }] }, { n: 7, events: [] }],
});

test('a real screen gets through, names and log lines included', () => {
  const sent = screen();
  const got = readFrame(JSON.stringify({ got: 2, screen: sent }));
  assert.deepEqual(got, { got: 2, screen: sent });
  assert.deepEqual(readFrame('{"got":0,"screen":null}'), { got: 0, screen: null });
});

test('markup is refused anywhere the screen would not escape it', () => {
  const bad = '<img src=x onerror=alert(1)>';
  const frames: ((s: any) => void)[] = [
    (s) => (s.view.turn.phase = bad),
    (s) => (s.view.players[0].cards = [bad]),
    (s) => (s.ui.dialog = bad),
    (s) => (s.ui.give.timber = bad),
    (s) => (s.effects[0].events = [{ type: bad }]),
    (s) => (s.seat = 9),
  ];
  for (const spoil of frames) {
    const s = screen();
    spoil(s);
    assert.equal(readFrame(JSON.stringify({ got: 0, screen: s })), null);
  }
  assert.equal(readFrame('not json'), null);
});

test('presses and settings are checked before use', () => {
  assert.deepEqual(readTap('{"do":"press","act":"roll","arg":"","on":"x"}'), { do: 'press', act: 'roll', arg: '', on: 'x' });
  assert.deepEqual(readTap('{"do":"spot","spot":{"kind":"edge","id":3},"on":"x"}')?.do, 'spot');
  assert.equal(readTap('{"do":"spot","spot":{"kind":"sea","id":3},"on":"x"}'), null);
  assert.equal(readTap('{"do":"look","look":{"zoom":"2","x":0,"y":0}}'), null);
  assert.equal(readTap('{"do":"look","look":{"zoom":2,"x":0,"y":0}}'), null);
  assert.equal(readTap('{"do":"look","look":{"zoom":2,"x":0,"y":0},"pinch":0}')?.do, 'look');
  assert.deepEqual(readTap('{"do":"finger","at":null,"pinch":2}'), { do: 'finger', at: null, pinch: 2 });
  assert.equal(readTap('{"do":"finger","at":{"x":0,"y":0,"inner":5,"down":5},"pinch":2}')?.do, 'finger');
  assert.equal(readTap('{"do":"finger","at":{"x":0,"y":0,"inner":5},"pinch":2}'), null);
  assert.equal(readTap('{"do":"finger","at":null}'), null);
  assert.equal(readTap('{"do":"quit"}'), null);
  const settings = { side: 1, cross: false, buttons: 'current', spots: 'dish', look: { zoom: 2, x: 0.1, y: 0 }, pinch: 3 };
  assert.deepEqual(readSettings(JSON.stringify(settings)), settings);
  assert.equal(readSettings(JSON.stringify({ ...settings, side: 2 })), null);
  assert.equal(readSettings(JSON.stringify({ ...settings, spots: '"><script>' })), null);
});

test('a press belongs to one turn, and effects play once', () => {
  const s = screen();
  const first = moment(s);
  s.view.turn.number++;
  assert.notEqual(moment(s), first);
  assert.deepEqual(unplayed(s, 4).map((e) => e.n), [7]);
  assert.deepEqual(unplayed(s, 7), []);
});

test("the other phone's finger counts as beside this screen, whichever side it is on and however big it is", () => {
  // Spread by 30 on each phone, away from the other one.
  for (const [side, x, further] of [[0, 300, 270], [1, 60, 90]] as const) {
    const other = side ? 0 : 1;
    const theirs = (inner: number) => ({ x: 20, y: -10, screen: { x: other ? inner : 500 - inner, y: 200 } });
    const here = (inner: number) => fingerOf(touchOf(theirs(inner), other, 400, 500), side, 200, 360);
    assert.deepEqual([here(80).x, here(80).y], [10, -5]); // the same spot of a board half as wide
    assert.equal(Math.abs(x - here(80).screen.x), 60 + SEAM + 80);
    assert.equal(Math.abs(further - here(110).screen.x), 90 + SEAM + 110);
  }
});
