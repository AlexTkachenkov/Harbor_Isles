---
name: stereo-ab
description: Make an A/B comparison of 3D model, button or animation ideas for the game as one animated side-by-side stereo HTML page that opens straight from disk. Use when the user asks for A/B options, mockups, variants, "show me a few versions", a simulation or an animation of a 3D asset, in any language.
---

# Stereo A/B mockups

The user looks at ideas in free-view stereo, compares them side by side and picks one by its letter. Your job
is to make that comparison page. The game itself changes only after a pick, and only when they ask.

## The work folder: keep git clean

The user pushes and pulls this repository while A/B tests are going on, so a comparison must leave **no trace
in git**. All of its files, final or temporary, live in `mockups/` at the repository root. Git ignores that
folder, so nothing in it can show up in `git status`, block a pull, or end up in a commit.

- Before the first file of a session, check that it is ignored:
  `git check-ignore -q mockups/x.html || echo 'mockups/' >> .git/info/exclude`. That file is local to the
  machine and never committed, so even a checkout whose `.gitignore` lacks the line stays clean.
- Put everything temporary inside it too: scripts, generated pages, builds, and any clone (`mockups/.work/`).
  Never write a file anywhere else in the checkout, and never edit a tracked file (`packages/`, `README.md`, ...).
- Never run `git commit`, `push`, `pull`, `stash`, `checkout`, `reset` or `clean` in the user's checkout for a
  comparison. Do not add `mockups/` files to a commit even if asked to commit something else.
- The one exception is when the user asks you to save, commit or push a draft. Do it in a separate worktree
  (`git worktree add -b <branch> <folder-outside-the-checkout> origin/main`), copy only that page to
  `docs/drafts/`, commit only that file, push the new branch, then remove the worktree. Their branch and
  uncommitted files stay exactly as they were. Never push to `main` or to their current branch.
- When the user has picked, or says they are finished, delete `mockups/.work/` and stop any server you started.
- Last step of every comparison: run `git status --short`. A/B work must add nothing to it. If something
  appears, move it into `mockups/` or remove it, and tell the user what it was.

## Use the game's real elements (required)

The owner judges a draft against what is really on the board, so **every comparison that stands on the board is built
on the game's own tiles, number tokens and buildings**, never on flat coloured hexagons or hand-copied stand-ins.
Build it with `game.mjs`, which takes these from `origin/main` (`git fetch` first):

```sh
node .claude/skills/stereo-ab/game.mjs mockups/<name>.js mockups/<name>.html
```

`mockups/<name>.js` is only "THE COMPARISON" (the calls and `stereoAB(...)`); it replaces steps 1 and 2 below.
`game-kit.js` gives it `gameBoard(scene, [[terrain, x, y, number]])`, `gameCoin` and `gameHouse`, and `G` holds the
game's code (`G.PLAYER_COLORS`, `G.causeway` for the roads, `G.waveHeight`, ...). `onPicture` puts a flat picture on the board and `tag` a label, and
a variant can have its own `middle` and `units`. Give every variant `at: [0, 0]`. If something
current is missing (piers, raider, a harbor boat), add its export in `game.mjs` and a helper in `game-kit.js`; do not
redraw it by hand.

**Match the game's level of detail and character.** Read the tile files in `packages/web/src/render/tiles/` before
drawing: they are full of small faceted things (fences, barrels, carts, tufts, stones, tools) in varied tones. A new
piece made of a few plain blocks looks unfinished beside them. The owner asked for this after a set of road drafts
was "too simplistic".

## Steps

1. Copy `template.html` (next to this file) to `mockups/<short-name>.html` at the repository root. Never
   overwrite an earlier draft the user may still want: give a new name (`tiles-all`, `sheep-b`, ...).
2. Rewrite only the last `<script>`, "THE COMPARISON". One variant per idea, ids `A`, `B`, `C`.
3. Check it: `node .claude/skills/stereo-ab/check.mjs mockups/<short-name>.html`. If you can also open the
   page in a browser, look at it. If you can't, say that nobody has seen it yet.
4. Give the user the file's path. It is self-contained and needs no server or network. On a machine with no
   screen, offer to copy it over, or to serve only that folder on the local network
   (`python3 -m http.server 8765 -d mockups`) and stop the server when they are done.
5. Say in a line what differs between the variants and ask which letter.

Options are shown, not published: see the work folder rules above.

## Small format first, the large map only on request

An A/B comparison is always the small page above: a few tiles, one pair per option. Show the current in-game
piece (for settlements, the floating houses) in every option for reference.

**Large map (optional).** When the user asks to try drafts "on the map", "like the game", or to place pieces and
zoom, make one playable page per draft with the game's own board renderer. It has four colours, roads, erase,
zoom and drag, and a switch for the floating reference houses. You may offer it after a pick is narrowed down.

1. Clone the latest `main` into `mockups/.work/<name>/` (git ignores it). Never build in the user's own tree: no
   `npm ci`, `node_modules` or `dist` next to their files.
