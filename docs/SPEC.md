# Harbor Isles: rolling specification

Version 0.5, 24 Dec 2026. What the game is meant to be, what exists, and what is still open. It describes `main`; update it
in the same commit as a change that makes it wrong. This file replaces the earlier document outside the repository.

Related: `RULES.md` (the rules the engine follows), `KNOWN-BUGS.md`, `POSSIBLE-FEATURES.md`, the main `README.md` (setup, hosting,
settings, art status) and `CLAUDE.md` (how the code fits together, for new sessions). "Harbor Isles" is a working name.

## 1. Goal and scope

A browser settlement-and-trade board game, played on one device or online.

- 2 to 4 players now, more later with expansions.
- For friends and for strangers.
- Everything stays free, for players and to run.
- Runs in the browser on phones and computers. Nothing to download.
- English for now. Every text on screen is in `packages/web/src/i18n/en.json`, so languages can be added.
- The rules are fully separate from the visuals, so each can change on its own.
- Online games are joined with a short code or a link; there are no accounts.
- Own name, art and texts. It uses none of the original game's artwork or rulebook wording.

Not in this version: expansions, accounts, public matchmaking, native apps.

## 2. What exists

| Part | State |
|---|---|
| Base game rules | Complete, with tests. Expansions are not started |
| Pass-and-play on one device | Works. Hands can be hidden while the device is passed on |
| Solo against AI | Works, with 1 to 3 AI opponents. Easy, Medium and Hard can be picked, but all three play the same for now |
| Online through Firebase | Works on GitHub Pages, in both displays |
| Online through a self-hosted server | Works, in both displays. Linking two phones needs GitHub Pages |
| Regular display | The board seen at a slight tilt, in a Simple or an Illustrated look |
| Stereo display | The same game on the same page in side-by-side 3D. Settings switch between the two at any time, also in the middle of a game |
| Two phones as one 3D screen | Works, stereo display: each phone shows one eye, linked by a QR code or a typed code |
| Zooming the board | Both displays, up to eight times: buttons, wheel, two fingers or keys, and dragging to move around |
| Full screen | A button in the menu and during a game, in both displays, that hides the browser's bars. Missing where the browser can't do it, as on iPhones |
| Settings | Display, graphics, animations, appearance and mouse pointer, kept on each device |

The AI plays all of its own turn, trades with the bank, and accepts or declines offers. It does not make offers or
counteroffers.

A game on one device is saved in that browser and can be resumed. Changing the display goes
on with the game on screen, or the online seat, just as it was. Only one tab plays it at a time. It does not move to another browser or device.

## 3. Layers

| Layer | Responsibility | Uses |
|---|---|---|
| `packages/engine` | Rules, state, validation, and the types of actions, events and views | nothing |
| `packages/ai` | Computer opponents. They get the same limited view a player gets | engine |
| `packages/server` | Self-hosted referee: rooms, seats, saving | engine |
| `packages/web` | Screen, input, animation, and the ways to play (one device, server, Firebase) | engine, ai |

The engine has no screen, no network, no timers and no randomness from outside. It runs in plain Node tests.

## 4. Engine

### 4.1 Core

`apply(state, action)` is the only way a game changes. It returns `{ ok: true, state, events }` or `{ ok: false, error }`
and never modifies the state it was given.

- **state**: plain JSON that fully describes one game.
- **action**: what a player wants to do.
- **events**: what happened, for the animations and the log.

Helpers:

- `legalActions(state, player)`: the moves open to a player, so the screen can highlight spots without knowing any rule.
  Discards, trade offers and counteroffers have too many forms to list and are left out.
- `viewFor(state, player)`: the state without what that player must not see (other hands and cards, the order of the deck,
  the random generator). Once somebody has won, every hand is shown.
- `eventsFor(events, player)`: the events without hidden details (which card was bought, which resource was stolen).

Randomness comes from a generator inside the state, so a game on one device or in a test can be replayed from its seed and
its actions. Online, the referee puts fresh randomness into the generator before every action, so nothing seen so far
predicts the next roll.

