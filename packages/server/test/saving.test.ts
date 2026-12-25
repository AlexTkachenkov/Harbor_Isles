import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Rooms } from '../src/rooms.ts';

function setup(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'harbor-saving-'));
  t.after(() => rmSync(dir, { recursive: true }));
  const errors = t.mock.method(console, 'error', () => {});
  t.mock.method(console, 'log', () => {});
  t.mock.timers.enable({ apis: ['setTimeout'] });
  return { dir, file: join(dir, 'data', 'rooms.json'), errors, tick: (ms: number) => t.mock.timers.tick(ms) };
}
const saved = (file: string) => JSON.parse(readFileSync(file, 'utf8')) as { code: string; members: unknown[] }[];
const mode = (file: string) => statSync(file).mode & 0o777;

test('changes are saved together, two seconds after the first', (t) => {
  const { file, tick } = setup(t);
  const rooms = new Rooms(file);
  const { code, token } = rooms.create('Ann');
  tick(1500);
  rooms.join(code, 'Ben');
  assert.equal(existsSync(file), false);
  tick(500); // later changes do not push the save back
  assert.equal(saved(file)[0]!.members.length, 2);
  assert.equal(mode(file), 0o600);

  const first = statSync(file).ino;
  tick(60_000);
  assert.equal(statSync(file).ino, first, 'nothing new, nothing written');
  rooms.start(code, token);
  assert.equal(rooms.flush(), true);
  assert.equal(new Rooms(file).snapshot(code, token).view!.turn.player, rooms.snapshot(code, token).view!.turn.player);
});

test('a failed save does not disturb the game, is logged once and tried again', (t) => {
  const { file, errors, tick } = setup(t);
  const rooms = new Rooms(file);
  const { code, token } = rooms.create('Ann');
  mkdirSync(`${file}.tmp`, { recursive: true }); // makes writing fail, also for root
  let heard = 0;
  rooms.watch(code, token, () => { heard++; });
  tick(2000);
  rooms.join(code, 'Ben');
  assert.equal(heard, 2);
  tick(30_000);
  assert.equal(rooms.flush(), false);
  assert.equal(errors.mock.callCount(), 1);
  assert.equal(existsSync(file), false);

  rmdirSync(`${file}.tmp`);
  tick(30_000);
  assert.equal(saved(file)[0]!.members.length, 2);
});

test('an unreadable file is kept and logged, not written over', (t) => {
  const { dir, errors } = setup(t);
  const bad = ['[{"code":"ABC', '', '{}', '[null]', '[{"code":"ABCDEF","members":[]},{}]'];
  bad.forEach((text, i) => {
    const own = join(dir, String(i));
    mkdirSync(own);
    const file = join(own, 'rooms.json');
    writeFileSync(file, text);
    const rooms = new Rooms(file);
    rooms.create('Ann');
    assert.equal(rooms.flush(), true);
    assert.equal(saved(file).length, 1, 'starts with no games');
    const copy = readdirSync(own).find((f) => f.startsWith('rooms.json.unreadable-'))!;
    assert.equal(readFileSync(join(own, copy), 'utf8'), text);
    assert.equal(mode(join(own, copy)), 0o600);
  });
  assert.equal(errors.mock.callCount(), bad.length);
});

test('a file or leftover from an earlier version becomes private', (t) => {
  const { dir } = setup(t);
  const file = join(dir, 'rooms.json');
  for (const f of [file, `${file}.tmp`]) { writeFileSync(f, '[]'); chmodSync(f, 0o644); }
  const rooms = new Rooms(file);
  assert.equal(mode(file), 0o600);
  rooms.create('Ann');
  rooms.flush();
  assert.equal(mode(file), 0o600);
});

for (const signal of ['SIGTERM', 'SIGINT'] as const)
  test(`${signal} saves and stops at once, with a player connected`, async (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'harbor-saving-'));
    t.after(() => rmSync(dir, { recursive: true }));
    // The real main.ts, with a stand-in for the page: it is not built when the tests run.
    const main = new URL('../src/main.ts', import.meta.url).href;
    const hook = `import fs from 'node:fs'; import { syncBuiltinESMExports } from 'node:module';
      const read = fs.readFileSync;
      fs.readFileSync = (f, ...o) => String(f).endsWith('index.html') ? 'page' : read(f, ...o);
      syncBuiltinESMExports(); const { Server } = await import('node:http');
      const listen = Server.prototype.listen;
      Server.prototype.listen = function (p, cb) { return listen.call(this, 0, '127.0.0.1', () => { console.log('port ' + this.address().port); cb(); }); };
      await import(${JSON.stringify(main)});`;
    const file = join(dir, 'rooms.json');
    const child = spawn(process.execPath, ['--input-type=module', '-e', hook], { env: { ...process.env, DATA_FILE: file }, stdio: ['ignore', 'pipe', 'inherit'] });
    t.after(() => { child.kill('SIGKILL'); });
    const port = await new Promise<string>((done, fail) => {
      let out = '';
      child.stdout.on('data', (d) => { const m = /port (\d+)/.exec(out += d); if (m) done(m[1]!); });
      child.on('exit', () => fail(new Error('the server did not start')));
    });
    const base = `http://127.0.0.1:${port}/api/rooms`;
    const made = await (await fetch(base, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"name":"Ann"}' })).json() as { code: string; token: string };
    const stream = await fetch(`${base}/${made.code}/events`, { headers: { authorization: `Bearer ${made.token}` } });
    stream.text().catch(() => {}); // cut off when the server stops
    assert.equal(existsSync(file), false, 'still waiting to be saved');
    const start = Date.now();
    const exit = new Promise((done) => child.on('exit', (code) => done(code)));
    child.kill(signal);
    assert.equal(await exit, 0);
    assert.ok(Date.now() - start < 1500);
    assert.equal(saved(file)[0]!.code, made.code);
  });

test('rooms saved before colours get their seat colour, and it is saved again', (t) => {
  const { dir, tick } = setup(t);
  const file = join(dir, 'rooms.json');
  const old = { code: 'ABCDEF', members: [{ name: 'Ann', token: 'a' }, { name: 'Ben', token: 'b' }], state: null, touched: Date.now(), owner: 'x' };
  writeFileSync(file, JSON.stringify([old]));
  const rooms = new Rooms(file);
  assert.deepEqual(rooms.snapshot('ABCDEF', 'b').colors, [0, 1]);
  rooms.profile('ABCDEF', 'b', 'Bob', 3);
  tick(2000);
  assert.deepEqual(new Rooms(file).snapshot('ABCDEF', 'a').colors, [0, 3]);
});

test('a room dropped as idle is saved as gone, even if the request that noticed fails', (t) => {
  const { dir, tick } = setup(t);
  t.mock.timers.reset(); t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const file = join(dir, 'rooms.json');
  const rooms = new Rooms(file);
  const stale = rooms.create('Old', 'someone else');
  const seats = Array.from({ length: 5 }, () => { const r = rooms.create('Ann', 'visitor'); rooms.watch(r.code, r.token, () => {}); return r; });
  tick(2000);
  assert.equal(saved(file).length, seats.length + 1);
  tick(25 * 60 * 60 * 1000);
  assert.throws(() => rooms.create('Ann', 'visitor'), { message: 'tooManyGames' });
  tick(2000);
  assert.ok(!saved(file).some((r) => r.code === stale.code));
});
