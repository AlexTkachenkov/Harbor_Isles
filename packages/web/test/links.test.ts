import assert from 'node:assert/strict';
import { test } from 'node:test';
import { joinLink, movedTo, phoneLink, readAddress } from '../src/links.ts';

const SITE = 'https://example.com/Game/';
const nothing = { join: '', phone: '', stereo: false };

test('the page reads its own links', () => {
  assert.deepEqual(readAddress(SITE), nothing);
  assert.deepEqual(readAddress(joinLink(`${SITE}?view=stereo#old`, 'ABC234')), { ...nothing, join: 'ABC234' });
  assert.deepEqual(readAddress(phoneLink(`${SITE}#phone-OLD222`, 'ABC234')), { ...nothing, phone: 'ABC234' });
  assert.deepEqual(readAddress(`${SITE}#abc-234`), { ...nothing, join: 'ABC234' });
});

test('old stereo addresses lead to the same place on the one page', () => {
  assert.deepEqual(readAddress(movedTo(`${SITE}stereo/`)), { ...nothing, stereo: true });
  assert.deepEqual(readAddress(movedTo(`${SITE}stereo/?join=ABC234`)), { ...nothing, join: 'ABC234' }, 'an invitation opens in the display its reader uses');
  assert.deepEqual(readAddress(movedTo(`${SITE}stereo/#ABC234`)), { ...nothing, phone: 'ABC234' }, 'the second phone needs stereo');
  assert.equal(movedTo(`${SITE}stereo/`), `${SITE}?view=stereo`);
  assert.equal(movedTo('file:///games/dist/stereo/index.html'), 'file:///games/dist/index.html?view=stereo');
});

test('the old page can carry the function as plain text', () => {
  const copy = new Function(`${movedTo}; return movedTo;`)() as typeof movedTo;
  assert.equal(copy(`${SITE}stereo/#ABC234`), `${SITE}#phone-ABC234`);
});