2. Copy `map/sandbox.ts` (next to this file) to `packages/web/src/sandbox/`, and `map/build.mjs` to the clone's root.
3. Change the house shapes in `faces()`, and `MODEL`, `K` (size) and the names in `build.mjs`. The files hold the
   2026-12-23 drafts B and C as a worked example.
4. `npm ci && node build.mjs && npx tsc -p .` (Node 22.18 or newer; a `node:24-alpine` container works).
5. Copy the pages to `mockups/`, then delete `mockups/.work/`. Look at a screenshot and try a click before sending them.

Built pieces stand still, flush with the tiles: their base is at stereo depth `DEPTH.tile` (0.1) in `renderer.ts`.

## How a comparison should be built

- **Angle.** The template uses `TILT` 0.5, the game's angle, and squashes heights by `ZS` (the cosine of the
  same tilt), so a prop's height is drawn as the camera would. Do not draw heights at full scale: everything
  looks about half as tall again as it will in the game.
- **Game camera (props that stand on the board).** Give a variant `at: [x, y]` (its tile's spot on the board: y -4.1
  far edge = 46°, 0 middle = 56°, 4.38 near edge = 70°) and the kit draws it through the game's perspective camera,
  as the README requires for models: true heights, far faces hidden from each face's own spot, far spots smaller.
  Make one variant per spot to show the three angles on one scale. Without `at` the fixed `TILT` angle is used.
  Example: `mockups/grassland-angles.html`.
- **Draw order.** Solids are sorted by the middle of each face. A big face under other things (a tile slab, a
  hill) sorts by its own middle and can paint over props standing behind that middle. Put such a base in its
  own earlier group, `scene.see(1, () => ...)`, and draw the props after it.
- **Fine details.** Eyes, noses and other small pieces on a face of a bigger block get covered the same way.
  Draw them inside a later `scene.see(1, ...)` so they land on top.
- **Parts touch, they do not overlap.** Overlapping blocks show as intersecting mesh. Build from blocks that
  meet face to face, and move a part by changing its own size, not by sinking it into another.
- **Face the viewer.** A model turned a little away from the viewer hides its face. Check which side shows.

- **Start small.** The Size slider starts at 210 (322 on the large map), 30% below what it was, because the owner always had
  to make it smaller to merge the two copies. Do not start larger; the slider still goes up.
- **One change at a time.** Same scene, scale, colours and motion in every variant, so only the thing being
  chosen differs.
- **Differences must be visible.** A change of about a pixel is not seen. A point of height `z` separates the
  two copies by about `width * perUnit * z` pixels (0.22 high at width 210 is about 1.1px). Change sizes or
  depth by 30% or more, and say the numbers only if asked.
- **"Tall" or "high" means how much something pops out** towards the viewer, not how long it is drawn. "Low
  buttons" means less depth.
- **Animate with `scene.t`** (seconds). Motion always starts by itself, on every device, also when the system asks
  for reduced motion: the owner asked for this. Keep the stop/play button. Things that float want a soft shadow on the ground.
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

- **Settlement spot** (in the game): the built settlement, smaller, see-through (alpha .64), with a white outline,
  height `.2 + .027 * sin(t * .28 * PI)`, steady shadow and ring on the ground, under the land, every house drawn in
  parallel projection (same angle and size anywhere on the map), seen from about 27° (`TILT` 0.5). It pops only 0.4 as much as its true height, and the part
  above its floor only 0.3 of that again. Code: `packages/web/src/render/house.ts` and `settlement.ts`.
- **Trail**: the template's variant A. Flat brick paving two bricks wide, one wave across the whole map
  (height .22, strength .064, speed 0.96π, 1.0 radian per unit), alpha .65 built and .38 open.
- **Buttons**: very low, opaque white, border `#c9ccd1`, grey dots every 4px of radius 1.05, base level with
  the screen. Code for the game's rounded buttons: `packages/web/src/stereo/rounded.ts` and `faces.ts`.

- **Raider** (in the game): a hooded thief with a lantern, through the board camera. Draft: `docs/drafts/raider/`.
  Code: `packages/web/src/render/raider.ts`.
- **Land tiles** (in the game): one file per terrain in `packages/web/src/render/tiles/`. Its `scene.ts` has the kit's
  `solid`, `prism`, `cone`, `frustum`, `box` and `scatter`, so a tile draft ports nearly line by line.

The game's own stereo rendering is in `packages/web/src/stereo/` and `packages/web/src/render/`. After a pick,
port it there, keep `npm test` and `npm run typecheck` green, and remove any A/B switch from the game.

## Every page has zoom (keep it)

The kit's pages always have zoom: a Zoom slider (1 to 4), the mouse wheel, drag to move the picture, and a "Reset
view" button. It is shared by every copy, so both eyes always match. Never remove it, and any new page or kit
(for example the large map pages) must include zoom too. Size tiles so they fill their copy (little background at
zoom 1): choose `units` just above what the widest piece needs.
