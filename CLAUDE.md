# Harbor Isles: guide for Claude sessions

A browser settlement-and-trade board game for 2 to 4 players, with its own name, art and texts. TypeScript, no
framework, no runtime dependencies except Firebase for one online mode. Read this first, then `README.md` (setup,
hosting, settings, art status), `docs/SPEC.md` (goal, scope, open questions, decisions) and `docs/RULES.md` (the rules; their
numbers R1, R2... are used in tests and effects). These files are the only current copies: keep them up to date in the
commit that changes what they describe.
**This repository is public: never commit private addresses, host names, credentials or personal details.**

## Where it runs

| Place | What | How it updates |
|---|---|---|
| GitHub Pages (production): https://alextkachenkov.github.io/Harbor_Isles/ | One page with a regular and a stereo display; `/stereo/` only sends old links there. `/beta_chat/` is the same page as a beta with chat (README). Static; online play goes through Firebase | Every push to `main` runs `.github/workflows/pages.yml`: tests, typecheck, build, publish. A failure keeps the old version online |
| Self-hosted server, port 8787 (Docker, optional) | The same page, with online play refereed by the server | By hand: rebuild the container. Never part of a push; do it only when the owner asks |

**Pushing `main` is publishing.** Push only when the owner asks.

## Parts

Code depends only downwards: web and server and ai use engine; engine uses nothing.

| Path | Holds |
|---|---|
| `packages/engine` | The rules, pure and deterministic. `apply(state, action)` is the only way a game changes; it returns a new state and events, or an error. `legalActions`, `viewFor` (hides other hands, deck and seed) and `eventsFor`. Numbers and costs are data in `data.ts` |
| `packages/ai` | Bots. They get `viewFor` output only. All three difficulties currently use the same `simpleBot`; new ones plug into `BOTS` |
| `packages/server` | Self-hosted referee: `http.ts` (page, JSON API, server-sent events), `rooms.ts` (rooms, seats, saving) |
| `packages/web/src` | The game in the browser, below |

In `packages/web/src`:

- `main.ts` is the page: the game on screen, online play, and switching between the two displays (`display.ts`). Each
  display has its own menu and board in its own copy of the page's elements, and only the one in use is in the document.
  Switching keeps the session and makes a new `GameUI`, which adopts what the old one had open.
- `flat-menu.ts` is the regular menu, `stereo/menu.ts` the stereo one; both are a `MenuView`. `ui.ts` has the game's panels
  and buttons, for both. `links.ts` has every address the page understands. `effects.ts` maps every engine event to a log
  line and an animation (the build fails if one is missing); `stage.ts` carries them out. `news.ts` keeps what each player
  won and lost since their last turn, for the line above the hand.
- `session/session.ts` is the interface the screen talks to. `local.ts`: one device or against bots.
  `saves.ts`: the one saved game, shared by both displays and played by one tab at a time.
  `remote.ts`: self-hosted server. `online/`: picks between the server and Firebase, where the host's browser is referee
  and `database.rules.json` guards the data. `online/lobby.ts` and `online/name-box.ts` are the change of name and color
  before the start, in both displays; the picked colors reach the board through `setSeatColors()` in `theme.ts`.
- `edition.ts` tells the regular game from the beta with chat at `/beta_chat/`, built from the same code. Whatever is kept in the
  browser needs a name from its `key()`, and room codes go through it, so that the two never mix.
- Beta only: `chat-box.ts` is the line above the log for messages and whispers in online games, and `session/chat.ts` what a
  player has read. Who may read what, and the limits, are in `packages/engine/src/chat.ts`.
- `zoom.ts` zooms and moves the board in both displays (buttons, wheel, fingers, keys) and tells a tap from a drag.
- `fullscreen.ts` is the "Full screen" button in both displays. Its markup comes from `fullButton()`; one listener does the rest.
- `render/` draws the board on a canvas: see "Drawing".
- `stereo/` is the side-by-side 3D display: the same game drawn once per eye, its menu, pointer, and `duo*` for one
  seat split over two phones. `short.css` is its layout for a phone held sideways: the bar beside the pair, lower rows,
  and in a game the buttons in a drawer under the board and the bar behind a burger (`drawer.ts`).
- `turn-call.ts` is the short call when your own turn starts, alone in its file so that it can be replaced;
  `turn-sign.ts` holds the signs that stay until the turn ends.
