import { t } from '../i18n/index.ts';
import type { GameState } from '../../../engine/src/index.ts';
import type { Saved } from './local.ts';

/**
 * The game saved in this browser. The regular and the stereo page are on the same site, so they share it:
 * a game started on one is resumed on the other.
 *
 * Only one tab plays the saved game at a time. Every save carries the mark of the tab that wrote it, and
 * starting or resuming a game puts a new mark on it. A tab that finds another mark has lost the game to that
 * tab: it saves nothing more and goes back to its menu, so a game never splits in two.
 */
const KEY = 'harbor-isles.game.v1';
/** Where the stereo page kept its own game until 2026-12-24. Now holds a second game, if there were two. */
const SECOND = 'harbor-isles.stereo.game.v1';

type Stored = Saved & { tab?: string };
/** Keeps a game's latest state. False when another tab has taken the game over: nothing was saved. */
export type Save = (saved: Saved) => boolean;
export interface SavesEvents {
  /** The game this tab was playing now belongs to another tab. */
  taken(): void;
  /** Another tab saved something, so what can be resumed may differ. */
  changed(): void;
}

const mark = () => crypto.getRandomValues(new Uint32Array(2)).join('-');
const unfinished = (saved: Stored | null) => (saved?.state?.version === 1 && saved.state.winner === null ? saved : null);

/** `storage` is a function because merely reading `localStorage` can throw. */
export function createSaves(events: SavesEvents, storage: () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> = () => localStorage) {
  /** This tab's mark on the game it is playing. */
  let mine: string | null = null;
  /** The last game this page saved, for `latest`. */
  let latest: Saved | null = null;
  /** The game when the browser refuses to keep it (private browsing, no room). */
  let unkept: Saved | null = null;

  function read(key: string): Stored | null {
    try { return JSON.parse(storage().getItem(key) ?? 'null') as Stored | null; } catch { return null; }
  }
  function lost(): boolean {
    if (!mine || unkept) return false;
    const stored = read(KEY);
    return stored !== null && stored.tab !== mine;
  }
  function yieldGame() {
    mine = null;
    events.taken();
  }

  /** The games to resume, the shared one first. There are two only if both pages had one before they shared. */
  function games(): Saved[] {
    const first = unfinished(unkept ?? read(KEY));
    const second = unfinished(read(SECOND));
    if (first || !second) return [first, second].filter((saved) => saved !== null);
    if (!unkept) {
      try {
        storage().setItem(KEY, JSON.stringify(second));
        storage().removeItem(SECOND);
      } catch { /* it stays where it is */ }
    }
    return [second];
  }

  return {
    games,
    /** Take a game from `games()` to play. The other one, if any, stays saved as the second. */
    pick(index: number): Saved | null {
      const list = games();
      if (index === 1 && list[1]) {
        try {
          storage().setItem(SECOND, JSON.stringify(list[0]));
          unkept = null;
        } catch { return null; }
      }
      return list[index] ?? null;
    },
    /** How a new session keeps its game. Its first save claims the shared place for this tab. */
    open(): Save {
      const tab = mark();
      let claimed = false;
      return (saved) => {
        if (claimed && mine !== tab) return false;
        if (claimed && lost()) { yieldGame(); return false; }
        claimed = true;
        mine = tab;
        latest = saved;
        try {
          storage().setItem(KEY, JSON.stringify({ ...saved, tab }));
          unkept = null;
        } catch { unkept = saved; }
        // Nobody can take a finished game over, so its last screen stays.
        if (saved.state.winner !== null) mine = null;
        return true;
      };
    },
    /** This tab is back at its menu. */
    release() { mine = null; },
    /** Another tab saved, or this page came back on screen: see whether the game is still this tab's. */
    look() {
      if (lost()) yieldGame();
      else events.changed();
    },
    latest: () => latest,
  };
}
export type Saves = ReturnType<typeof createSaves>;

/** How far a game is, in words. */
export const progress = (s: GameState) =>
  (s.turn.number ? t('info.round', { n: Math.ceil(s.turn.number / s.config.players) }) : t('info.setup'));
/** The menu's resume buttons, one for each of `games()`. */
export const resumeLabels = (games: Saved[]) =>
  games.map((g) => (games.length > 1 ? `${t('stereo.resume')}: ${progress(g.state)}` : t('stereo.resume')));

/** The saves of this page, kept up to date with other tabs. */
export function pageSaves(events: SavesEvents): Saves {
  const saves = createSaves(events);
  window.addEventListener('storage', (e) => { if (e.key === KEY || e.key === SECOND || e.key === null) saves.look(); });
  // "Back" can bring a page back exactly as it was left, after the game went on elsewhere.
  window.addEventListener('pageshow', (e) => { if (e.persisted) saves.look(); });
  return saves;
}
