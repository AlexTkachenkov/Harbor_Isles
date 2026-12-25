import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { Camera } from '../src/render/camera.ts';
import type { Finger } from '../src/zoom.ts';

/* Just enough of a page for zoom.ts: a window of 400 x 300 with the board in it. */
class Input {}
const page = new EventTarget();
Object.assign(globalThis, { document: page, window: new EventTarget(), HTMLInputElement: Input });
const { createZoom } = await import('../src/zoom.ts');

const event = (type: string, more: object) => Object.assign(new Event(type, { cancelable: true }), more);
const button = (way: string) => ({ dataset: { zoom: way }, disabled: false, onclick: () => {} });
let camera: Camera, canvas: HTMLCanvasElement, out: ReturnType<typeof button>, into: ReturnType<typeof button>;
let zoom: ReturnType<typeof createZoom>, taps: number[][], active: boolean, led: boolean;
let told: (Finger | null)[];

const window400 = (left: number) => Object.assign(new EventTarget(), {
  clientWidth: 400, clientHeight: 300, setPointerCapture() {}, getBoundingClientRect: () => ({ left, top: 50 }),
}) as unknown as HTMLCanvasElement;

beforeEach(() => {
  camera = new Camera();
  camera.fit(400, 300, [[-5, -5], [5, 5]]);
  canvas = window400(100);
  [out, into] = [button('-1'), button('1')];
  taps = [];
  active = true;
  led = false;
  told = [];
  zoom = createZoom({
    look: (to, x, y) => camera.look(to, x, y),
    drag: () => camera.drag,
    root: { querySelectorAll: () => [out, into] } as unknown as ParentNode,
    active: () => active,
    touched: (finger) => told.push(finger),
    led: () => led,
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

/* The stereo page: a second copy of the board, 20 to the right of the first. Here x and y are places on the screen. */
function twoCopies() {
  const right = window400(520), rightTaps: number[][] = [];
  zoom.listen(right, (x, y) => rightTaps.push([x, y]));
  const touch = (on: HTMLCanvasElement, type: string, x: number, y: number, pointerId: number, isPrimary = pointerId === 1) =>
    on.dispatchEvent(event(`pointer${type}`, { button: 0, pointerId, isPrimary, clientX: x, clientY: y }));
  return { right, rightTaps, touch };
}

test('a finger on each copy zooms by how far they move apart on the screen, whichever comes first', () => {
  const { right, rightTaps, touch } = twoCopies();
  for (const [first, second, a, b] of [[canvas, right, 400, 600], [right, canvas, 600, 400]] as const) {
    zoom.look(1, 0, 0);
    touch(first, 'down', a, 200, 1); touch(second, 'down', b, 200, 2);
    touch(first, 'move', a + (a - b) / 2, 200, 1);
    near(zoom.seen().zoom, 1.5);
    touch(second, 'move', b + (b - a) / 2, 200, 2);
    near(zoom.seen().zoom, 2);
    // Back together, over the gap and onto the other copy, zooms out again.
    touch(first, 'move', b + (b - a) / 2 + (a - b), 200, 1);
    near(zoom.seen().zoom, 1);
    touch(second, 'up', 0, 200, 2); touch(first, 'up', 0, 200, 1);
  }
  assert.deepEqual([taps, rightTaps], [[], []]);
});

test('fingers on the same spot of both copies zoom around that spot', () => {
  const { right, touch } = twoCopies();
  zoom.look(2, 0, 0);
  const spot = camera.project(1, 1);
  touch(canvas, 'down', spot.x + 100, spot.y + 50, 1); touch(right, 'down', spot.x + 520, spot.y + 50, 2);
  // One frame of a pinch: each finger moves as much as the other.
  touch(canvas, 'move', spot.x + 99, spot.y + 50, 1); touch(right, 'move', spot.x + 521, spot.y + 50, 2);
  assert.ok(zoom.seen().zoom > 2);
  const after = camera.project(1, 1);
  assert.ok(Math.hypot(after.x - spot.x, after.y - spot.y) < 0.01);
});

test('after a pinch across the copies the finger that stays drags the board, and picks nothing', () => {
  const { right, rightTaps, touch } = twoCopies();
  touch(canvas, 'down', 400, 200, 1); touch(right, 'down', 600, 200, 2);
  touch(right, 'move', 1000, 200, 2);
  touch(canvas, 'up', 400, 200, 1);
  const { zoom: kept, x, y } = zoom.seen();
  touch(right, 'move', 1000, 200, 2);
  assert.deepEqual(zoom.seen(), { zoom: kept, x, y });
  touch(right, 'move', 1010, 205, 2);
  assert.deepEqual(zoom.seen(), { zoom: kept, x: x + 10, y: y + 5 });
  touch(right, 'up', 1010, 205, 2);
  assert.deepEqual([taps, rightTaps], [[], []]);
});

test('a tap counts for the copy it is on, also after a finger was lost', () => {
  const { right, rightTaps, touch } = twoCopies();
  touch(right, 'down', 580, 120, 1); touch(right, 'up', 580, 120, 1);
  assert.deepEqual([taps, rightTaps], [[], [[60, 70]]]);
  touch(canvas, 'down', 160, 120, 1); // never lifted, as far as the page hears
  touch(right, 'down', 580, 120, 3, true); touch(right, 'up', 580, 120, 3, true);
  assert.equal(rightTaps.length, 2);
  assert.deepEqual([taps, zoom.seen().zoom], [[], 1]);
});

/* Two linked phones (stereo/duo.ts). The other phone's finger lies right of this screen. */
const beyond = (x: number): Finger => ({ x: 0, y: 0, screen: { x, y: 200 } });

test('one finger here and one on another screen pinch, whichever moves, and neither order nor lifting taps', () => {
  for (const farFirst of [true, false]) {
    zoom.look(1, 0, 0);
    if (farFirst) zoom.far(beyond(500));
    pointer('down', 200, 150); // at 300 on the screen
    if (!farFirst) zoom.far(beyond(500));
    assert.equal(zoom.paired(), true);
    zoom.far(beyond(600));
    near(zoom.seen().zoom, 1.5);
    pointer('move', 100, 150);
    near(zoom.seen().zoom, 2);
    zoom.far(null);
    assert.equal(zoom.paired(), false);
    const { x, y } = zoom.seen();
    pointer('move', 110, 155); // what stays drags on from here
    assert.deepEqual(zoom.seen(), { zoom: 2, x: x + 10, y: y + 5 });
    pointer('up', 110, 155);
  }
  assert.equal(taps.length, 0);
});

test('what the other finger did before it heard that the one here had gone still counts', () => {
  zoom.far(beyond(500));
  pointer('down', 200, 150); pointer('up', 200, 150);
  zoom.far(beyond(700), true);
  near(zoom.seen().zoom, 2);
  zoom.far(beyond(900));
  zoom.far(beyond(1100), true);
  near(zoom.seen().zoom, 2);
  assert.equal(taps.length, 0);
});

test('the finger on another screen alone does nothing, nor beside two here', () => {
  zoom.far(beyond(500)); zoom.far(beyond(700));
  assert.equal(zoom.seen().zoom, 1);
  pointer('down', 150, 150, 1); pointer('down', 250, 150, 2);
  assert.equal(zoom.paired(), false);
  zoom.far(beyond(900));
  assert.equal(zoom.seen().zoom, 1);
  pointer('move', 350, 150, 2);
  near(zoom.seen().zoom, 2);
});

test('the one finger here is told of from the middle of the board, and not while there are two', () => {
  pointer('down', 210, 160); pointer('move', 212, 160);
  assert.deepEqual(told, [{ x: 10, y: 10, screen: { x: 310, y: 210 } }, { x: 12, y: 10, screen: { x: 312, y: 210 } }]);
  pointer('down', 300, 160, 2); pointer('move', 320, 160, 2); pointer('up', 320, 160, 2); pointer('up', 212, 160);
  assert.deepEqual(told.slice(2).map((f) => f && f.x), [null, 12, null]);
});

test('while another screen moves the board one finger here does not, and then drags on without a jump', () => {
  zoom.look(3, 0, 0);
  led = true;
  pointer('down', 200, 150); pointer('move', 240, 150);
  assert.deepEqual(zoom.seen(), { zoom: 3, x: 0, y: 0 });
  zoom.look(4, 20, 0);
  led = false;
  pointer('move', 250, 150);
  assert.deepEqual(zoom.seen(), { zoom: 4, x: 30, y: 0 });
  pointer('up', 250, 150);
  led = true;
  pointer('down', 200, 150); pointer('up', 200, 150);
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
