/**
 * The resource icons, as page markup and as pictures for the board's canvas: the drawings in
 * art/icons, or emoji with the simple visuals.
 */
import type { Resource } from '../../../engine/src/index.ts';
import clay from '../../art/icons/clay.svg';
import grain from '../../art/icons/grain.svg';
import ore from '../../art/icons/ore.svg';
import timber from '../../art/icons/timber.svg';
import wool from '../../art/icons/wool.svg';
import { t } from '../i18n/index.ts';
import { illustrated } from '../visuals.ts';

const FILES: Record<Resource, string> = { timber, clay, wool, grain, ore };
export const RESOURCE_EMOJI: Record<Resource, string> = { timber: '🪵', clay: '🧱', wool: '🐑', grain: '🌾', ore: '🪨' };
const drawing = (r: Resource) => FILES[r].replace(/^\s*<svg[^>]*>|<\/svg>\s*$/g, '');

/** Markup for the page. Sized by .icon in style.css, in step with the text around it. */
export const resourceIcon = (r: Resource) => !illustrated() ? RESOURCE_EMOJI[r] :
  `<svg class="icon" viewBox="0 0 64 64" role="img" aria-label="${t(`res.${r}`)}">${drawing(r)}</svg>`;

const images = new Map<Resource, HTMLImageElement>();
/** For canvases. It loads a moment later, so check `complete` before drawing it. */
export function resourceImage(r: Resource): HTMLImageElement {
  let image = images.get(r);
  if (!image) {
    image = new Image();
    // Firefox only draws an SVG on a canvas if it states its size.
    image.src = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">${drawing(r)}</svg>`)}`;
    images.set(r, image);
  }
  return image;
}
