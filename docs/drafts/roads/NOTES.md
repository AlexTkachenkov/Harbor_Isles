# Roads

- `causeway-options.html`: the last round, three amounts of bend (M1 to M3) with slightly (a) and more (b) uneven
  stones, built and floating, with no, one and two settlements. Opens straight from disk. "M2b" was picked
  2026-12-24, after rounds on the design (old causeway), the width, the colouring (stones and kerbs in the player's
  colour, no milestone) and the bend.

"M2b" is in the game since 2026-12-24 (illustrated look, flat board and stereo): `packages/web/src/render/paving.ts`.
The simple look keeps its plain trails.

## Corners without a building (not in the game yet)

- `corner-joins.html`: four ways to close the gap where roads meet at an empty corner (J0 is the game without a
  join), built and floating. Opens straight from disk. **"J3", the road carries on round the corner, was picked**
  2026-12-24. The owner will put it into the game.
- `corner-joins-j3.png`: close-ups of J3 with two roads, three roads, two players and a floating road.

For porting, see `JOINS.J3` in the page's last script. It draws over the game's `causeway()`, which stops short of a
bare corner:

- Kerbs: for each pair of neighbouring roads at the corner, a curve from one road's kerb to the next one's, in three
  stones. With two roads this gives the inner and the outer kerb; with three, the three inner ones.
- Stones: one in the middle and two at the end of each road, with uneven heights.
- Two players: each half takes the colour of its road and the middle stone is pale grey.
- The numbers in the script (`END`, `KERB`, the heights) follow from `WIDE` in `paving.ts`; take them from there.
- A corner with only one road needs no join.
