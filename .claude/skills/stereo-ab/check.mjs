// Runs a mockup page against a stand-in browser: node check.mjs page.html
// Fails on a script error, on a number that is not finite, or if both eyes get the same drawing.
// It does not show how the page looks.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(process.argv[2], 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
const problems = new Set();
const frames = [];
const elements = new Map();
const pairs = [];

function context(log) {
  const image = (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
  return new Proxy({}, {
    get(store, key) {
      if (key in store) return store[key];
      if (key === 'createImageData') return image;
      if (key === 'getImageData') return (x, y, w, h) => image(w, h);
      if (key === 'measureText') return (text) => ({ width: String(text).length * 7 });
      return (...args) => {
        if (args.some((a) => typeof a === 'number' && !Number.isFinite(a))) problems.add(`${String(key)}() got a number that is not finite`);
        log.push(String(key) + args.map((a) => (typeof a === 'number' ? a.toFixed(2) : '')).join());
      };
    },
  });
}

function element() {
  const log = [];
  let ctx;
  const node = {
    log, style: {}, width: 0, height: 0, value: '300', checked: false, textContent: '', className: '', clientWidth: 640, children: [],
    append(...more) { this.children.push(...more); if (this.className === 'pair' && !pairs.includes(this)) pairs.push(this); },
    setAttribute() {}, addEventListener() {},
    getContext: () => (ctx ||= context(log)),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 300, height: 270 }),
  };
  return node;
}

const page = {
  document: {
    createElement: element,
    getElementById: (id) => elements.get(id) || elements.set(id, element()).get(id),
  },
  window: { devicePixelRatio: 1, matchMedia: () => ({ matches: false }) },
  ResizeObserver: class { observe() {} },
  requestAnimationFrame: (run) => frames.push(run),
  console,
};
vm.createContext(page);
try {
  for (const script of scripts) vm.runInContext(script, page);
  for (const now of [1000, 1100, 1200]) frames.splice(0).forEach((run) => run(now));
} catch (error) {
  problems.add(String(error.stack || error));
}
if (!pairs.length) problems.add('no stereo pair was drawn');
for (const pair of pairs) {
  const [left, right] = pair.children;
  if (!left.log.length) problems.add('a copy was never drawn');
  if (left.log.join() === right.log.join()) problems.add('both copies of a pair are identical: nothing has depth');
}
if (problems.size) {
  console.error([...problems].join('\n'));
  process.exit(1);
}
console.log(`OK: ${pairs.length} stereo pair(s) drew without errors`);
