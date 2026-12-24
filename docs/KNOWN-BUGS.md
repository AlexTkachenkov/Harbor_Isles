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
7. **The hovering houses do not match the settlement model.** They should be the house that gets built.
   Where to look: `houses()` in `renderer.ts` draws the older, plain gabled house of `houseFaces()` in `house.ts`; the built
   settlement, with its wing and chimney, is `settlementShapes()` in `settlement.ts`.
8. **After the first click, before the second one confirms, the settlement has the same angle everywhere.** It should have the
   angle of its place on the board, as a built one does.
   Where to look: `tentative()` in `renderer.ts` places it with `Camera.stand()` and takes the default view `PARALLEL` of
   `settlementShapes()`; a built one goes through `standing()` with `camera.towards(x, y)`. The hovering houses share one
   angle on purpose; this is only about the chosen settlement.
9. **In that same state the marker on the ground is the old one**, a white disc with a dot in the player's colour. It should be
   the shadow and ring of the hovering houses.
   Where to look: `floating()` in `renderer.ts` leaves the chosen spot out, so `spots()` draws `marker()` there.

## Noticed while adding the land tiles

6. **Windmill sails can pass over a road right beside the mill.**
   Where to look: `mills()` in `land.ts` is drawn with the moving things, after the roads.
