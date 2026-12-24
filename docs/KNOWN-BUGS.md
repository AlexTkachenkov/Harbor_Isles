# Known visual bugs

All in the illustrated look, not fixed yet; the numbers of fixed ones are not used again. "Where to look" comes from
reading the code and is a starting point, not a confirmed cause. File names are in `packages/web/src/render/`. When one is fixed, remove it here in the same commit.

## Reported by the owner (2026-12-24)

2. **Hovering houses bob too far up and down.**
   Where to look: `travel` (and `height`) in `HOVER`, `house.ts`.

## Noticed while adding the land tiles

6. **Windmill sails can pass over a road right beside the mill.**
   Where to look: `mills()` in `land.ts` is drawn with the moving things, after the roads.
