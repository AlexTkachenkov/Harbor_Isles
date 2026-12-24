# Grassland at the game's current angle (about 56 degrees)

APPROVED 2026-12-23 by the owner: this is the grassland tile for the game's current angle.

Saved 2026-12-23. The approved grassland tile (flat grass sprites, pond, five sheep), drawn at the camera the game uses now. It is a mockup page: it opens straight from disk and is not game code; the game uses the later version in `../number-spot/`.

The game camera (`packages/web/src/render/camera.ts`) is tilted 34 degrees from straight above, which is 56 degrees above the horizon
(the "Current game, about 56 degrees" board view). In this mockup's parallel projection that means:
`TILT` = cos 34 = 0.829 (ground squashed to 83%), heights squashed by sin 34 = 0.559, view direction `[0, 0.559, 0.829]`.
Everything on the tile is the same; only the angle, and so the framing (taller view, `aspect` 0.93), differ.
The game itself looks through a perspective camera at distance 17, so edges of a real board differ slightly from this parallel drawing.
