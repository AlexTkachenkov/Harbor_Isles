import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ChatBox, chatLine, speakers } from '../src/chat-box.ts';
import { Chat } from '../src/session/chat.ts';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const bare = (line: string) => line.replace(/[\u2068\u2069]/g, '');
const ATTACKS = ['<img src=x onerror=alert(1)>', '"><script>alert(1)</script>', "' onfocus='alert(1)", '</div><svg/onload=alert(1)>', '{name}{text}', '$&$1$`', '&lt;b&gt;'];

test('nobody can pass for somebody else', () => {
  assert.deepEqual(speakers(['Ann', 'Ben']), ['Ann', 'Ben']);
  assert.deepEqual(speakers(['Ann', 'ann', 'Ánn', 'A\u200Bnn']), ['Ann #1', 'ann #2', 'Ánn #3', 'Ann #4']);
  assert.deepEqual(speakers(['You', 'Ben']), ['You #1', 'Ben'], 'what the page calls the reader');
  assert.deepEqual(speakers(['Ann: I win', '💬 Ben', '\u202E']), ['Ann I win', 'Ben', '#3']);
});

test('a line keeps the text apart from the names, whatever the direction', () => {
  assert.equal(chatLine({ n: 1, from: 1, to: null, text: 'שלום' }, 0, ['Ann', 'בן']), '💬 \u2068בן\u2069: \u2068שלום\u2069');
  assert.equal(bare(chatLine({ n: 1, from: 0, to: 1, text: 'psst' }, 0, ['Ann', 'Ben'])), '🤫 You to Ben: psst');
  assert.equal(bare(chatLine({ n: 1, from: 3, to: null, text: 'x' }, 0, ['Ann', 'Ben'])), '💬 #4: x', 'a seat that has no name');
});

test('names and drafts never become markup', () => {
  for (const attack of ATTACKS) {
    const box = new ChatBox(new Chat('host', [], async () => null));
    box.to = 0;
    box.draft = attack;
    const names = speakers([attack.slice(0, 14), 'Ben', attack.slice(-14)]).map(esc);
    const html = box.html(1, names, esc);
    // Take out the texts that are allowed to be there; what is left is the page's own markup, always the same.
    const tags = html.match(/<[a-z/][^>]*>/gi)!.map((tag) => tag.replace(/"[^"]*"/g, '""'));
    assert.deepEqual(tags, ['<div class="">', '<button data-act="">', '</button>', '<div class="">',
      '<input data-id="" maxlength="" autocomplete="" enterkeyhint="" aria-label="" placeholder="" value="">', '<button data-act="">', '</button>', '</div>', '<small>', '</small>', '</div>'], attack);
  }
});

test('a whisper says who else could read it', () => {
  const note = (carrier: 'host' | 'server', me: number, to: number | null) => {
    const box = new ChatBox(new Chat(carrier, [], async () => null));
    box.to = to;
    return /<small>(.*)<\/small>/.exec(box.html(me, ['Ann', 'Ben', 'Cal'], esc))?.[1] ?? null;
  };
  assert.equal(note('host', 1, null), null);
  assert.match(note('host', 1, 2)!, /Ann, who hosts the game, and whoever runs this site/);
  for (const [me, to] of [[0, 1], [1, 0]]) assert.match(note('host', me!, to!)!, /^Whoever runs this site/);
  assert.match(note('server', 1, 2)!, /server/);
});
