# Roads

- `causeway-options.html`: the last round, three amounts of bend (M1 to M3) with slightly (a) and more (b) uneven
  stones, built and floating, with no, one and two settlements. Opens straight from disk. "M2b" was picked
  2026-12-24, after rounds on the design (old causeway), the width, the colouring (stones and kerbs in the player's
  colour, no milestone) and the bend.

"M2b" is in the game since 2026-12-24 (illustrated look, flat board and stereo): `packages/web/src/render/paving.ts`.
The simple look keeps its plain trails.

## Corners without a building

- `corner-joins.html`: four ways to close the gap where roads meet at an empty corner (J0 is the game without a
  join), built and floating. Opens straight from disk. **"J3", the road carries on round the corner, was picked**
  2026-12-24. The owner tries it on a test page before it goes live.
- `corner-joins-j3.png`: close-ups of J3 with two roads, three roads, two players and a floating road.

J3 is built in `packages/web/src/render/junction.ts`, for the illustrated look on the flat board and in stereo. It takes its
sizes from `paving.ts`, so it follows when a road's width changes. What differs from the draft, and why:

- The inside of a bend has two kerb stones instead of three: three were shorter than they are thick and ran together into a
  dark blot. It also gives each player one of them.
- The corner has a shadow too. In the draft a light notch showed in the shadow under floating roads.
- A corner's stones are sorted in with those of its roads, from far to near, instead of painted over them.

In the game, which the draft didn't cover:

- A road that comes down onto a corner where two roads already meet leaves their join as it is until it lands.
- Floating roads join each other, never the built roads under them. Picking one keeps the join, as faint as the other places.
- Roads of different players join as well. That is looks only: the rules don't connect them.
