# Known bugs

Not fixed yet, visual and other. The numbers of fixed ones are not used again. "Where to look" comes from reading the code
and is a starting point, not a confirmed cause. File names are in `packages/web/src/`. When one is fixed, remove it here
in the same commit. Ideas and new features are in `POSSIBLE-FEATURES.md`.

## Reported by the owner (2026-12-24)

10. **In stereo, the number floats too far above its coin.** It should lie on the wood, or just about. Where to look:
    `coin()` in `render/renderer.ts`. The coin's top, with its number and pips, is put at `DEPTH.token` (0.18) over a tile
    at `DEPTH.tile` (0.1), while the coin itself is only `COIN_TOP` (0.034) high.
11. **The message that you can't afford a trade is hidden behind the offer.** Answering "Accept" without the resources shows
    a short message under the offer's own panel. Wanted: "Accept" is greyed out when you don't have what is asked. Where to
    look: `tradeBody()` in `ui.ts`, where the reply buttons are never disabled. The panel (`#modal`) lies over messages.
12. **A road covers the windmill in front of it.** Seen on a built road after that was fixed the same day. A
    built road is drawn right on `main` in a test picture, so the page may have been an older one: check again on a fresh
    page. Roads still being chosen do float over the mill (`spots()` in `render/renderer.ts` paints them last).
13. **An invite link made in stereo opens the stereo page.** Whoever gets it should land on the regular page. Where to look:
    `copyLink` in `stereo/main.ts` uses its own address with `?join=CODE`; the regular page reads `#CODE` (`joinLink` in
    `main.ts`). The link that joins two phones on one seat (`stereo/duo.ts`) must keep opening stereo.
14. **A Landmark card's point must stay secret from the other players.** To check in a real online game. In the code the
    others get neither the card nor its point: `viewFor` and `eventsFor` in the engine remove it, and the player list shows
    `publicPoints` for everyone but you. All hands are shown once somebody has won.
