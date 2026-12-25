import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

/* Just enough of a page for fullscreen.ts: two buttons, and a screen that can be full. */
const root = {};
let asked: string[], refuse: boolean, buttons: ReturnType<typeof button>[];
const button = (kind: string) => {
  const attributes: Record<string, string> = {};
  return { dataset: { full: kind }, innerHTML: '', title: '', attributes, setAttribute: (k: string, v: string) => { attributes[k] = v; } };
};
const page = Object.assign(new EventTarget(), {
  fullscreenEnabled: true,
  fullscreenElement: null as object | null,
  documentElement: { requestFullscreen: async () => { asked.push('enter'); if (refuse) throw new TypeError('no'); set(root); } },
  exitFullscreen: async () => { asked.push('exit'); set(null); },
  querySelectorAll: () => buttons,
});
function set(element: object | null) {
  page.fullscreenElement = element;
  page.dispatchEvent(new Event('fullscreenchange'));
}
Object.assign(globalThis, { document: page });
const { fullButton, startFullScreen } = await import('../src/fullscreen.ts');
startFullScreen();

/** A click on something that is, or is not, inside a full screen button. */
async function click(inside: boolean) {
  const event = new Event('click');
  Object.defineProperty(event, 'target', { value: { closest: (s: string) => (inside && s === '[data-full]' ? {} : null) } });
  page.dispatchEvent(event);
  await new Promise((done) => setTimeout(done));
}

beforeEach(() => {
  asked = [];
  refuse = false;
  buttons = [button('words'), button('icon')];
  page.fullscreenEnabled = true;
  set(null);
});

test('the button turns full screen on and off, and says what it will do', async () => {
  assert.match(fullButton(), /data-full="words" aria-label="Full screen"[^]*<\/svg> Full screen<\/button>$/);
  await click(true);
  assert.deepEqual(asked, ['enter']);
  assert.match(buttons[0]!.innerHTML, /Exit full screen$/);
  assert.match(buttons[1]!.innerHTML, /<\/svg>$/, 'the small one keeps only its icon');
  assert.equal(buttons[1]!.attributes['aria-label'], 'Exit full screen');
  assert.match(fullButton('icon'), /aria-label="Exit full screen"/, 'a menu drawn now knows it too');
  await click(true);
  assert.deepEqual(asked, ['enter', 'exit']);
  assert.match(buttons[0]!.innerHTML, /<\/svg> Full screen$/);
});

test('leaving full screen another way, like the back gesture, changes the buttons too', async () => {
  await click(true);
  set(null);
  assert.equal(buttons[1]!.title, 'Full screen');
  await click(true);
  assert.deepEqual(asked, ['enter', 'enter']);
});

test('other clicks do nothing, and a browser that says no changes nothing', async () => {
  await click(false);
  assert.deepEqual(asked, []);
  refuse = true;
  await click(true);
  assert.match(fullButton(), /aria-label="Full screen"/);
});

test('no button where pages cannot be full screen', () => {
  page.fullscreenEnabled = false;
  assert.equal(fullButton(), '');
});
