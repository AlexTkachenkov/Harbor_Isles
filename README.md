# Harbor Isles

A browser settlement-and-trade board game for 2 to 4 players. Own name, art and texts.

## Layout

| Path | What it holds |
|---|---|
| `packages/engine` | The rules. Pure TypeScript, no screen, no network. |
| `packages/web` | The browser game. `src/effects.ts` maps every rule event to its animation and log line; `src/render/art.ts` holds the art; `src/i18n` the texts. |
| `docs/RULES.md` | The rules the engine follows. |

## Develop

Needs Node 22.18 or newer.

```sh
npm install
npm test            # engine tests
npm run typecheck
npm run build       # one self-contained page: packages/web/dist/index.html
```
