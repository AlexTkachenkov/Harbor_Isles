/** The beta with chat and the regular game share a web address, so nothing that either keeps may reach the other. */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { createGame } from '../../engine/src/index.ts';
import { betaPage, foreignCode, key, ownCode } from '../src/edition.ts';
import { joinLink, phoneLink, readAddress } from '../src/links.ts';

const page = globalThis as { HARBOR_EDITION?: string };
const inBeta = async <T>(run: () => T | Promise<T>): Promise<T> => {
  page.HARBOR_EDITION = 'beta_chat';
  try { return await run(); } finally { delete page.HARBOR_EDITION; }
};
const src = new URL('../src/', import.meta.url);

test('every name in the browser goes through key()', () => {
  const files = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts') && f !== 'edition.ts');
  assert.ok(files.length > 40);
  for (const file of files) {
    const text = readFileSync(new URL(file.replaceAll('\\', '/'), src), 'utf8');
    assert.doesNotMatch(text, /['"`]harbor-isles\.(?!firebase|appspot)/, file);
    assert.doesNotMatch(text, /(local|session)Storage\.\w+Item\((['"]|`(?!\$))/, file);
  }
});

test('the regular game keeps the names it had, and the beta has its own', async () => {
  assert.equal(key('game.v1'), 'harbor-isles.game.v1');
  assert.equal(await inBeta(() => key('game.v1')), 'harbor-isles.beta_chat.game.v1');
});

test('a saved game, the old stereo one too, stays in its own edition', async () => {
  const kept = new Map<string, string>();
  const storage = () => ({ getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
  const none = { taken() { assert.fail('no other tab took it'); }, changed() {} };
  const load = async (edition: string) => ((await import(`../src/session/saves.ts?${edition}`)) as typeof import('../src/session/saves.ts')).createSaves(none, storage);
  const game = (name: string) => ({ names: [name, 'B'], hide: false, state: createGame({ players: 2, seed: name }) });
  const regular = await load('regular'), beta = await inBeta(() => load('beta'));

  kept.set('harbor-isles.stereo.game.v1', JSON.stringify(game('Old')));
  assert.equal(beta.game(), null);
  assert.equal(regular.game()!.names[0], 'Old');
  const [save, saveBeta] = [regular.open(), beta.open()];
  assert.ok(save(game('Regular')) && saveBeta(game('Beta')) && save(game('Regular')), 'both are played at once');
  assert.equal(regular.game()!.names[0], 'Regular');
  assert.equal(beta.game()!.names[0], 'Beta');
});

test('codes and links lead back to the edition they came from', async () => {
  assert.equal(ownCode('ABC234'), 'ABC234');
  const code = await inBeta(() => ownCode('ABC234'));
  assert.equal(code, 'OBC234');
  assert.equal(foreignCode(code), 'betaCode');
  assert.equal(foreignCode('ABC234'), null);
  await inBeta(() => {
    assert.equal(foreignCode(code), null);
    assert.equal(foreignCode('ABC234'), 'regularCode');
  });
  const here = 'https://example.com/Game/beta_chat/';
  assert.equal(joinLink(`${here}#old`, code), `${here}#${code}`);
  assert.equal(readAddress(phoneLink(here, code)).phone, code);
});

test('the page of the beta says what it is before its script starts', () => {
  const html = betaPage(readFileSync(new URL('index.html', src), 'utf8'));
  assert.ok(html.indexOf("HARBOR_EDITION = 'beta_chat'") > 0);
  assert.ok(html.indexOf('HARBOR_EDITION') < html.indexOf('<script type="module">'));
  assert.match(html, /<title>Harbor Isles beta</);
});
