/** The "Move to another device" window in a game, on both pages: a QR code and a code to type, good for one device. */
import { t } from '../i18n/index.ts';
import { qrSvg } from '../stereo/qr.ts';
import type { MoveOffer, Moving, OnlineBackend } from './backend.ts';

export interface Mover {
  /** Whether the game on screen can move. */
  ready(): boolean;
  open(): void;
  close(): void;
  body(): string;
}

export function createMover(page: {
  backend(): OnlineBackend | null;
  what(): Moving | null;
  /** The address that opens the regular page with this code filled in. */
  link(code: string): string;
  errorText(code: string): string;
  /** Draw the window again. */
  refresh(): void;
  /** The game went to the other device. */
  done(moved: Moving): void;
}): Mover {
  let offer: MoveOffer | null = null;
  let error = '';
  /** Counts the times the window was opened, so a late answer to an earlier one is dropped. */
  let turn = 0;
  let on = false;

  const close = () => {
    if (!on) return;
    on = false;
    turn++;
    offer?.close();
    offer = null;
  };
  return {
    ready() {
      const move = page.backend()?.move;
      const what = page.what();
      return Boolean(move && what && (move.saves || 'room' in what));
    },
    open() {
      const move = page.backend()?.move;
      close();
      const moving = page.what();
      if (!move || !moving) return;
      on = true;
      error = '';
      const mine = turn;
      const failed = (code: string) => {
        if (mine !== turn) return;
        offer = null;
        error = page.errorText(code);
        page.refresh();
      };
      move.offer(() => page.what() ?? moving, {
        done() {
          if (mine !== turn) return;
          // The offer closes itself once the other device has read it.
          offer = null;
          on = false;
          turn++;
          page.done(moving);
        },
        failed,
      }).then((made) => {
        if (mine !== turn) return made.close();
        offer = made;
        page.refresh();
      }, (e: Error) => failed(e.message));
    },
    close,
    body() {
      if (error) return `<p class="note">${error}</p>`;
      if (!offer) return `<p class="note">${t('move.wait')}</p>`;
      return `<div class="move-qr">${qrSvg(page.link(offer.code), t('move.qr'))}</div>
        <h1 class="code">${offer.code}</h1><p class="note">${t('move.how')}</p>`;
    },
  };
}
