# Revised land tiles

Tiles drawn through the game's board camera (`packages/web/src/render/camera.ts`), shown at the far edge, middle and
near edge of the board. Open the pages straight from disk. Not in the game yet.

- `woods.html`: woodland, approved 2026-12-24, with the bigger clearing out to the tile edge and a small axe stuck in a
  stump. Seen from the back, middle and front rows of tiles (48, 56 and 65 degrees). The log pile's spot is a stand-in.
- `grassland.html`: grassland with low-poly 3D flowers, approved 2026-12-24 (the flat flower sprites are gone). The
  approved grassland of `../angle-56deg/` at the three board spots. Flowers are 30% smaller than the first 3D ones and
  low-poly to match the scenery: a petal or leaf is one flat tilted face, a stem a three-sided post, cups, bells and
  centres have four or five sides. About 90 of them: dandelion and dandelion clock are the common ones (about half),
  the rest now and then (tulip, lavender, bluebell, pink clover, buttercup, forget-me-not, pink and yellow blossoms).
  Dropped after the options page: sunflower, poppy, cornflower, marigold, white daisy. Whole tile is about 4,365 faces
  per view.
- `clay.html`: clay, the stepped quarry (B in the options), picked 2026-12-24.
- `clay-options.html`: all three clay ideas, kept for later: A mine in the clay hills, B stepped quarry, C brickworks
  with a smoking kiln. Shown at the middle of the board, with the woodland for comparison.

The stereo-ab kit (`.claude/skills/stereo-ab/`) now draws through the game camera (`at: [x, y]`), has zoom on every
page (slider, wheel, drag, reset, optional starting `zoom`) and `scene.label`.
