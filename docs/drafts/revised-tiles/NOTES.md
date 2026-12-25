# Revised land tiles

Tiles drawn through the game's board camera (`packages/web/src/render/camera.ts`), shown at the far edge, middle and
near edge of the board. Open the pages straight from disk. In the game since 2026-12-24, in the versions with room for
the number (`../number-spot/` and `../number-space/`): `packages/web/src/render/tiles/`.

- `woods.html`: woodland, approved 2026-12-24, with the bigger clearing out to the tile edge and a small axe stuck in a
  stump. Seen from the back, middle and front rows of tiles (48, 56 and 65 degrees). The log pile's spot is a stand-in.
- `grassland.html`: grassland with low-poly 3D flowers, approved 2026-12-24 (the flat flower sprites are gone). The
  approved grassland of `../angle-56deg/` at the three board spots. Flowers are 30% smaller than the first 3D ones and
  low-poly to match the scenery: a petal or leaf is one flat tilted face, a stem a three-sided post, cups, bells and
  centres have four or five sides. About 90 of them: dandelion and dandelion clock are the common ones (about half),
  the rest now and then (tulip, lavender, bluebell, pink clover, buttercup, forget-me-not, pink and yellow blossoms).
  Dropped after the options page: sunflower, poppy, cornflower, marigold, white daisy. Whole tile is about 4,365 faces
  per view.
- `mountain.html`: mountain, approved 2026-12-24 (option A of the options page). One sculpted massif: main crest with the
  high summit, a saddle and a second summit, spurs, ridges behind; snow on the flatter faces above the snow line, bare rock
  on steep faces, rock banded by height; a tan trail up to a ledge with the ore mine (timber frame round a dark opening, no
  light), rails, ore cart, blue ore and copper piles, wheelbarrow. Stones are depth-sorted with the terrain (a ridge hides
  the ones behind it); the ground between is plain flat floor, no mesh lines. Far edge, middle and near edge of the board.
- `mountain-options.html`: the mountain options at the middle of the board, kept for later. A is the approved one; B is a
  horseshoe of peaks round a basin with a frozen tarn, a glacier tongue and a hut; C is terraced benches with a switchback
  road (like the clay quarry); D is one great horn with a base camp. Earlier ideas that were dropped (cones with a snow
  cap standing on a grid, faceted crags, stepped strata) are not saved.
- `clay.html`: clay, the stepped quarry (B in the options), picked 2026-12-24.
- `clay-options.html`: all three clay ideas, kept for later: A mine in the clay hills, B stepped quarry, C brickworks
  with a smoking kiln. Shown at the middle of the board, with the woodland for comparison.

The stereo-ab kit (`.claude/skills/stereo-ab/`) now draws through the game camera (`at: [x, y]`), has zoom on every
page (slider, wheel, drag, reset, optional starting `zoom`) and `scene.label`.

## Desert

- `desert.html`: desert, in the game since 2026-12-24 (C of the options): temple ruins, the red mounds bunched in the
  back left corner, a few cacti, dunes and small stones. Back, middle and front rows of tiles (48, 56 and 65 degrees).
- `desert-options.html`: kept for later, at the middle row: A dunes with a small oasis and a tiki tent, B a few cacti
  and a camp, C the picked one, D ruins with a step pyramid.

## Wheat

- `wheat.html`: wheat, the windmill farm (B in the options), picked 2026-12-24: dense blocks of standing wheat, a mill with
  turning sails on a trodden yard, a barn, a silo, bales, a fence along the road, a hay wagon and a small scarecrow.
  Far, middle and near edge of the board (46, 56 and 70 degrees).
- `wheat-options.html`: all three wheat ideas, kept for later: A the harvest (cut field, stooks, hay wagon), B the
  windmill farm, C the rolling field with a farmhouse. Shown at the middle of the board.

## Size adjustments (2026-12-24, after comparing the whole board)

- Clay: every quarry level is half as tall (0.075 instead of 0.15), with the cut-block stacks and ladders scaled to match.
- Grassland: sheep are half their size (`sheepScale` 0.4) and the fences are 30% shorter.
- Wheat: the scarecrow is 30% of its size.

- `full-board.html`: the standard 19-tile board with every approved tile (desert is a stand-in: option A of its second round),
  saved 2026-12-24 before the number-spot revision. It has no number tokens.
