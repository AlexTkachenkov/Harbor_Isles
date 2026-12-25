import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { connect, type AddressInfo } from 'node:net';
import { makeServer, type ServerOptions } from '../src/http.ts';
import { Limiter } from '../src/limiter.ts';
import { Rooms } from '../src/rooms.ts';

function serve(t: TestContext, options: ServerOptions = {}) {
  const server = makeServer(new Rooms(), () => '<p>page</p>', options).listen(0);
  t.after(() => { server.closeAllConnections(); server.close(); });
  const port = (server.address() as AddressInfo).port;
  const base = `http://localhost:${port}`;
  const post = (path: string, data: object, from?: string) => fetch(base + path, {
    method: 'POST', headers: { 'content-type': 'application/json', ...(from && { 'x-forwarded-for': from }) }, body: JSON.stringify(data),
  });
  /** Sends text as it is and collects what comes back until the server closes the connection. */
  const raw = (text: string) => new Promise<string>((resolve) => {
    let got = '';
    const socket = connect(port, 'localhost', () => { if (text) socket.write(text); });
    socket.on('data', (d) => { got += d; }).on('error', () => {}).on('close', () => resolve(got));
  });
  return { port, base, post, raw };
}

test('the limiter allows a burst, then a steady pace', () => {
  const limiter = new Limiter(3, 0.5);
  assert.deepEqual([0, 0, 0, 0].map((at) => limiter.take('a', at)), [0, 0, 0, 2]);
  assert.equal(limiter.take('b', 0), 0, 'others are not affected');
  assert.equal(limiter.take('a', 1000), 1);
  assert.equal(limiter.take('a', 2000), 0);
  assert.equal(limiter.take('a', 2000), 2);
  assert.deepEqual([1, 2, 3, 4].map(() => limiter.take('a', 1e9)), [0, 0, 0, 2], 'a long rest gives one burst, not more');
});

test('the limiter remembers a bounded number of visitors and forgets the quietest', () => {
  const limiter = new Limiter(1, 0.001, 100);
  limiter.take('busy', 0);
  for (let i = 0; i < 5000; i++) {
    limiter.take(`v${i}`, i);
    assert.ok(limiter.take('busy', i) > 0);
  }
  assert.equal(limiter.size, 100);
});

test('too many requests get 429 with the time to wait; other visitors and the health check go on', async (t) => {
  const { base, post } = serve(t, { trustProxy: true });
  const answers = await Promise.all(Array.from({ length: 60 }, () => post('/api/rooms/AAAAAA/none', {}, '198.51.100.4')));
  const refused = answers.filter((r) => r.status === 429);
  assert.ok(refused.length >= 10 && refused.length <= 20, String(refused.length));
  assert.equal(refused[0]!.headers.get('retry-after'), '1');
  assert.deepEqual(await refused[0]!.json(), { error: 'tooManyRequests' });
  assert.equal((await post('/api/rooms/AAAAAA/none', {}, '198.51.100.5')).status, 404);
  assert.equal((await fetch(`${base}/api/health`, { headers: { 'x-forwarded-for': '198.51.100.4' } })).status, 200);
});

test('a made-up forwarded address gives no fresh budget without TRUST_PROXY', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const { post } = serve(t);
  const answers = await Promise.all(Array.from({ length: 60 }, (_, i) => post('/api/rooms/AAAAAA/none', {}, `198.51.100.${i}`)));
  assert.ok(answers.some((r) => r.status === 429));
});

test('codes cannot be guessed on any route, while a seated player plays on', async (t) => {
  const { base, post } = serve(t);
  const host = await (await post('/api/rooms', { name: 'Ann' })).json() as { code: string; token: string };
  await post(`/api/rooms/${host.code}/join`, { name: 'Ben' });
  const events = (code: string, token: string) => {
    const abort = new AbortController();
    return fetch(`${base}/api/rooms/${code}/events`, { headers: { authorization: `Bearer ${token}` }, signal: abort.signal })
      .then((r) => { abort.abort(); return r; });
  };
  const errors: string[] = [];
  for (let i = 0; i < 12; i++) {
    const guess = [
      () => post('/api/rooms/AAAAAA/join', { name: 'Eve' }), () => post('/api/rooms/AAAAAA/start', {}),
      () => post('/api/rooms/AAAAAA/action', { action: {} }), () => events('AAAAAA', 'nope'),
      () => post('/api/rooms/AAAAAA/profile', { name: 'Eve' }),
    ][i % 5]!;
    const r = await guess();
    errors.push(r.status === 429 ? 'tooManyRequests' : 'refused');
  }
  assert.equal(errors.filter((e) => e === 'tooManyRequests').length, 1, 'Ben and eleven tries fit');
  // From now on a real code and a wrong one get the same answer.
  for (const code of [host.code, 'AAAAAA']) {
    assert.equal((await post(`/api/rooms/${code}/join`, { name: 'Eve' })).status, 429);
    assert.equal((await post(`/api/rooms/${code}/start`, {})).status, 429);
    assert.equal((await post(`/api/rooms/${code}/profile`, { name: 'Eve' })).status, 429);
    assert.equal((await post(`/api/rooms/${code}/action`, { action: {} })).status, 429);
    assert.equal((await events(code, 'nope')).status, 429);
  }
  assert.equal((await post(`/api/rooms/${host.code}/start`, { token: host.token })).status, 200);
  assert.equal((await events(host.code, host.token)).status, 200);
});

