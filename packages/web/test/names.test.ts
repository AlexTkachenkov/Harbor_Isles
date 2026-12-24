import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inLine, t } from '../src/i18n/index.ts';

test('a right-to-left name is set apart from the text around it, others are left alone', () => {
  assert.equal(inLine('Ann'), 'Ann');
  assert.equal(inLine('😀 José'), '😀 José');
  assert.equal(t('log.gain', { name: inLine('בן'), n: 2, res: 'ore' }), '\u2068בן\u2069 +2 ore');
  assert.equal(inLine('محمد'), '\u2068محمد\u2069');
});
