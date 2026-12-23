---
name: stereo-ab
description: Make an A/B comparison of 3D model, button or animation ideas for the game as one animated side-by-side stereo HTML page that opens straight from disk. Use when the user asks for A/B options, mockups, variants, "show me a few versions", a simulation or an animation of a 3D asset, in any language.
---

# Stereo A/B mockups

The user looks at ideas in free-view stereo, compares them side by side and picks one by its letter. Your job
is to make that comparison page. The game itself changes only after a pick, and only when they ask.

## Steps

1. Copy `template.html` (next to this file) to `mockups/<short-name>.html` at the repository root.
2. Rewrite only the last `<script>`, "THE COMPARISON". One variant per idea, ids `A`, `B`, `C`.
3. Check it: `node .claude/skills/stereo-ab/check.mjs mockups/<short-name>.html`. If you can also open the
   page in a browser, look at it. If you can't, say that nobody has seen it yet.
4. Give the user the file's path. It is self-contained and needs no server or network. On a machine with no
   screen, offer to copy it over, or to serve only that folder on the local network
   (`python3 -m http.server 8765 -d mockups`) and stop the server when they are done.
5. Say in a line what differs between the variants and ask which letter.

Do not commit `mockups/` or touch `packages/` for a comparison: options are shown, not published.

## How a comparison should be built

- **One change at a time.** Same scene, scale, colours and motion in every variant, so only the thing being
  chosen differs.
- **Differences must be visible.** A change of about a pixel is not seen. A point of height `z` separates the
  two copies by about `width * perUnit * z` pixels (0.22 high at width 300 is about 1.6px). Change sizes or
  depth by 30% or more, and say the numbers only if asked.
- **"Tall" or "high" means how much something pops out** towards the viewer, not how long it is drawn. "Low
  buttons" means less depth.
- **Animate with `scene.t`** (seconds). Keep the play/stop button; motion starts stopped when the system asks
  for reduced motion. Things that float want a soft shadow on the ground.
- **See-through things** go inside `scene.see(alpha, ...)`, so they fade as one object with no inner seams.
- **To hide what is behind**, paint an opaque colour (`#fff`), not a theme colour.
- **Follow-ups are small steps.** "Faster", "20% stronger", "slower by half": change that one number, keep the
  rest, and keep the earlier value in the note or in a second variant.
- Write the page's title, note and names in the user's language.

## What the kit gives a variant

`draw(scene)` runs once per eye per frame. Ground is `x` to the right and `y` towards the viewer, height is
`z`, and a tile's radius is 1.

| Call | Draws |
|---|---|
| `scene.tile(x, y, colour)` | a board tile |
| `scene.polygon(points, fill, stroke)` | a flat shape, painted at once |
| `scene.shadow(x, y, radius)`, `scene.streak(a, b, wide)` | shadows on the ground |
| `scene.prism(footprint, z0, z1, colour)` | an upright slab: bricks, walls, roofs of tiles |
| `scene.solid(points, faces, colour)` | any solid, lit, far faces hidden |
| `scene.house(x, y, {z, colour})` | a gabled house |
| `scene.see(alpha, () => ...)` | what is drawn inside, see-through |
| `scene.ui(x, y, wide, tall, {paint, rise, z})` | a button or panel that pops out |

Flat shapes are painted first, then solids in the order their groups start, then UI. A variant may also have
`tap(x, y)` in ground units, for trying out a placement; keep its state outside `draw`, so both eyes agree.
Never use `Math.random()` in `draw`: the two eyes would get different pictures. Use fixed or seeded values.

A button, for example:

```js
const rise = (u, v) => Math.min(1, Math.min(u, 1 - u) * 8, Math.min(v, 1 - v) * 4);
scene.ui(0.25, 0.7, 0.5, 0.12, { rise, z: 0.2, paint: (c, w, h) => {
  c.fillStyle = '#fff'; c.beginPath(); c.roundRect(1, 1, w - 2, h - 2, 8); c.fill();
  c.strokeStyle = '#c9ccd1'; c.stroke();
  c.fillStyle = '#a9adb4';                       // dots give both eyes something to match
  for (let y = 4; y < h - 2; y += 4) for (let x = 4; x < w - 2; x += 4) { c.beginPath(); c.arc(x, y, 1.05, 0, 7); c.fill(); }
  c.fillStyle = '#23313c'; c.font = '600 14px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText('Trade', w / 2, h / 2);
}});
```

## Looks that have been picked

Starting points when a comparison involves them. The code wins where it differs, so read it first.

- **Settlement spot** (in the game): see-through floating house, alpha .64, the default `scene.house` size,
  height `.2 + .077 * sin(t * .28 * PI)`, shrinking shadow on the board's own depth, every house drawn in
  parallel projection (same angle and size anywhere on the map), seen from about 27° (`TILT` 0.5). It pops only 0.4 as much as its true height, and the part
  above its floor only 0.3 of that again. Code: `packages/web/src/render/house.ts`.
- **Trail**: the template's variant A. Flat brick paving two bricks wide, one wave across the whole map
  (height .22, strength .091, speed 0.96π, 1.0 radian per unit), alpha .65 built and .38 open.
- **Buttons**: very low, opaque white, border `#c9ccd1`, grey dots every 4px of radius 1.05, base level with
  the screen. Code for the game's rounded buttons: `packages/web/src/stereo/rounded.ts` and `faces.ts`.

The game's own stereo rendering is in `packages/web/src/stereo/` and `packages/web/src/render/`. After a pick,
port it there, keep `npm test` and `npm run typecheck` green, and remove any A/B switch from the game.