test('every route is behind the per-visitor budget, the stream and the profile included', async (t) => {
  const { base, post } = serve(t, { budget: [1, 0.001] });
  const host = await (await post('/api/rooms', { name: 'Ann' })).json() as { code: string; token: string };
  await new Promise((r) => setTimeout(r, 10));
  const routes = [
    () => post('/api/rooms', { name: 'Ann' }),
    () => post(`/api/rooms/${host.code}/join`, { name: 'Ben' }),
    () => post(`/api/rooms/${host.code}/profile`, { token: host.token, name: 'Ann' }),
    () => post(`/api/rooms/${host.code}/start`, { token: host.token }),
    () => post(`/api/rooms/${host.code}/action`, { token: host.token, action: {} }),
    () => fetch(`${base}/api/rooms/${host.code}/events`, { headers: { authorization: `Bearer ${host.token}` } }),
    () => fetch(`${base}/api/nothing`),
  ];
  for (const route of routes) {
    const res = await route();
    assert.equal(res.status, 429, String(route));
    assert.ok(Number(res.headers.get('retry-after')) > 0);
  }
  assert.equal((await fetch(`${base}/api/health`)).status, 200, 'the health check is free');
});

test('new games are limited', async (t) => {
  const { post } = serve(t);
  const codes: number[] = [];
  for (let i = 0; i < 6; i++) codes.push((await post('/api/rooms', { name: 'Ann' })).status);
  assert.deepEqual(codes, [200, 200, 200, 200, 200, 429]);
});

test('broken requests are answered without a line in the log', async (t) => {
  const log = t.mock.method(console, 'error', () => {});
  const { port, raw, post } = serve(t);
  for (const path of ['//', '///', '//:x', 'http://', '/\\'])
    assert.match(await raw(`GET ${path} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`), /^HTTP\/1\.1 400 /, path);
  assert.equal((await post('/api/rooms', { name: 'x'.repeat(5000) }).catch(() => ({ status: 400 }))).status, 400);
  // Hanging up in the middle of a body.
  await new Promise<void>((done) => {
    const s = connect(port, 'localhost', () => {
      s.write('POST /api/rooms HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\nContent-Length: 50\r\n\r\n{');
      setTimeout(() => { s.destroy(); setTimeout(done, 100); }, 100);
    });
  });
  assert.equal(log.mock.callCount(), 0);
});

test('slow requests are cut, a live stream outlasts the limit', async (t) => {
  const { base, post, raw } = serve(t, { patience: 500 });
  const { code, token } = await (await post('/api/rooms', { name: 'Ann' })).json() as { code: string; token: string };
  const stream = await fetch(`${base}/api/rooms/${code}/events`, { headers: { authorization: `Bearer ${token}` } });
  const reader = stream.body!.pipeThrough(new TextDecoderStream()).getReader();
  assert.match((await reader.read()).value!, /"names":\["Ann"\]/);
  const began = Date.now();
  await Promise.all([
    raw(''),                                       // says nothing
    raw('GET / HTTP/1.1\r\nHost: x\r\n'),          // never ends its headers
    raw('POST /api/rooms HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\nContent-Length: 50\r\n\r\n{'),
  ]);
  assert.ok(Date.now() - began < 3000);
  await new Promise((r) => setTimeout(r, 700));
  await post(`/api/rooms/${code}/join`, { name: 'Ben' });
  assert.match((await reader.read()).value!, /"names":\["Ann","Ben"\]/);
  await reader.cancel();
});
