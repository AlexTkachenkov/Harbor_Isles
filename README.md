# Harbor Isles

A browser settlement-and-trade board game for 2 to 4 players. Own name, art and texts.

New here, or a new Claude session: `CLAUDE.md` explains how the whole thing fits together, `docs/SPEC.md` what the game
is meant to be and what has been decided, and `docs/RULES.md` the rules.

Play it: https://alextkachenkov.github.io/Harbor_Isles/ (3D: Settings, Display, Stereo 3D).

## Currently working on

Turning the art of the stereo display into real 3D, in the illustrated look (Settings, "Graphics: Illustrated").
The simple look stays as it is. The stone roads and floating settlement houses also show on the flat board.

Things that are wrong are listed separately, in `docs/KNOWN-BUGS.md`, and ideas in `docs/POSSIBLE-FEATURES.md`.

### Models to revise

Asked for on 2026-12-24: each of these gets a new model in the illustrated look.

| Asset | What is in the game now |
|---|---|
| Floating houses (places for a new settlement) | The settlement that would be built, smaller, see-through and with a white outline, bobbing over its shadow and a ring. How far, how high and how fast is `HOVER` in `src/render/house.ts`; `travel` was halved to 0.027 on 2026-12-24 |
| Dice (possible) | The plain dice of the page, not drawn on the board |

### Everything else

| Asset | Where it stands |
|---|---|
| Roads | A narrow stone causeway in the player's colour with a gentle bend: on the ground once built, floating while you choose one (`paving.ts`, M2b, `docs/drafts/roads/`). At a corner without a building, roads that meet carry on into each other, each half in its own player's colour (`junction.ts`, J3) |
| Number tokens | A flat chit of light wood with a rounded edge, its number and pips on top (`coin.ts`, B3 in the colours of option A, `docs/drafts/number-coins/`) |
| Land tiles, with their trees, mountains and sheep | All six are in: woodland, grassland, wheat (with a turning windmill), clay, mountain and desert (temple ruins); each has room for its number, except the desert, which has none |
| Settlements | In: a house with a wing, angled and sized by where it stands |
| Cities | In: a walled town with a tall keep, about twice as tall as a settlement (`city.ts`, option A, `docs/drafts/city/`) |
| Harbor boats | In, angled and sized by where they float, each with its rate on the water beside it |
| Piers | In: two narrow oak piers for each boat, one from each corner, as long as it takes to reach the hull. The boat's waves pass under them |
| Raider (the robber) | In: a hooded thief with a lantern, angled and sized by where it stands |
| Buttons | Low dotted buttons are in, in the stereo edition |
| Sea and beach | Not started |
| Other props | Not started |
| Cards, panels and pop-ups | Not started |

### 3D models and the board camera

A 3D model that stands or floats on the board is drawn through the game's camera (`src/render/camera.ts`), point by
point. The angle is not set by hand: it follows from where the model is, from about 46° above the ground at the far
edge to 70° at the near edge, and far ones come out smaller, like the tiles. This holds on the flat board and in
stereo. Build new models the same way: give their points as [x, y, height] in the world, and hide far faces using
`camera.towards(x, y)`.

What lies on the ground (piers, the shadow and ring under a hovering house) is painted before the land tiles, so that
trees and mountains in front hide it.

The exception is the floating houses that show where a settlement can go: they look the same everywhere. The settlement
shown after the first click already stands as it will once built.

### Mockup viewing angle

The A/B pages in `mockups/` (made with `.claude/skills/stereo-ab`) use a lower viewpoint than the kit's default.
This was picked for the harbor boats on 2026-12-23; use it for new mockups.

| Setting in the page | Kit default, used before | Picked |
|---|---|---|
| `const TILT` (how much the ground is foreshortened) | `0.72`, about 36° above the board | `0.5`, about 27° above the board |
| `depth.perUnit` (how far things pop out in stereo) | `0.024` | `0.015` |

The degrees are `atan(TILT)`. In the game, only the floating houses are drawn at the picked angle; what stands or floats on the
board follows the game's camera (see "3D models and the board camera" above), which looks down from much higher,
about 56° in the middle of the board.

