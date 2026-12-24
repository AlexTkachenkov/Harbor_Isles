import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inviteLink } from '../src/online/invite.ts';

test('an invite made in stereo opens the regular page', () => {
  assert.equal(inviteLink('ABCD', 'https://example.org/stereo/'), 'https://example.org/#ABCD');
  assert.equal(inviteLink('ABCD', 'http://localhost:8787/stereo/index.html'), 'http://localhost:8787/#ABCD');
});

test('it stays in the folder the site lives in', () => {
  assert.equal(inviteLink('ABCD', 'https://example.org/Game/stereo/'), 'https://example.org/Game/#ABCD');
});

test("it leaves out the stereo page's own query and code", () => {
  assert.equal(inviteLink('ABCD', 'https://example.org/Game/stereo/?join=WXYZ#QRST'), 'https://example.org/Game/#ABCD');
});
