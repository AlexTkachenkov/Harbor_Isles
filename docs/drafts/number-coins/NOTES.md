# Number coins

- `number-coins.html`: the rounded wooden chit and three flatter versions of it, B1 to B3, on a grassland and a wheat
  tile seen from the middle of the board. Opens straight from disk in a browser. B3, the flattest, was picked 2026-12-24.

Picked on the way here: a wooden chit out of five designs (the others: gold coin, carved stone, brass and enamel, rope
ring), then no bark, a bevelled edge, a rounded edge, and no carved ring.

B3 is in the game since 2026-12-24 (illustrated look, flat board and stereo): `packages/web/src/render/coin.ts`. The
simple look keeps its flat cream disc.

Colours: B3's edge was lit brighter than its flat top, so the top looked too dark. Out of four fixes, A was picked on
2026-12-24: a lighter top (`#f8d79c`) and an edge that is never brighter than it. The others: a darker edge, a cream top
with a brown edge, and light fading across the coin. The page here still shows the first colours.
