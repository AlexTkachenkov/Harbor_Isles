# Dev mode: specification

Draft, 24 Dec 2026. **Nothing here is built.** It is an idea from `POSSIBLE-FEATURES.md`, written out so that it can be built later.
Section 8 has the questions that are still open, each with a suggested answer. The rest of the text assumes those answers.

## 1. What it is for

A page for working on the visuals. It shows the real game screen and the real map, but whoever uses it decides what is on
them, without playing a game to get there. For example: a blue city beside a red one, in front of the windmill, seen in stereo.

It is a tool for making the game, not a way to play it. There are no turns, no winner and no opponents.

## 2. What it does

**Asked for by the owner**

| Control | How it works |
|---|---|
| View the game and the map | The usual screen: board, player chips, hand, log, zoom and settings, in both looks. Tools take the place of the usual buttons |
| Place any building in any color | Pick a color, then Settlement, City or Road, then tap a spot. No cost, no distance rule, no need to connect, no piece limit. A tap on another piece replaces it; a tap on the same piece takes it away |
| Move tiles | Tap a tile, then another: the two change places, each with its number. Buildings, roads, harbors and the raider stay where they are |
| Move numbers | Tap a number, then another tile: only the numbers change places. A tile without a number can take one |
| Roll the dice whenever | A random roll, or two dice picked by hand. The real animation plays and the tiles pay out, as in a game |

One tap is enough. The "tap again to confirm" of the real game is left out.

**Suggestions, not asked for.** In the order in which they seem useful:

1. Undo and redo.
2. Move the raider.
3. Hide the panels, so that only the board shows, for clean pictures.
4. Change a tile into another terrain, or a number into another number, instead of only swapping.
5. Copy the scene as text and paste it back, for example into a bug report.
6. Play one animation again: a building landing, a new turn, an award, the win.
7. Set a player's resources, cards and awards.
8. Change a harbor's type, or move it along the coast.
9. Open a copy of the game saved on this device.

## 3. How it is opened

- By adding `?dev` to the address: `/?dev` for the regular page, `/stereo/?dev` for the stereo one. Not `#dev`, because on the
  regular page a `#` is followed by the code of an online game, and on the stereo page by the code that links two phones.
- No menu mentions it. It is on the published page, so it also works on a phone. It isn't secret, and doesn't need to be:
  it can only change its own scene (section 5).
- It starts with the last scene, or with a random empty board the first time. "New board" makes another one.
- "Leave" loads the page again without `?dev`. A page is therefore either in dev mode or a normal game, never both.

## 4. How edits get past the rules

The engine stays as it is. `apply()` remains the only way a real game changes, and it learns no "dev" action, so nothing
that a player sends can ever be an edit.

Edits live in a small package of their own, `packages/dev`, with plain functions and no screen:

```ts
edit(state, change): { state, events }

type Change =
  | { type: 'building'; vertex: number; player: PlayerId; piece: BuildingType | null }
  | { type: 'trail'; edge: number; player: PlayerId | null }
  | { type: 'swapTiles'; a: number; b: number }    // terrain and number
  | { type: 'swapNumbers'; a: number; b: number }
  | { type: 'roll'; dice?: [number, number] };
```

- Like `apply()`, it never changes the state it was given. That makes undo a list of earlier states.
- It returns the engine's own events (`settlementBuilt`, `diceRolled`...), so the existing animations play and `effects.ts`
  needs nothing new. Swapping and removing have no event: the board is only drawn again.
- A swap exchanges only the terrain and the number of two hexes. Their ids, corners and edges stay, so whatever stands on them
  stays valid.
- **A scene is an ordinary `GameState`** with four players, one for each color. The picked color is also the player whose turn
  it is, so the active chip and the hand follow it. Its points to win are set out of reach; otherwise a roll on a full board
  would end the game.
- **A roll uses the real engine**, so the payout rules are not written twice. The function puts a copy of the scene in the
  "before the roll" phase, fills the bank, and calls `apply()` with `rollDice`. For picked dice it first looks for a seed
  that gives exactly those two. This was tried on a full board: all 36 pairs were found within 156 seeds and a few
  milliseconds.
- **A 7** would ask for discards and a raider move. Dev mode shows the dice and stops there.

The drawing knows nothing about dev mode. It already draws any state it is given, whether or not the rules could lead to it.

## 5. Kept apart from real games

| Risk | What prevents it |
|---|---|
| An edit reaches an online game | With `?dev` the page never looks for a server or Firebase and never takes back an online seat. The referees accept only engine actions, and no edit is one |
| A scene overwrites the saved game | Dev mode never gets the function that saves games (`saves.ts`). Its scene has its own key in the browser, `harbor-isles.dev.v1` |
| The code gets mixed up later | Only `packages/web` may use `packages/dev`. A test fails if the engine, the AI, the server or `online/` imports it |
| Two linked phones | Linking is off in dev mode |

## 6. How it fits the code

| Part | Change |
|---|---|
| `packages/engine`, `ai`, `server` | None |
| `packages/dev` (new) | The changes of section 4, with tests. Uses only the engine |
| `web/src/dev/session.ts` (new) | A `Session` that holds the scene: everything visible, no legal actions, and the usual `send` refused |
| `web/src/dev/tools.ts` (new) | The tool buttons and what a tap does with each |
| `web/src/ui.ts` | An optional set of tools. When there is one, it fills the action area and gets the taps. Chips, hand, log and effects stay |
| `render/renderer.ts`, `stereo/game.ts` | `hit()` takes an optional list of spots to match. Today it matches only highlighted ones, and highlighting every corner would fill the map with floating houses |
| `main.ts`, `stereo/main.ts` | With `?dev`, start dev mode instead of the menu |
| `i18n/en.json` | The texts, as everywhere |

**The stereo page needs no version of its own.** It copies the action area into both eyes and passes taps on to the same
`GameUI`, so tools placed there show up in both pictures.

Two things to expect:

- The illustrated desert has no free middle, so a number placed on it will lie over the ruins.
- Points on the chips count the buildings. The two awards don't follow the roads unless suggestion 7 is built.

## 7. Build order

Each step works on its own and can be looked at before the next.

1. `packages/dev` with its tests, and the test that guards its use. Nothing on screen yet.
2. `?dev` on the regular page: the scene, its own storage, colors, and placing and removing pieces.
3. Moving tiles and numbers.
4. The dice, random and picked.
5. The stereo page.
6. The suggestions that get picked, one at a time.

Before each push, check that a saved game is untouched after a visit to dev mode, and that `?dev` opens no connection.

## 8. Open questions

| # | Question | Suggested answer |
|---|---|---|
| 1 | Does a tile take its number along when it moves? | Yes. The Numbers tool can then move numbers alone |
| 2 | Is moving tiles only swapping within the island, or also changing its shape? | Swapping only. A new shape also means a new coast, harbors and sea, which is a job of its own |
| 3 | May dev mode be on the public page, unlisted? | Yes. It works on phones that way and can't touch a real game. The alternative is a build for the computer only |
| 4 | What should a 7 do? | Only show the dice. The raider gets its own tool |
| 5 | Which suggestions belong in the first version? | Undo, the raider, and hiding the panels |
| 6 | Should a scene be playable from there, with the rules back on? | Not at first. Pieces, bank and awards would have to be made consistent again |
