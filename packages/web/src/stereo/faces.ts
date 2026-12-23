/**
 * Draws the game's buttons with a shape that stands out of the screen. Each copy gets a canvas over
 * the button: the face is painted flat, then moved sideways point by point according to the shape's
 * height, one way for each eye. The real button stays underneath and takes the presses.
 */
import { BEVEL, flatX, height, type Design } from './designs.ts';
import { seeded } from './pair.ts';

/**
 * Dress (or undress) one button. `shift` is how far a fully raised point moves in this copy, in CSS
 * pixels: positive in one copy, negative in the other.
 */
export function dress(button: HTMLButtonElement, design: Design, shift: number) {
  button.querySelector(':scope > canvas.face')?.remove();
  button.classList.remove('dressed');
  delete button.dataset.face;
  if (design === 'current') return;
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
  button.dataset.face = design;
  button.append(canvas);

  const c = canvas.getContext('2d', { willReadFrequently: true })!;
  c.scale(ratio, ratio);
  plate(c, width, tall, design, label, paint);
  if (design !== 'floating') {
    write(c, width, tall, label, paint, 0);
    warp(c, design, width, ratio, shift);
  } else {
    // A shadow left on the plate, and the label hovering above it.
    write(c, width, tall, label, { ...paint, ink: 'rgba(0,0,0,.3)' }, 0, 3);
    write(c, width, tall, label, paint, shift, -1);
  }
}

/** One dot, half of them dark and half light, for every `area` square pixels of a face. */
const PLAIN_SPECKLE = { area: 55, dot: 1, dark: 'rgba(0,0,0,.12)', light: 'rgba(255,255,255,.2)' };
const ROUNDED_SPECKLE = { area: 18, dot: 1.2, dark: 'rgba(0,0,0,.22)', light: 'rgba(255,255,255,.55)' };
const BLUE_SPECKLE = { area: 16, dot: 1.4, dark: 'rgba(0,0,0,.45)', light: 'rgba(255,255,255,.8)' };

interface Paint { fill: string; ink: string; edge: string; accent: string; on: boolean; primary: boolean; corner: number; font: string; size: number }

/**
 * The face without its label: background, shading for the shapes that have it, and speckle. The
 * rounded one has no shading and keeps the button's own corners: it is round only in depth.
 */
function plate(c: CanvasRenderingContext2D, w: number, h: number, design: Design, label: string, paint: Paint) {
  const corner = design === 'trapezoid' ? 3 : paint.corner;
  c.save();
  c.beginPath();
  c.roundRect(0.75, 0.75, w - 1.5, h - 1.5, corner);
  c.clip();
  c.fillStyle = paint.fill;
  c.fillRect(0, 0, w, h);
  if (design === 'dish') {
    // Lit from above, a dish is dark at the top and bright at the bottom.
    const light = c.createLinearGradient(0, 0, 0, h);
    light.addColorStop(0, 'rgba(0,0,0,.3)');
    light.addColorStop(0.5, 'rgba(128,128,128,0)');
    light.addColorStop(1, 'rgba(255,255,255,.3)');
    c.fillStyle = light;
    c.fillRect(0, 0, w, h);
  }
  if (design === 'trapezoid') {
    const x = w * BEVEL.x, y = h * BEVEL.y;
    const side = (fill: string, points: number[]) => {
      c.beginPath();
      c.moveTo(points[0]!, points[1]!);
      for (let i = 2; i < points.length; i += 2) c.lineTo(points[i]!, points[i + 1]!);
      c.fillStyle = fill;
      c.fill();
    };
    side('rgba(255,255,255,.45)', [0, 0, w, 0, w - x, y, x, y]);
    side('rgba(0,0,0,.34)', [0, h, w, h, w - x, h - y, x, h - y]);
    side('rgba(0,0,0,.14)', [0, 0, x, y, x, h - y, 0, h]);
    side('rgba(0,0,0,.22)', [w, 0, w - x, y, w - x, h - y, w, h]);
    c.strokeStyle = 'rgba(0,0,0,.28)';
    c.lineWidth = 0.75;
    c.strokeRect(x, y, w - 2 * x, h - 2 * y);
  }
  // Something for the two eyes to match all over the face, or a plain colour looks flat. The rounded
  // one has nothing else to show its shape, so it gets much more, and stronger still on the blue.
  const speckle = design !== 'rounded' ? PLAIN_SPECKLE : paint.primary ? BLUE_SPECKLE : ROUNDED_SPECKLE;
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

function write(c: CanvasRenderingContext2D, w: number, h: number, label: string, paint: Paint, dx: number, dy = 0) {
  c.font = paint.font;
  c.fillStyle = paint.ink;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  // A long word gets a smaller size, so it stays off the sloped or curved ends.
  const room = w * (1 - 2 * BEVEL.x) - 2, wide = c.measureText(label).width;
  if (wide > room) c.font = paint.font.replace(`${paint.size}px`, `${paint.size * Math.max(0.82, room / wide)}px`);
  c.fillText(label, w / 2 + dx, h / 2 + dy + paint.size * 0.05, w - 4);
}

/** Move every point of the flat face sideways by its height. Rows stay rows: eyes only differ in x. */
function warp(c: CanvasRenderingContext2D, design: Design, width: number, ratio: number, shift: number) {
  const { width: W, height: H } = c.canvas;
  const flat = c.getImageData(0, 0, W, H);
  const out = c.createImageData(W, H);
  const from = flat.data, to = out.data;
  for (let row = 0; row < H; row++) {
    const v = (row + 0.5) / H;
    for (let col = 0; col < W; col++) {
      const x = flatX(design, (col + 0.5) / ratio, v, width, shift) * ratio - 0.5;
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
export function depthAt(design: Design, button: HTMLElement, x: number, y: number): number {
  if (design === 'floating') return 1;
  return height(design, Math.min(1, Math.max(0, x / button.offsetWidth)), Math.min(1, Math.max(0, y / button.offsetHeight)));
}
