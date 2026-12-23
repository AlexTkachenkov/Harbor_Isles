/**
 * The illustrated look's buttons in the stereo pair: white (or blue) dotted faces that rise just a
 * little out of a dotted background. Each copy gets a canvas over the button: the face is painted
 * flat, then moved sideways point by point according to the shape's height, one way for each eye.
 * The real button stays underneath and takes the presses.
 */
import { seeded } from './pair.ts';
import { EDGE, flatX, rounded, type Rise } from './rounded.ts';

/** A long word shrinks to fit this share of the width, so it stays off the curved ends. */
const LABEL_ROOM = 0.8;

/** Grainy colours: a face and the two shades of dot on it, `share` of them the first. */
interface Grain { fill: string; dots: [string, string]; share: number; step: number }
const WHITE: Grain = { fill: '#ffffff', dots: ['#a9adb4', '#ffffff'], share: 0.68, step: 4 };
const BLUE: Grain = { fill: '#1d6f8f', dots: ['#11485f', '#5c9ab4'], share: 0.5, step: 5 };
/** A face can't be seen through, so a button that can't be pressed is paler, not fainter. */
const BLUE_OFF: Grain = { fill: '#8db5c5', dots: ['#76a3b6', '#adcdd9'], share: 0.5, step: 5 };
const INK = '#23313c', INK_OFF = '#9aa3aa', EDGE_LINE = '#c9ccd1';
const DOT = 1.05;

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
  // Read before the class below takes the button's own look away.
  const style = getComputedStyle(button);
  const look = {
    primary: button.classList.contains('primary'), off: button.disabled, on: button.classList.contains('on'),
    accent: style.getPropertyValue('--accent').trim(), corner: parseFloat(style.borderTopLeftRadius) || 0,
    font: `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`, size: parseFloat(style.fontSize),
  };
  const grain = !look.primary ? WHITE : look.off ? BLUE_OFF : BLUE;
  // Drawn finer than the screen, or moving points by fractions of a pixel smears the lettering.
  const ratio = fineness();
  const canvas = surface(width, tall, ratio);
  canvas.className = 'face';
  Object.assign(canvas.style, { width: `${width}px`, height: `${tall}px`, left: `${-button.clientLeft}px`, top: `${-button.clientTop}px` });
  const label = button.textContent!.trim();

  const flat = surface(width, tall, ratio);
  const c = flat.getContext('2d', { willReadFrequently: true })!;
  c.scale(ratio, ratio);
  paint(c, width, tall, label, grain, look);
  warp(c, rounded(width, tall, EDGE * scale), width, ratio, shift);

  // The plain face goes underneath, so nothing shows through where the warped one moved away.
  const out = canvas.getContext('2d')!;
  out.scale(ratio, ratio);
  out.beginPath();
  out.roundRect(0, 0, width, tall, look.corner);
  out.fillStyle = grain.fill;
  out.fill();
  out.drawImage(flat, 0, 0, width, tall);
  button.classList.add('dressed');
  button.append(canvas);
}

const fineness = () => Math.max(2, Math.min(window.devicePixelRatio || 1, 3));
function surface(width: number, height: number, ratio: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  return canvas;
}

/**
 * Soft dots on a loose grid, every other row set half a step over. With `wrap`, a dot near one side
 * is repeated past the other, so that the picture can be tiled.
 */
function dots(c: CanvasRenderingContext2D, w: number, h: number, seed: number, step: number, colours: [string, string], share: number, wrap = false) {
  const random = seeded(seed);
  for (let y = 2, row = 0; y < h; y += step * 0.9, row++) {
    for (let x = 2 + (row % 2) * step / 2; x < w; x += step) {
      c.fillStyle = colours[random() < share ? 0 : 1];
      const px = x + (random() - 0.5) * step * 0.5, py = y + (random() - 0.5) * step * 0.5;
      for (const dx of wrap ? [-w, 0, w] : [0]) {
        for (const dy of wrap ? [-h, 0, h] : [0]) {
          c.beginPath();
          c.arc(px + dx, py + dy, DOT, 0, 7);
          c.fill();
        }
      }
    }
  }
}

interface Look { primary: boolean; off: boolean; on: boolean; accent: string; corner: number; font: string; size: number }

/** The flat face with its label. No shading: it is round only in depth. */
function paint(c: CanvasRenderingContext2D, w: number, h: number, label: string, grain: Grain, look: Look) {
  c.save();
  c.beginPath();
  c.roundRect(0, 0, w, h, look.corner);
  c.clip();
  c.fillStyle = grain.fill;
  c.fillRect(0, 0, w, h);
  dots(c, w, h, [...label].reduce((n, ch) => n * 31 + ch.charCodeAt(0), 7), grain.step, grain.dots, grain.share);
  c.restore();
  if (!look.primary || look.on) {
    c.beginPath();
    c.roundRect(0.75, 0.75, w - 1.5, h - 1.5, look.corner);
    c.strokeStyle = look.on ? look.accent : EDGE_LINE;
    c.lineWidth = look.on ? 3 : 1.25;
    c.stroke();
  }
  c.font = look.font;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const room = w * LABEL_ROOM - 2, wide = c.measureText(label).width;
  if (wide > room) c.font = look.font.replace(`${look.size}px`, `${look.size * Math.max(0.82, room / wide)}px`);
  const y = h / 2 + look.size * 0.05;
  // A plain rim around the letters keeps the dots off them.
  c.lineJoin = 'round';
  c.lineWidth = 3.5;
  c.strokeStyle = grain.fill;
  c.strokeText(label, w / 2, y, w - 4);
  c.fillStyle = look.primary ? '#ffffff' : look.off ? INK_OFF : INK;
  c.fillText(label, w / 2, y, w - 4);
}

/** The dotted ground the buttons stand on, as a picture that tiles. The same for both copies. */
export function ground(dark: boolean): { image: string; width: number; height: number } {
  const step = 5, width = step * 40, height = step * 0.9 * 20;
  const ratio = fineness();
  const canvas = surface(width, height, ratio);
  const c = canvas.getContext('2d')!;
  c.scale(ratio, ratio);
  dots(c, width, height, 99, step, dark ? ['#071722', '#24404f'] : ['#aecbd8', '#fdffff'], 0.5, true);
  return { image: `url(${canvas.toDataURL()})`, width, height };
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
