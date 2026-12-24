# Possible features

Ideas and wishes for later. Being here doesn't mean that something is decided or started. When one is built, remove it here and
describe it in `SPEC.md` (and `RULES.md` if the rules change) in the same commit. Bugs are in `KNOWN-BUGS.md`, and art to
remodel is in the main `README.md`, "Models to revise".

## Asked for by the owner (2026-12-24)

**Lobby and devices**

- A button in the stereo version that switches to the regular display, and keeps the game going.
- Move to another device in the middle of a game, for example from the computer to the phone. To think about: online, the
  host's browser is the referee, so moving the host is harder than moving a guest.

**Trading**

- Offer several trades at the same time.
- Make several counter-offers to one offer. Today a new answer replaces the one before.

Both change the rules engine, which holds one open offer and one answer from each player.

**Seeing what happened**

- A very clear animation when your turn starts.
- When the raider robs you, show what it took.
- When you receive resources, show what you got.
- Keep this information on the screen instead of letting it disappear after a moment.

**Talking**

- A chat in the log, for messages to everyone and whispers to one player. To think about: it needs new Firebase rules, and a
  whisper must reach only its reader. Names and messages are free text from strangers, so they must be escaped and limited.

**Making the game**

- A dev mode for working on the visuals: see the game and the map with full control over them. Place any building in any
  color, move tiles and numbers around, roll the dice whenever. Drafted in `DEV-MODE.md`, with questions still open.
