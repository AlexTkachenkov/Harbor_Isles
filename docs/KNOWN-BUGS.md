# Known visual bugs

All in the illustrated look, none fixed yet. "Where to look" comes from reading the code and is a starting point, not a
confirmed cause. File names are in `packages/web/src/render/`. When one is fixed, remove it here in the same commit.

## Reported by the owner (2026-12-24)

1. **Piers show above things that should hide them.**
   Where to look: `draw()` in `renderer.ts` paints the piers after all the land, so they also cover land that stands in front of them.
2. **Hovering houses bob too far up and down.**
   Where to look: `travel` (and `height`) in `HOVER`, `house.ts`.
4. **The shadow of a hovering house shows over the terrain instead of under it.**
   Where to look: `houses()` in `renderer.ts` draws the shadow and ring on top of the finished board, at ground height, while trees,
   mountains and wheat stand higher.
5. **The raider (robber) is shown at the wrong angle.**
   Where to look: it is still a flat upright picture (`sprite()` in `renderer.ts`, `raider` in `art.ts`), not a model seen through
   the board's camera. A new model would solve this (README, "Models to revise").

## Noticed while adding the land tiles

6. **Windmill sails can pass over a road right beside the mill.**
   Where to look: `mills()` in `land.ts` is drawn with the moving things, after the roads.
