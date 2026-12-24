# Known bugs

Not fixed yet, visual and other. The numbers of fixed ones are not used again. "Where to look" comes from reading the code
and is a starting point, not a confirmed cause. File names are in `packages/web/src/`. When one is fixed, remove it here
in the same commit. Ideas and new features are in `POSSIBLE-FEATURES.md`.

## Reported by the owner (2026-12-24)

11. **The message that you can't afford a trade is hidden behind the offer.** Answering "Accept" without the resources shows
    a short message under the offer's own panel. Wanted: "Accept" is greyed out when you don't have what is asked. Where to
    look: `tradeBody()` in `ui.ts`, where the reply buttons are never disabled. The panel (`#modal`) lies over messages.
