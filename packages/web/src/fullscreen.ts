/**
 * The "Full screen" button, the same in the regular display and in stereo. It hides the browser's own bars, which
 * take most of the height of a phone held sideways. Buttons only carry `data-full`: one listener on the page presses
 * them, and every one of them follows what the screen really does, as the phone's back gesture leaves full screen too.
 */
import { t } from './i18n/index.ts';

const on = () => Boolean(document.fullscreenElement);
const label = () => t(on() ? 'full.exit' : 'full.enter');
/** Four corners pointing out, or in once the screen is full. Drawn here, since not every phone's font has the sign. */
const icon = () => `<svg class="icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${
  on() ? 'M8 3v5H3M12 3v5h5M8 17v-5H3M12 17v-5h5' : 'M3 8V3h5M17 8V3h-5M3 12v5h5M17 12v5h-5'}"/></svg>`;
const face = (kind: string) => (kind === 'icon' ? icon() : `${icon()} ${label()}`);

/** The button's markup: with its words, or only the icon. Nothing where the browser can't show a page in full screen. */
export const fullButton = (kind: 'words' | 'icon' = 'words') => (document.fullscreenEnabled
  ? `<button type="button" class="full full-${kind}" data-full="${kind}" aria-label="${label()}" title="${label()}">${face(kind)}</button>` : '');

async function toggle() {
  try {
    if (on()) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
  } catch { /* the browser said no, so the page stays as it is */ }
}

/** Bring every button on the page in line with the screen. */
export function showFullScreen() {
  for (const button of document.querySelectorAll<HTMLElement>('[data-full]')) {
    button.innerHTML = face(button.dataset.full!);
    button.setAttribute('aria-label', label());
    button.title = label();
  }
}

/** Call once. */
export function startFullScreen() {
  document.addEventListener('click', (e) => {
    if ((e.target as Element).closest('[data-full]')) void toggle();
  });
  document.addEventListener('fullscreenchange', showFullScreen);
}