### 4.2 State

- `config`: number of players, points needed to win
- `board`: hexes, corners (`vertices`), `edges`, `harbors`
- `raider`, `buildings` (by corner), `trails` (by edge)
- `players`: resources, cards, cards bought this turn, Guards played, pieces left
- `bank` and `deck`
- `turn`: player, turn number, phase, dice, whether a card was played
- what is pending: setup step, free trails, discards still due, possible victims, the open trade offer
- `awards`: Longest Trail, Strongest Guard
- `rng` and `winner`

### 4.3 Board

Hexes use axial coordinates (q, r). Corners and edges have fixed ids and know their neighbours. The board is made from a
scenario (`BASE_SCENARIO` in `data.ts`: size, terrain, number tokens, harbors), so a bigger map is mostly new data.

### 4.4 Phases

1. `setupSettlement` and `setupTrail`, in snake order: first to last player, then last to first.
2. `preRoll`: roll, or play a card first.
3. `discard`: on a 7, every player with more than 7 resources.
4. `moveRaider`, then `steal` if there is a choice of victim.
5. `main`: trade, build, buy, play a card, end the turn.
6. `trailBuilding`: while placing the free trails of Trailblazing. Play then returns to where the card was played.
7. `gameOver`.

### 4.5 Actions

`rollDice`, `placeSettlement`, `placeTrail`, `upgradeToCity`, `buyCard`, `playGuard`, `playTrailblazing`, `playWindfall`,
`playCorner`, `discard`, `moveRaider`, `steal`, `bankTrade`, `offerTrade`, `respondTrade`, `confirmTrade`, `cancelTrade`,
`endTurn`.

### 4.6 Rules as data

Costs, piece limits, the bank, the deck, award sizes, the hand limit and the points to win are tables and constants in
`packages/engine/src/data.ts`. Their values are in `RULES.md`, sections R1, R2, R6 and R11 to R13.

### 4.7 Ready for expansions

The number of players is a setting of each game (the engine accepts 2 to 4), and resources, pieces, costs and cards are
data. The plan is for an expansion to be a module that adds data, actions, phases and scoring through fixed hooks. Those
hooks do not exist yet.

## 5. Online play

The host enters a nickname and creates a game, which gives a 6-character code and a link. Up to three others open the link,
or type the code, and choose a nickname. The host starts the game with 2 to 4 players. Nobody can join after that.

Until the start, everyone in the room can change their own name and pick any of the four colors that nobody else has; the
others see it at once. A newcomer gets the usual color of the seat, or the first free one if that is taken. The referee
hands the colors out, so when two players want the same one, the first gets it and the other is told. With four players
every color is in use, so none can be swapped. Name and color are fixed once the game starts, and a reload keeps them.

Players send actions; only the referee changes the game, and each player receives only their own view. There are two referees:

| | Firebase | Self-hosted server |
|---|---|---|
| Used | Wherever no game server serves the page, such as GitHub Pages | When the page comes from the server in `packages/server` |
| Referee | The host's browser | The server |
| Hidden hands | Hidden from the other players, but a host who knows how could look | Hidden from every player |
| If the host leaves | The game ends for everyone. While the host's page is closed or asleep, no move goes through | The others keep their seats, and the game waits when it is the host's move |
| Who a player is | A guest (Firebase anonymous sign-in) | A random token for the seat |

**Chat, in beta.** The page at `/beta_chat/` is the same game with a chat for online games; the regular game has none. The
players write to everyone or whisper to one player, from a line above the log: beside the board in a wide window, and
behind the "Log" button on a phone and in stereo, where the button counts what is new. The referee passes each message
only to those who may read it.

- The two are kept apart. The beta has its own saved game, online seat, settings and guest sign-in in the browser. The codes of
  its online games and linked phones start with O, a letter that the regular game's codes never have, so each refuses
  the other's codes and says why. Links and QR codes made in the beta open the beta.
- A message is one line of up to 200 characters, always shown as plain text, never as markup or a link. A player can send
  five in ten seconds, and the game keeps the last 50, so a reload brings them back.
