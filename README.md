# Harbor Isles

A browser settlement-and-trade board game for 2 to 4 players. Own name, art and texts.

## Currently working on

Turning the art of the stereo edition into real 3D, in its illustrated look (`/stereo/`, "Visuals: Illustrated").
The simple look stays as it is. The brick roads and floating settlement houses also show on the flat board.

| # | Asset | Where it stands |
|---|---|---|
| 1 | Settlements and cities | Built settlements are in: a house with a wing. Cities not started |
| 2 | Trails (roads) | Brick roads are in: on the ground once built, floating while you choose one |
| 3 | Raider | Not started |
| 4 | Trees and mountains | Not started |
| 5 | Other props | Not started |
| 6 | Land tiles | The 3D sheep on pastures are in (illustrated look); floor, grass and the rest not started |
| 7 | Sea, beach, piers and boats | The harbor boats are in; sea, beach and piers not started |
| 8 | Number tokens | Not started |
| 9 | Dice | Not started |
| 10 | Spot markers | The floating house for new settlements is in |
| 11 | Buttons | Low dotted buttons are in |
| 12 | Cards, panels and pop-ups | Not started |

### Mockup viewing angle

The A/B pages in `mockups/` (made with `.claude/skills/stereo-ab`) use a lower viewpoint than the kit's default.
This was picked for the harbor boats on 2026-12-23; use it for new mockups.

| Setting in the page | Kit default, used before | Picked |
|---|---|---|
| `const TILT` (how much the ground is foreshortened) | `0.72`, about 36° above the board | `0.5`, about 27° above the board |
| `depth.perUnit` (how far things pop out in stereo) | `0.024` | `0.015` |

The degrees are `atan(TILT)`. In the game, the 3D boats and floating houses are drawn at the picked angle. The game's own camera (`src/render/camera.ts`) is separate and unchanged: it looks
down from much higher, about 56°.

The boat pages also flatten the pop-out of tall parts: `depth: { perUnit: 0.015, floor: 0.45, above: 0.25 }`.
B1 from `mockups/boats-b.html` is in the game. Kept for later: A (sloop), C (longship) and D (cargo barge) in
`mockups/boats.html`, and B2 to B4 in `mockups/boats-b.html`.

## Layout

| Path | What it holds |
|---|---|
| `packages/engine` | The rules. Pure TypeScript, no screen, no network. |
| `packages/ai` | Computer opponents. They see only what a player sees; new difficulty ranks plug into `BOTS`. |
| `packages/server` | Self-hosted referee for online play: join by code, hidden hands stay on the server. |
| `packages/web` | The browser game. `src/effects.ts` maps every rule event to its animation and log line; `src/render/art.ts` holds the board art, `src/render/boat.ts` the 3D harbor boat, `src/render/settlement.ts` the 3D settlement, `art/icons` the resource icons; `src/i18n` the texts. `src/visuals.ts` is the switch between the simple and the illustrated look, and `src/render/paving.ts` holds the brick roads and the settings of the wave they float on while being chosen. |
| `docs/RULES.md` | The rules the engine follows. |

## Develop

Needs Node 22.18 or newer.

```sh
npm install
npm test            # engine tests
npm run typecheck
npm run build       # one self-contained page: packages/web/dist/index.html
```

## Host it (one machine, Docker)

```sh
git clone https://github.com/AlexTkachenkov/Harbor_Isles.git
cd Harbor_Isles
docker compose up -d --build
```

Open `http://<machine>:8787`. Players only need a browser. "Create new online game" gives a 6-character code;
others open the same address, type it in the code box and press "Join game". "Same screen" plays on one device.

To update: `git pull && docker compose up -d --build`. If you are root and git reports "dubious ownership",
pull as the folder's owner instead: `sudo -u <owner> git pull`, then run the compose command.

Behind Caddy, with your own host name (this puts it wherever that name is reachable from):

```
harbor.example.com {
    reverse_proxy localhost:8787
}
```

If Caddy itself runs in Docker, put both on one network and use `reverse_proxy harbor-isles:8787`.

One visitor (by network address) can keep 5 games at most; a sixth replaces their oldest unused one, or is
refused if all are in use. A lobby nobody starts is dropped after an hour. The game has no password.

Without Docker: `npm ci && npm run build && npm start`.

## Stereogram edition

`/stereo/` under the same address (locally `packages/web/dist/stereo/index.html`) has the menu and the game
in side-by-side 3D: look through the screen until the two dots become three. Games there run on this device
only, with their own saved game.

## GitHub Pages

`.github/workflows/pages.yml` tests, builds and publishes the game on every push to `main`. Turn it on once in
the repository under Settings > Pages > Source: GitHub Actions. Pages is static, so only pass-and-play and
solo play are offered there.

## Session options

The game screen talks to a `Session` (`packages/web/src/session/session.ts`):

- `local.ts`: on one device, pass-and-play or against the AI. Works.
- `remote.ts` + `packages/server`: self-hosted online play. Works.
- `online/firebase.ts`: online play through Firebase, used on GitHub Pages (whenever no game server serves the
  page). Works.

### Firebase

The host's browser is the referee, so the host's page must stay open, and a host who knows how could peek at
other hands (the self-hosted server does not allow that). The project needs Anonymous sign-in and a Realtime
Database whose rules are `database.rules.json` (console: Realtime Database > Rules, paste, Publish).
`src/online/config.ts` holds the web config, which is public by design.

`npm run test:firebase` checks the rules against local emulators (needs Java 17 or newer).
