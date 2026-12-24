# City

Three 3D models were compared on the real board on 2026-12-24. A, a walled town with a tall keep, was picked. B (a great
hall with a clock tower) and C (a light tower among houses) are kept for later: their code is in `packages/web/src/render/city.ts`
at commit `649cba5`, where the constant `CITY` switches between the three.

A is in the game since 2026-12-24 (illustrated look, flat board and stereo): `packages/web/src/render/city.ts`. The simple
look keeps its flat picture. Roads stop at the walls. While you choose a city, it stands see-through in place of the settlement.
