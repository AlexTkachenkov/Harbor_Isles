/**
 * The raider of the illustrated look: a hooded thief in a dark cloak with a red lining, holding out a lantern.
 * This is A of the raider mockups (docs/drafts/raider/).
 *
 * Shape only, so it can be tested alone; renderer.ts draws it through the board camera, standing on the ground.
 * Sizes are in board units, where a tile's side is 1, and places are counted from the spot it stands on.
 */
import type { Shape } from './boat.ts';
import { Scene, ring, showing, type Flat, type Vec } from './tiles/scene.ts';

const NIGHT = '#3b3748', INK = '#23202c', RED = '#c8323f', SKIN = '#dcae84', FLAME = '#ffd34d', EYES = '#ffe89a';
const EDGE = 'rgba(0,0,0,.45)', FACE_EDGE = 'rgba(0,0,0,.35)', LINE = 0.005;
/** Where it stands on its tile, from the middle: beside the number token, towards the viewer. */
export const STAND: Flat = [0.3, 0.3];

/** A round part, r0 wide at height z0 and r1 at z1. `back` moves its top away from the viewer, from `y`. */
function drum(s: Scene, r0: number, r1: number, z0: number, z1: number, colour: string, y = 0, back = 0) {
  const n = 9, low = ring(0, y, r0, n, 0.2), high = ring(0, y - back, r1, n, 0.2);
  s.layer(() => s.solid(
    [...low.map(([a, b]): Vec => [a, b, z0]), ...high.map(([a, b]): Vec => [a, b, z1])],
    [...low.map((_, i) => [i, (i + 1) % n, ((i + 1) % n) + n, i + n]), low.map((_, i) => i + n)],
    colour, { edge: EDGE },
  ));
}

/** A flat shape on the front of the hood, which looks at the viewer and a little up: u to the right, v up along it. */
function plate(s: Scene, y: number, up: number, shape: Flat[], colour: string) {
  const lean = 0.45, rise = Math.sqrt(1 - lean * lean);
  s.solid(shape.map(([u, v]): Vec => [u, y - v * lean, up + v * rise]), [shape.map((_, i) => i)], colour, { inside: [0, y - 1, up - 1], edge: FACE_EDGE });
}
const oval = (u: number, v: number, ru: number, rv: number, n: number): Flat[] => ring(0, 0, 1, n).map(([a, b]) => [u + a * ru, v + b * rv]);

const layers = (() => {
  const s = new Scene(0);
  drum(s, 0.19, 0.17, 0, 0.05, INK);
  drum(s, 0.17, 0.085, 0.05, 0.37, NIGHT);
  // The cloak hangs open at the front.
  s.layer(() => s.solid([[-0.045, 0.166, 0.05], [0.045, 0.166, 0.05], [0, 0.096, 0.35]], [[0, 1, 2]], RED, { inside: [0, 0, 0.1] }));
  // The arm, and the lantern it holds out.
  s.layer(() => {
    s.solid([[-0.1, 0.03, 0.31], [-0.08, 0.09, 0.25], [-0.21, 0.15, 0.25], [-0.22, 0.11, 0.3]], [[0, 1, 2, 3]], NIGHT, { inside: [0, 0, 0] });
    for (const [half, z0, z1, colour] of [[0.048, 0.07, 0.085, INK], [0.04, 0.085, 0.185, FLAME], [0.034, 0.185, 0.2, INK], [0.006, 0.205, 0.25, INK]] as const)
      s.box(-0.215, 0.14, half, half, z0, z1, colour);
  });
  drum(s, 0.105, 0.09, 0.35, 0.41, RED);
  drum(s, 0.09, 0.125, 0.4, 0.49, NIGHT);
  drum(s, 0.125, 0.085, 0.49, 0.6, NIGHT, 0, 0.02);
  drum(s, 0.085, 0.012, 0.6, 0.68, NIGHT, -0.02, 0.05);
  // The face, in the shade of the hood.
  s.layer(() => plate(s, 0.112, 0.505, oval(0, 0, 0.078, 0.078, 10), INK));
  s.layer(() => plate(s, 0.117, 0.49, [[-0.05, 0.02], [0.05, 0.02], [0.034, -0.05], [-0.034, -0.05]], SKIN));
  s.layer(() => { for (const u of [-0.028, 0.028]) plate(s, 0.12, 0.515, oval(u, 0.012, 0.015, 0.012, 7), EYES); });
  return s.finish(['', ''], 0, 1).layers;
})();

/** Its shadow. It stays on the ground while the raider jumps to another tile. */
export const raiderShadow = (): Shape[] => [{ points: ring(0.06, -0.02, 0.22, 24).map(([x, y]) => [x, y, 0]), fill: 'rgba(0,0,0,.22)' }];

/** The raider, in the order to paint it. `eye` is where the camera is, counted from the spot it stands on. */
export const raiderShapes = (eye: Vec): Shape[] =>
  layers.flatMap((layer) => showing(layer, eye)).map(({ points, fill, edge }) => ({ points, fill, stroke: edge, width: LINE }));
