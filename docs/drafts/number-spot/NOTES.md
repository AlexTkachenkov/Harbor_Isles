# Number spot revision

Every tile needs a clear spot in the middle for the number token (radius 0.31 in the game, plus its shadow, so nothing
stands inside 0.38 of the middle). The drafts in `../revised-tiles/` are saved as they were; this folder holds the tiles
redrawn with the spot. One tile at a time.

- `grassland.html`: picked 2026-12-24 (version A). First draft, unchanged. Flowers, grass blades, sheep, fences and the pond are out of the middle (the pond
  moved to the right edge), the hills moved to the edges, and a patch of short mown grass lies under a stand-in token.
  Far, middle and near edge of the board.
  Note: the tile's top face is gone (sides only), because it was painting over the flat ground shapes. In the saved
  `../revised-tiles/grassland.html` the pond is hidden for that reason.
- `clay.html`: picked 2026-12-24. First draft, with the wall fix. The three benches are pushed to the back (still half height), the water pit moved to the front
  left, and the work yard (windlass, brick piles, wheelbarrow, barrel, spoil mounds) sits at the sides and the front.
  The middle is swept, flat floor with a stand-in token. Far, middle and near edge of the board.
- `desert.html`: an empty desert (second draft, the temple ruins are gone). Plain sand in the middle with a stand-in token, a few
  red mesas in the back left, four cacti, low dunes and a few stones. No buildings and no water. Back, middle and front rows
  of tiles (48, 56 and 65 degrees).

The desert here was replaced later on 2026-12-24 by the temple ruins of `../revised-tiles/desert.html`, which fill
the middle: the desert never has a number.

In the game since 2026-12-24 (illustrated look): these three, and the woods, mountain and wheat of `../number-space/`, are
`packages/web/src/render/tiles/`. Differences from the drafts: no stand-in tokens, no slab under a tile (tiles lie on the
beach there), and the scarecrow has its approved size (30%), which the number-space wheat draft had missed.
