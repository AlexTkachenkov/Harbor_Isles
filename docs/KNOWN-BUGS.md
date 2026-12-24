# Known visual bugs

All in the illustrated look, not fixed yet; the numbers of fixed ones are not used again. "Where to look" comes from
reading the code and is a starting point, not a confirmed cause. File names are in `packages/web/src/render/`. When one is
fixed, remove it here in the same commit.

## Reported by the owner (2026-12-24)

8. **After the first click, before the second one confirms, the settlement has the same angle everywhere.** It should have the
   angle of its place on the board, as a built one does.
   Where to look: `tentative()` in `renderer.ts` places it with `Camera.stand()` and takes the default view `PARALLEL` of
   `settlementShapes()`; a built one goes through `standing()` with `camera.towards(x, y)`. The hovering houses share one
   angle on purpose; this is only about the chosen settlement. Branch `claude/fix-first-click-angle` has a fix that the
   owner is still trying out.

The next new one gets number 10.
