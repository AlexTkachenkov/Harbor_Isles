import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Camera, EYE, TILT } from '../src/render/camera.ts';
import { sheepBody, type Vec } from '../src/render/sheep.ts';
import { showing } from '../src/render/tiles/scene.ts';

/** The eye, seen from a sheep standing at (x, y). */
const eyeFrom = (x: number, y: number): Vec => [EYE[0] - x, EYE[1] - y, EYE[2]];
/** The faces of a sheep that show from this eye, far to near. */
const sheepFaces = (size: number, turn: number, nod: number, eye: Vec) =>
  showing(sheepBody(size, turn, nod).map((f) => ({ ...f, edge: '', bias: 0 })), eye);
const shown = (x: number, y: number, turn = 0.6) => sheepFaces(1, turn, 0.03, eyeFrom(x, y));

test('the eye is where the camera looks from: it has no depth and sits in the middle of the picture', () => {
  const camera = new Camera(0);
  camera.fit(400, 300, [[-5, -5], [5, 5]]);
  const near = camera.project(0, 2, 0).scale, far = camera.project(0, -2, 0).scale;
  assert.ok(near > far, 'ground nearer the eye is drawn larger');
  // raw() in camera.ts: depth = 17 - y sin - h cos, and the picture's middle is where y cos - h sin = 0.
  assert.ok(Math.abs(17 - EYE[1] * Math.sin(TILT) - EYE[2] * Math.cos(TILT)) < 1e-9, 'the eye has no depth');
  assert.ok(Math.abs(EYE[1] * Math.cos(TILT) - EYE[2] * Math.sin(TILT)) < 1e-9 && EYE[0] === 0, 'it is in the middle of the picture');
});

test('a sheep shows its top and some sides, never its far faces, and every point is finite', () => {
  const faces = shown(0, 0);
  assert.ok(faces.length > 9 && faces.length <= 3 * 9 + 2 * 4);
  for (const f of faces) for (const p of f.points) assert.ok(p.every(Number.isFinite));
});

test('sheep on the left and the right of the board show opposite sides', () => {
  const facing = (faces: ReturnType<typeof shown>, sign: number) => faces.filter((f) => Math.abs(f.normal[2]) < 1e-9 && f.normal[0] * sign > 0.5).length;
  const left = shown(-4, 0, 0), right = shown(4, 0, 0);
  assert.ok(facing(left, +1) > 0 && facing(left, -1) === 0, 'a sheep left of the eye shows the faces turned right, towards it');
  assert.ok(facing(right, -1) > 0 && facing(right, +1) === 0, 'a sheep right of the eye shows the faces turned left');
});

test('a sheep near the camera is seen from higher up than one far away', () => {
  const slope = (y: number) => { const e = eyeFrom(0, y); return e[2] / Math.hypot(e[0], e[1]); };
  assert.ok(slope(4) > 0 && slope(-4) > 0);
  assert.ok(slope(-4) < slope(4), 'far from the eye it is seen from lower down, near it from higher up');
});

test('faces are painted far to near', () => {
  const eye = eyeFrom(1, 2);
  const faces = sheepFaces(1, 0.6, 0.03, eye);
  const far = faces.map((f) => Math.hypot(eye[0] - f.middle[0], eye[1] - f.middle[1], eye[2] - f.middle[2]));
  for (let i = 1; i < far.length; i++) assert.ok(far[i - 1]! >= far[i]! - 1e-9);
});

test('size scales a sheep, turning moves it about the vertical only, and a nod lowers only the head', () => {
  const tallest = (size: number, turn: number, nod = 0) => Math.max(...sheepFaces(size, turn, nod, [0, 20, 20]).flatMap((f) => f.points.map((p) => p[2])));
  assert.ok(Math.abs(tallest(1.4, 0.6) - 1.4 * tallest(1, 0.6)) < 1e-9);
  assert.ok(Math.abs(tallest(1, 0.6) - tallest(1, -2)) < 1e-9);
  assert.ok(Math.abs(tallest(1, 0.6, 0) - 0.233) < 1e-9, 'the body is the highest part, 0.233 up');
  assert.ok(Math.abs(tallest(1, 0.6, 0) - tallest(1, 0.6, 0.08)) < 1e-9);
});
