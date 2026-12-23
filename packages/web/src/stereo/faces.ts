/**
 * The illustrated look's rounded buttons, which stand out of the screen. Each copy gets a canvas over
 * the button: the face is painted flat, then moved sideways point by point according to the shape's
 * height, one way for each eye. The real button stays underneath and takes the presses.
 */
import { seeded } from './pair.ts';
import { EDGE, flatX, rounded, type Rise } from './rounded.ts';

/** A long word shrinks to fit this share of the width, so it stays off the curved ends. */
const LABEL_ROOM = 0.76;

/** Give a button back its ordinary look. */
export function undress(button: HTMLButtonElement) {
  button.querySelector(':scope > canvas.face')?.remove();
  button.classList.remove('dressed');
}

/**
 * Dress one button. `shift` is how far a fully raised point moves in this copy, in CSS pixels:
 * positive in one copy, negative in the other. `scale` is the pair's size against its usual one.
 */
export function dress(button: HTMLButtonElement, shift: number, scale: number) {
  undress(button);
  const width = button.offsetWidth, tall = button.offsetHeight;
  if (!width || !tall) return;
  // Colours are read before the class below takes the button's own look away.
  const style = getComputedStyle(button);
  const paint = {
    fill: style.backgroundColor, ink: style.color, edge: style.borderTopColor,
    accent: style.getPropertyValue('--accent').trim(), on: button.classList.contains('on'), primary: button.classList.contains('primary'),
    corner: parseFloat(style.borderTopLeftRadius) || 0,
    font: `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`, size: parseFloat(style.fontSize),
  };
  // Drawn finer than the screen, or moving points by fractions of a pixel smears the lettering.
  const ratio = Math.max(2, Math.min(window.devicePixelRatio || 1, 3));
  const canvas = document.createElement('canvas');
  canvas.className = 'face';
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(tall * ratio);
  Object.assign(canvas.style, { width: `${width}px`, height: `${tall}px`, left: `${-button.clientLeft}px`, top: `${-button.clientTop}px` });
  const label = button.textContent!.trim();
  button.classList.add('dressed');
  button.append(canvas);

  const c = canvas.getContext('2d', { willReadFrequently: true })!;
  c.scale(ratio, ratio);
  plate(c, width, tall, label, paint);
  write(c, width, tall, label, paint);
  warp(c, rounded(width, tall, EDGE * scale), width, ratio, shift);
}

/** One dot, half of them dark and half light, for every `area` square pixels of a face. */
const SPECKLE = { area: 18, dot: 1.2, dark: 'rgba(0,0,0,.22)', light: 'rgba(255,255,255,.55)' };
const BLUE_SPECKLE = { area: 16, dot: 1.4, dark: 'rgba(0,0,0,.45)', light: 'rgba(255,255,255,.8)' };

interface Paint { fill: string; ink: string; edge: string; accent: string; on: boolean; primary: boolean; corner: number; font: string; size: number }

/**
 * The face without its label: background and speckle. No shading, and the button's own corners:
 * it is round only in depth.
 */
function plate(c: CanvasRenderingContext2D, w: number, h: number, label: string, paint: Paint) {
  const corner = paint.corner;
  c.save();
  c.beginPath();
  c.roundRect(0.75, 0.75, w - 1.5, h - 1.5, corner);
  c.clip();
  c.fillStyle = paint.fill;
  c.fillRect(0, 0, w, h);
  // Something for the two eyes to match all over the face, or a plain colour looks flat. The blue
  // button needs it stronger to be seen at all.
  const speckle = paint.primary ? BLUE_SPECKLE : SPECKLE;
  const random = seeded([...label].reduce((n, ch) => n * 31 + ch.charCodeAt(0), 7));
  for (let i = 0; i < (w * h) / speckle.area; i++) {
    c.fillStyle = i % 2 ? speckle.dark : speckle.light;
    c.fillRect(random() * w, random() * h, speckle.dot, speckle.dot);
  }
  c.restore();
  c.beginPath();
  c.roundRect(0.75, 0.75, w - 1.5, h - 1.5, corner);
  c.strokeStyle = paint.on ? paint.accent : paint.edge;
  c.lineWidth = paint.on ? 3 : 1.25;
  if (paint.on || !paint.edge.endsWith(', 0)')) c.stroke();
}

function write(c: CanvasRenderingContext2D, w: number, h: number, label: string, paint: Paint) {
  c.font = paint.font;
  c.fillStyle = paint.ink;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const room = w * LABEL_ROOM - 2, wide = c.measureText(label).width;
  if (wide > room) c.font = paint.font.replace(`${paint.size}px`, `${paint.size * Math.max(0.82, room / wide)}px`);
  c.fillText(label, w / 2, h / 2 + paint.size * 0.05, w - 4);
}

/** Move every point of the flat face sideways by its height. Rows stay rows: eyes only differ in x. */
function warp(c: CanvasRenderingContext2D, rise: Rise, width: number, ratio: number, shift: number) {
  const { width: W, height: H } = c.canvas;
  const flat = c.getImageData(0, 0, W, H);
  const out = c.createImageData(W, H);
  const from = flat.data, to = out.data;
  for (let row = 0; row < H; row++) {
    const v = (row + 0.5) / H;
    for (let col = 0; col < W; col++) {
      const x = flatX(rise, (col + 0.5) / ratio, v, width, shift) * ratio - 0.5;
      if (x < -1 || x > W) continue;
      const a = Math.floor(x), part = x - a;
      const at = (row * W + col) * 4;
      // Blend the two nearest points, weighted by how opaque each is.
      const left = a >= 0 ? (row * W + a) * 4 : -1, right = a + 1 < W ? (row * W + a + 1) * 4 : -1;
      const la = left < 0 ? 0 : from[left + 3]! * (1 - part), ra = right < 0 ? 0 : from[right + 3]! * part;
      const alpha = la + ra;
      if (!alpha) continue;
      for (let k = 0; k < 3; k++) to[at + k] = ((left < 0 ? 0 : from[left + k]! * la) + (right < 0 ? 0 : from[right + k]! * ra)) / alpha;
      to[at + 3] = alpha;
    }
  }
  c.putImageData(out, 0, 0);
}

/** How far out the face is at a point of a dressed button, as a share of the full shift. */
export function depthAt(button: HTMLElement, x: number, y: number, scale: number): number {
  const width = button.offsetWidth, tall = button.offsetHeight;
  return rounded(width, tall, EDGE * scale)(Math.min(1, Math.max(0, x / width)), Math.min(1, Math.max(0, y / tall)));
}
