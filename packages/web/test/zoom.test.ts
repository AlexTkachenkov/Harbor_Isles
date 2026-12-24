import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { Camera } from '../src/render/camera.ts';

/* Just enough of a page for zoom.ts: a window of 400 x 300 with the board in it. */
class Input {}
const page = new EventTarget();
Object.assign(globalThis, { document: page, window: new EventTarget(), HTMLInputElement: Input });
const { createZoom } = await import('../src/zoom.ts');

const event = (type: string, more: object) => Object.assign(new Event(type, { cancelable: true }), more);
const button = (way: string) => ({ dataset: { zoom: way }, disabled: false, onclick: () => {} });
let camera: Camera, canvas: HTMLCanvasElement, out: ReturnType<typeof button>, into: ReturnType<typeof button>;
let zoom: ReturnType<typeof createZoom>, taps: number[][], active: boolean;

beforeEach(() => {
  camera = new Camera();
  camera.fit(400, 300, [[-5, -5], [5, 5]]);
  canvas = Object.assign(new EventTarget(), {
    clientWidth: 400, clientHeight: 300, setPointerCapture() {}, getBoundingClientRect: () => ({ left: 100, top: 50 }),
  }) as unknown as HTMLCanvasElement;
  [out, into] = [button('-1'), button('1')];
  taps = [];
  active = true;
  zoom = createZoom({
    look: (to, x, y) => camera.look(to, x, y),
    drag: () => camera.drag,
    root: { querySelectorAll: () => [out, into] } as unknown as ParentNode,
    active: () => active,
  });
  zoom.listen(canvas, (x, y) => taps.push([x, y]));
  zoom.look(1, 0, 0);
});

/** x and y as the canvas counts them. */
const pointer = (type: string, x: number, y: number, pointerId = 1) =>
  canvas.dispatchEvent(event(`pointer${type}`, { button: 0, pointerId, clientX: x + 100, clientY: y + 50 }));
const wheel = (deltaY: number, x: number, y: number) => canvas.dispatchEvent(event('wheel', { deltaY, clientX: x + 100, clientY: y + 50 }));
const key = (name: string, more = {}) => {
  const e = event('keydown', { key: name, ...more });
  page.dispatchEvent(e);
  return e.defaultPrevented;
};
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);

test('a press that stays put picks a spot, zoomed in or not, and one that moves does not', () => {
  pointer('down', 60, 70); pointer('move', 63, 72); pointer('up', 63, 72);
  assert.deepEqual(taps, [[60, 70]]);
  zoom.look(3, 0, 0);
  pointer('down', 60, 70); pointer('up', 60, 70);
  assert.equal(taps.length, 2);
  pointer('down', 60, 70); pointer('move', 90, 85); pointer('up', 90, 85);
  assert.equal(taps.length, 2);
  assert.deepEqual(zoom.seen(), { zoom: 3, x: 30, y: 15 });
});

test('the whole board stays where it is when dragged', () => {
  pointer('down', 60, 70); pointer('move', 160, 170); pointer('up', 160, 170);
  assert.deepEqual(zoom.seen(), { zoom: 1, x: 0, y: 0 });
  assert.equal(taps.length, 0);
});

test('a drag past the edge comes back at once', () => {
  zoom.look(2, 0, 0);
  pointer('down', 0, 0); pointer('move', 5000, 0); pointer('up', 5000, 0);
  const { x } = zoom.seen();
  pointer('down', 200, 0); pointer('move', 180, 0); pointer('up', 180, 0);
  near(zoom.seen().x, x - 20);
});

test('the wheel keeps what is under the mouse in place', () => {
  const before = camera.project(1, 1);
  wheel(-600, before.x, before.y);
  const after = camera.project(1, 1);
  assert.ok(zoom.seen().zoom > 2);
  near(after.x, before.x);
  near(after.y, before.y);
});

test('two fingers zoom, and lifting them picks nothing', () => {
  pointer('down', 150, 150, 1); pointer('down', 250, 150, 2);
  pointer('move', 350, 150, 2);
  near(zoom.seen().zoom, 2);
  pointer('up', 350, 150, 2); pointer('up', 150, 150, 1);
  assert.equal(taps.length, 0);
});

test('the buttons stop at the whole board and at eight times', () => {
  assert.deepEqual([out.disabled, into.disabled], [true, false]);
  for (let i = 0; i < 10; i++) into.onclick();
  assert.equal(zoom.seen().zoom, 8);
  assert.deepEqual([out.disabled, into.disabled], [false, true]);
  out.onclick();
  near(zoom.seen().zoom, 8 / 1.4);
});

test('keys zoom the board, but leave the browser its own and stay out of dialogs', () => {
  assert.equal(key('+'), true);
  near(zoom.seen().zoom, 1.4);
  assert.equal(key('+', { ctrlKey: true }), false);
  active = false;
  assert.equal(key('+'), false);
  near(zoom.seen().zoom, 1.4);
  active = true;
  key('0');
  assert.equal(zoom.seen().zoom, 1);
});

test('what is in the middle of the window stays there when the window changes size', () => {
  camera.look(4, 60, -30);
  const before = camera.project(1, 1);
  camera.fit(800, 600, [[-5, -5], [5, 5]], 12);
  const after = camera.project(1, 1);
  near((after.x - 400) / after.scale, (before.x - 200) / before.scale);
  near((after.y - 300) / after.scale, (before.y - 150) / before.scale);
  // While hidden it has no size, and that is no reason to lose the place.
  camera.fit(0, 0, [[-5, -5], [5, 5]], 12);
  camera.fit(800, 600, [[-5, -5], [5, 5]], 12);
  near(camera.project(1, 1).x, after.x);
});