The boat pages also flatten the pop-out of tall parts: `depth: { perUnit: 0.015, floor: 0.45, above: 0.25 }`.
B1 from `mockups/boats-b.html` is in the game. Kept for later: A (sloop), C (longship) and D (cargo barge) in
`mockups/boats.html`, and B2 to B4 in `mockups/boats-b.html`.

## Layout

| Path | What it holds |
|---|---|
| `packages/engine` | The rules. Pure TypeScript, no screen, no network. |
| `packages/ai` | Computer opponents. They see only what a player sees; new difficulty ranks plug into `BOTS`. |
| `packages/server` | Self-hosted referee for online play: join by code, hidden hands stay on the server. |
| `packages/web` | The browser game. `src/effects.ts` maps every rule event to its animation and log line; `src/render/art.ts` holds the board art, `src/render/boat.ts` the 3D harbor boat, `src/render/rate.ts` where a harbor's rate goes beside it, `src/render/settlement.ts` the 3D settlement, `src/render/raider.ts` the 3D raider, `src/render/tiles/` the 3D land tiles (one file for each kind of land) and `src/render/land.ts` what paints them, `art/icons` the resource icons; `src/i18n` the texts. `src/visuals.ts` is the switch between the simple and the illustrated look, `src/appearance.ts` light or dark, `src/cursor.ts` the mouse pointer (dot or your mouse), `src/motion.ts` animations on or off, and `src/render/paving.ts` holds the stone roads and the settings of the wave they float on while being chosen. |
| `docs/SPEC.md` | The rolling specification: goal, what exists, how online play works, open questions and decisions. |
| `docs/RULES.md` | The rules the engine follows. |
| `docs/KNOWN-BUGS.md` | Known bugs, not fixed yet. |
| `docs/POSSIBLE-FEATURES.md` | Ideas and wishes for later. |
| `docs/drafts` | Approved art drafts, each folder with its notes. |
| `CLAUDE.md` | How the platform fits together, for new sessions. |

## Develop

Needs Node 22.18 or newer.

```sh
npm install
npm test            # all tests (run with Node 24 if your Node cannot run .ts files directly)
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

A seat's token travels in a request header, never in the address, so it stays out of access logs.

The `TRUST_PROXY` setting mentioned in `compose.yaml` belongs to server work that is not released yet; it has no effect for now.

One visitor (by network address) can keep 5 games at most; a sixth replaces their oldest unused one, or is
refused if all are in use. A lobby nobody starts is dropped after an hour. The game has no password.

Without Docker: `npm ci && npm run build && npm start`.

## Settings

The regular and the stereo display have the same menu, buttons and wording (only the layout differs), and the
same Settings screen, in the main menu and in the game's menu. Each choice is kept on the device:

| Setting | Choices |
|---|---|
| Graphics | Simple, Illustrated |
| Animations | On, Off (starts from the device's "reduce motion") |
| Appearance | Auto (follows the device), Light, Dark: the page, its controls, the stereo ground and the board's sea |
| Mouse pointer | Dot, Your mouse. In stereo the pointer is drawn once per eye: a white dot, or an arrow. In the regular display "Your mouse" is the normal cursor (the default) and "Dot" hides it and draws the dot. Each display keeps its own choice |

## Zooming the board

Both displays zoom the board up to eight times, the same way (`packages/web/src/zoom.ts`):

| | |
|---|---|
| Zoom | The + and − buttons in the board's corner, the mouse wheel, a trackpad pinch, two fingers, or the + and − keys |
| Move the zoomed board | Drag it, with the mouse or a finger |
| Back to the whole board | The − button until it greys out, or the 0 key |

A press that stays put still picks a spot. In the regular display every game opens with the whole board in view, and the
browser's own zoom (Ctrl with + or −) keeps working. Stereo remembers its zoom, and takes the browser's zoom
keys and gestures for the board, because zooming the page would pull the two pictures apart. In
stereo, two fingers can be on the same copy of the board, or one on each, also when each copy is on a phone of its
own.

## Full screen

"Full screen" hides the browser's own bars, which take over half the height of a phone held sideways. It is an icon in the
top corner of the menu and of the board in the regular display, and a button in the bar in stereo (behind the burger in a
game on a phone held sideways). It follows the
real state, so leaving with the phone's back gesture changes it too (`packages/web/src/fullscreen.ts`). Browsers that
can't show a page in full screen, like the ones on iPhones, don't get the button. Changing the display keeps full screen on.

## Stereo display

Settings, "Display", switches between Regular and Stereo 3D, in the main menu and in a game. The game, the online seat,
the open panel and the log stay as they are. The choice is kept on the device. "Regular view" under the stereo menu and
game is the quick way back.

Stereo draws the menu and the game side by side, once per eye: look through the screen until the two dots become three.

- There is one page and one set of links. An invitation (`#CODE`) opens in the display its reader uses.
- Two phones can be one stereo screen. The link for the second phone (`#phone-CODE`) opens stereo there without changing
  that phone's own choice. While they are linked the display can't be changed. Linking needs Firebase, so a self-hosted
  server's page doesn't offer it.