- `display.ts`, `visuals.ts`, `appearance.ts`, `motion.ts`, `cursor.ts` are the settings, kept per device in localStorage.
- `i18n/en.json` has every text on screen; use `t()`. `theme.ts` has the colours.

`build.mjs` bundles the page into one self-contained HTML file in `packages/web/dist/` (not committed).

## Drawing

- Two looks: **simple** (emoji and flat pictures, `art.ts`) and **illustrated** (3D, the default). New art goes behind
  `illustrated()`; the simple look must stay exactly as it is.
- World units: a tile's side is 1, x right, y towards the viewer, height up. `camera.ts` turns that into pixels, and in
  stereo shifts things sideways per eye. Everything on the board goes through it, so angle and size follow from the place.
  A city (`city.ts`) is made of parts painted back to front; roads stop at its outline (`underCity`).
  At a corner without a building, roads stop a little short and `junction.ts` closes the gap; its stones are sorted in with
  those of the roads (`corners()` and `pave()` in `renderer.ts`).
  Only the floating houses that mark open spots (`house.ts`) look the same everywhere. They are the built settlement
  (`settlement.ts`), painted once and stamped on every spot; the chosen one stands as it will once built.
- `renderer.ts` paints in this order: sea and beach, tiles, piers and the shadows of hovering houses, land, highlights,
  number tokens, built roads, windmills, raider; that picture is kept, and over it, about 30 times a second: windmill
  sails, boats, floating roads, buildings, spots to choose.
  After the floating roads the windmills are put down again, so that every road runs behind them.
  Everything that keeps its shape (tiles, piers, number tokens, roads, windmills, raider, buildings, labels, and the ships
  above the waterline) is painted once as a picture of its own and put down from then on (`pictures.ts`, `same()` in
  `renderer.ts`). That is why dragging and zooming are light: a drag only moves the pictures, by whole pixels (`grid` in
  `camera.ts`); a zoom stretches them until the board rests. A picture's key names all that its look depends on. Paint
  something new that way too, unless it changes all the time.
  A boat is painted from the water up: its shadow and waves, then the ends of the piers, then the ship.
- **Land tiles** (`render/tiles/`): one file per terrain (`forest`, `pasture`, `field`, `claypit`, `mountain`, `wasteland`),
  each returning a model of lit faces built with `scene.ts`. `flowers.ts` and `props.ts` are shared pieces. Models are in the
  drafts' units and `finish()` scales them to 0.95. Keep the middle clear for the number token (radius 0.31),
  except on the desert, which has no number.
- `land.ts` paints the tiles, which have up to 3,200 faces each, as pictures (above). Anything that moves on a
  tile has to be drawn separately, like the sails (`sails()` in `field.ts`). So does what a built road can run behind, as the
  land is painted before the roads: the windmill itself (`mill` in `field.ts`).
- Shapes hold no canvas code, so they are tested in plain Node.

## Working here

```sh
npm install
npm test            # Node 22.18 or newer; run with Node 24 to match the publishing workflow
npm run typecheck
npm run build       # then open packages/web/dist/index.html
```

- Tests run the `.ts` files directly, so only syntax that can be stripped is allowed: no enums or constructor parameter
  properties; imports end in `.ts`.
- All three commands must pass before a push. Look at board changes in a browser, in both looks and both displays.
- Several Claude sessions work in the same checkout. Fetch first, leave uncommitted changes you did not make alone, and
  use a `git worktree` for your own branch.
- If git reports "dubious ownership", run it as the folder's owner instead of changing git's settings.
- Design ideas are shown as A/B pages with the `stereo-ab` skill, in `mockups/` (ignored by git). The owner picks by letter;
  approved drafts are kept in `docs/drafts/`, each folder with a `NOTES.md`. Change the game only after a pick.

## State on 2026-12-24

Done in the illustrated look: settlements, cities, stone causeway roads, harbor boats and their piers, the raider, the number tokens, all six land tiles.
Next: new models for the floating houses and possibly the dice. `README.md`,
"Models to revise", is the list to keep up to date. Bugs are in `docs/KNOWN-BUGS.md`: check it before
changing a model, and take a bug off it in the commit that fixes it. Ideas are in `docs/POSSIBLE-FEATURES.md`.

Known gaps: some server work (`TRUST_PROXY` and related) is not released yet, see README, "Host it";
a Firebase host could look at other hands; only English texts; no expansions (`docs/RULES.md`, "Not yet covered").