- Whispers between two guests pass through the host's browser, so a host who knows how could read them. The page says so
  while one is being written.
- Only on Firebase for now. The self-hosted server doesn't serve the beta.

- Reloading the page keeps the seat. Closing the tab gives it up.
- `database.rules.json` decides who may read and write what in Firebase. The rules have to be published by hand in the
  Firebase console when that file changes.
- Two linked phones use a Firebase room as well, through the same rules.
- A pinch with a finger on each of two linked phones: the second phone tells the first where its finger is, and the first
  zooms for both, so the two pictures end alike. It takes the phones to lie side by side, about a centimetre apart.
- There is no turn timer, and nobody takes over for a player who is gone: the game waits.

Planned: Google sign-in, with playing as a guest still possible. Seats belong to the Firebase user id, and sign-in has its
own small file (`online/auth.ts`), so that a guest can later link an account and keep the same seat.

## 6. Hosting

GitHub Pages is the public address. Every push to `main` is tested, built and published there. Hosting everything on one
machine stays supported; README, "Host it", has the steps and the limits.

## 7. Visuals

- A canvas board seen through one camera. Two looks: **Simple** (flat pictures) and **Illustrated** (3D models, the default).
- In both looks the resources, buildings and moves are the same; only the drawing differs.
- README has the state of each model and the list of models to revise. Approved drafts are in `docs/drafts/`.
- What a player receives shows as a "+2" beside that resource in their hand for five seconds, with or without animations
  (`receipts.ts`). When a device is passed on, it waits until that player sees their hand.
- When your own turn starts, a "Your turn!" tab drops in from the top of the board, again if you were in another tab. A thin frame round the board,
  a tinted prompt and the tab's title stay for the whole turn, also with animations off. A screen that several players
  share keeps the short banner with the name.
- Every rule event has an animation and a log line, in `packages/web/src/effects.ts`. The build fails if one is missing.
- The line above the hand keeps what you got and lost since your last turn: rolls, robberies, trades, discards and cards. It is
  the newest first, names the raider's owner and what was taken, empties when your turn ends, stays when the display changes, and
  like the log starts empty after a reload. What you paid to build isn't in it.

## 8. Next

- Harder AI, so that the three levels differ.
- New models for the floating houses and possibly the dice (README, "Models to revise").
- The bugs in `KNOWN-BUGS.md`, and what gets picked from `POSSIBLE-FEATURES.md`.
- Google sign-in.
- Expansions.

## 9. Open questions

1. Is it fine for good that a Firebase host could look at other hands? It is how online play on GitHub Pages works now.
2. Is a turn timer wanted, and what should happen when a player is gone for long?
3. Is a shared big screen wanted, with phones as the hands?
4. Which expansion comes first?
5. What is the final name?

## 10. Decisions

| Date | Decision |
|---|---|
| 23 Dec 2026 | Browser game for up to 4 players, rules separate from visuals, join by code, Firebase |
| 23 Dec 2026 | Strangers too; everything free; phones and computers; English first, ready for other languages; code on GitHub |
| 23 Dec 2026 | Firebase and a self-hosted server both stay. GitHub Pages is the public address for now |
| 23 Dec 2026 | Pass-and-play stays beside solo and online play |
| 24 Dec 2026 | The raider is the hooded thief with a lantern |
| 24 Dec 2026 | The specification and the rules are kept as text files in this repository |
| 24 Dec 2026 | The regular and the stereo edition share one saved game, and there is never a second one |
| 24 Dec 2026 | The regular edition zooms like the stereo one |
| 24 Dec 2026 | The regular and the stereo page become one page, with the display as a setting |
| 25 Dec 2026 | Stereo on a phone held sideways: the game's buttons go to the right of the pair, the display's buttons behind a burger |
| 25 Dec 2026 | The same layout: the game's buttons go back into both copies, to be 3D, in a drawer that leaves the board the room when closed |
| 29 Dec 2026 | Chat and whispers start as a beta at `/beta_chat/`, with game saves and online rooms of its own |