- `?view=stereo` opens the page in stereo from then on. The old address `/stereo/` leads there, and old links of both
  kinds still work (`packages/web/src/links.ts`).

On a phone held sideways (up to 500 pixels high) the bar moves beside the two pictures and the menu's rows are lower
(`packages/web/src/stereo/short.css`). In a game, a burger in the corner opens that bar, and the game's buttons are in a
drawer under the board of each copy, opened with ▲ beside the resources (`packages/web/src/stereo/drawer.ts`). While it is closed the
board gets the height; "Roll" and "End turn" stay out, beside the prompt. The drawer is remembered open or closed. The copies
start wider there: 320 pixels instead of 250, 5 to 6 cm from eye to eye. "Smaller" and "Bigger" are remembered apart from
the size used elsewhere. The buttons have to be in both copies: one set beside them, tried on 25 December 2026, has no
depth. Two linked phones, a phone held upright and a computer show all buttons under each copy.

## The saved game

A game on one device is saved in the browser after every move, and "Resume" in the main menu, marked with the
round it is in, brings it back. Both displays play this one
game. It stays in that browser: it does not move between a computer and a phone, or between two
browsers.

- Starting a new game replaces the saved one.
- Only one tab plays the saved game. Resuming it in a second tab sends the first one back to its menu, which says why.
- There is never a second saved game. Until 24 December 2026 the stereo page had its own: it moves over if the
  regular page has no unfinished game, and is dropped otherwise.

The code is `packages/web/src/session/saves.ts`.

## The beta with chat

`/beta_chat/` is the same game with chat and whispers in online games. `npm run build` makes it out of the regular page
(`dist/beta_chat/`), with one line added that says which edition it is. `packages/web/src/edition.ts` keeps the two apart:

- **In the browser:** everything is kept under a name from `key()`, which adds `beta_chat.` in the beta. That covers the saved game,
  the online seat, the linked phones and the settings. Never write a storage name in full: `test/edition.test.ts` fails.
- **In Firebase:** both use the same database and the published rules. A beta code starts with O, which the regular
  game never uses, and each edition refuses the other's codes. The sign-in goes under a name of its own.

To bring the chat to the regular game, drop the `CHAT` check in `online/firebase.ts`. The self-hosted server's side of it is in
commit 44269a6.

## GitHub Pages

`.github/workflows/pages.yml` tests, builds and publishes the game on every push to `main`. Turn it on once in
the repository under Settings > Pages > Source: GitHub Actions. Pages is static, so online play there goes
through Firebase (see below) instead of a game server.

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

**Name and color in the lobby.** Players change them until the start. A guest cannot write to their own seat again, so
the wish goes to the host through the same queue as moves; the host's browser writes the new name to the seat and
everyone's colors to each player's own view (`src/online/lobby.ts`). This works with the published rules as they are:
nothing has to be pasted into the console for it. `test/online.test.ts` plays it through on an in-memory stand-in for
the database that follows `database.rules.json`.

**Chat (beta only).** A message goes to the host through the queue of moves too. What a player may read comes back under
`rooms/CODE/replies/UID/chat`, a place that only they can read, so this also needs no new rules. The checks and limits are in
`packages/engine/src/chat.ts`.

`npm run test:firebase` checks the rules against local emulators (needs Java 17 or newer).
