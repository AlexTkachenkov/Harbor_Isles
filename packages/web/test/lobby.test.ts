import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, viewFor } from '../../engine/src/index.ts';
import { profileRequest, readColors, readProfileRequest, seatColors, writeColors } from '../src/online/lobby.ts';
import { createNameBox } from '../src/online/name-box.ts';
import { readSnapshot } from '../src/online/snapshot.ts';
import { COLOR_CHOICES, PLAYER_COLORS, setFirstColor, setSeatColors } from '../src/theme.ts';

const seats = (...uids: string[]) => uids.map((uid, seat) => ({ uid, seat }));

test('a newcomer gets the usual colour of the seat, or a free one', () => {
  assert.deepEqual(seatColors(seats('ann', 'ben'), {}), { ann: 0, ben: 1 });
  assert.deepEqual(seatColors(seats('ann', 'ben'), { ann: 1 }), { ann: 1, ben: 0 });
  assert.deepEqual(seatColors(seats('ann', 'ben', 'cal', 'dee'), { ann: 3, ben: 0 }), { ann: 3, ben: 0, cal: 2, dee: 1 });
});

test('who leaves frees a colour, and nobody else\u2019s changes', () => {
  const before = seatColors(seats('ann', 'ben', 'cal'), { cal: 0, ann: 2 });
  const after = seatColors([{ uid: 'ann', seat: 0 }, { uid: 'cal', seat: 2 }], before);
  assert.deepEqual(after, { ann: 2, cal: 0 });
  assert.deepEqual(seatColors(seats('ann', 'eve', 'cal'), after), { ann: 2, cal: 0, eve: 1 });
});

test('whatever is passed in, everyone ends up with a colour of their own', () => {
  for (const known of [{ ann: 1, ben: 1 }, { ann: 9, ben: -1 }, { ann: 0.5 }, JSON.parse('{"__proto__": 1}')]) {
    const colors = Object.values(seatColors(seats('ann', 'ben', 'toString', 'dee'), known));
    assert.deepEqual([...colors].sort(), [0, 1, 2, 3]);
  }
});

test('colours sent before the start are checked, and are no game view', () => {
  const text = writeColors({ ann: 2, ben: 0 });
  assert.deepEqual(readColors(text), { ann: 2, ben: 0 });
  assert.equal(readSnapshot(text), null, 'a page from before this change skips it');
  for (const bad of ['{"colors":{"a":4}}', '{"colors":{"a":"red"}}', '{"colors":[0]}', '{"colors":null}', '{}', 'null', 'x', null]) assert.equal(readColors(bad), null);
});

test('a request for another name or colour is read as nothing else', () => {
  assert.deepEqual(readProfileRequest(JSON.stringify(profileRequest({ color: 2 }))), { name: undefined, color: 2 });
  assert.deepEqual(readProfileRequest(JSON.stringify(profileRequest({ name: 'Bo' }))), { name: 'Bo', color: undefined });
  for (const bad of ['{"type":"rollDice"}', '{"type":"profile","color":7}', '{"type":"profile","color":"1"}', '{"type":"profile","name":{}}', 'null', '']) assert.equal(readProfileRequest(bad), null);
});

test('a game view carries the colours, one of the four for each player', () => {
  const view = viewFor(createGame({ players: 2, seed: 'x' }), 1);
  const read = (colors?: unknown) => readSnapshot(JSON.stringify({ seq: 1, seat: 1, names: ['Ann', 'Ben'], colors, view, events: [] }));
  assert.deepEqual(read([3, 0])?.colors, [3, 0]);
  assert.ok(read(), 'a host with an older page sends none');
  for (const bad of [[1, 1], [0, 4], [0], [0, 1, 2], ['0', '1'], ['#fff', 'red'], 'red', null]) assert.equal(read(bad), null);
});

test('the board uses the picked colours by seat', () => {
  setSeatColors([2, 0]);
  assert.deepEqual(PLAYER_COLORS.slice(0, 2), [COLOR_CHOICES[2], COLOR_CHOICES[0]]);
  assert.deepEqual([...PLAYER_COLORS].sort(), [...COLOR_CHOICES].sort());
  setSeatColors(undefined);
  assert.deepEqual(PLAYER_COLORS, COLOR_CHOICES);
  setFirstColor();
});

test('the name box sends once typing stops, and never an empty name', async () => {
  const sent: string[] = [];
  const box = createNameBox(async (name) => void sent.push(name), 20);
  const later = () => new Promise((done) => setTimeout(done, 60));
  box.type('B');
  box.type('Bo ');
  assert.equal(box.value('Ben'), 'Bo ', 'redrawing keeps what is being typed');
  await later();
  assert.deepEqual(sent, ['Bo']);
  await box.send();
  assert.deepEqual(sent, ['Bo'], 'nothing new to send');
  box.type('  ');
  await later();
  assert.deepEqual(sent, ['Bo']);
  box.left();
  assert.equal(box.value('Bo'), 'Bo', 'an empty box gets the present name back');
  box.type('Cy');
  await box.send(); // the game is being started
  assert.deepEqual(sent, ['Bo', 'Cy']);
});
