import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = fileURLToPath(new URL('..', import.meta.url));
const dist = mkdtempSync(join(tmpdir(), 'harbor-dist-'));
after(() => rmSync(dist, { recursive: true, force: true }));
execFileSync(process.execPath, [join(web, 'build.mjs'), dist]);

/** The policy of a built page: each rule with its values. */
function policy(html: string): Record<string, string[]> {
  const text = /<meta http-equiv="Content-Security-Policy" content="([^"]*)">/.exec(html)![1]!;
  return Object.fromEntries(text.split('; ').map((rule) => { const [name, ...values] = rule.split(' '); return [name, values]; }));
}

for (const file of ['index.html', 'stereo/index.html']) {
  test(`${file} runs its own inline script and no other`, () => {
    const html = readFileSync(join(dist, file), 'utf8');
    const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]!);
    assert.equal(scripts.length, 1);
    assert.ok(!scripts[0]!.includes('\r'), 'a browser would change it before checking');
    const rules = policy(html);
    const hash = `'sha256-${createHash('sha256').update(scripts[0]!).digest('base64')}'`;
    assert.deepEqual(rules['script-src']!.filter((v) => v.startsWith("'") && v !== "'self'"), [hash]);
    for (const name of ['default-src', 'object-src', 'base-uri', 'form-action']) assert.deepEqual(rules[name], ["'none'"], name);
    assert.ok(html.indexOf('Content-Security-Policy') < html.search(/<style|<script/), 'it counts only for what follows it');
    assert.match(html, /<meta name="referrer" content="strict-origin">/);
  });
}

test('the game page reaches Firebase, and gets scripts from its polling address only', () => {
  const rules = policy(readFileSync(join(dist, 'index.html'), 'utf8'));
  const region = '*.europe-west1.firebasedatabase.app';
  assert.deepEqual(rules['script-src']!.filter((v) => !v.startsWith("'")), [`https://${region}/.lp`]);
  assert.ok(rules['connect-src']!.includes(`wss://${region}`));
  assert.ok(rules['connect-src']!.includes('https://identitytoolkit.googleapis.com'));
  assert.ok(rules['connect-src']!.includes('https://securetoken.googleapis.com'));
});

test('no script in attributes or addresses, which the policy would block', () => {
  const src = join(web, 'src');
  for (const file of readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((f) => /\.(ts|html|css|json)$/.test(f))) {
    const text = readFileSync(join(src, file), 'utf8');
    assert.doesNotMatch(text, /[\s"'`]on[a-z]+=\\?["'`$]/i, `${file}: handler in an attribute`);
    assert.doesNotMatch(text, /setAttribute\(\s*["'`]on/i, `${file}: handler in an attribute`);
    assert.doesNotMatch(text, /javascript:/i, `${file}: javascript: address`);
  }
});
