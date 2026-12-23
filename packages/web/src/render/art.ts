/**
 * All sprites, drawn in code. Each is painted once into its own canvas and then placed on the
 * board as a flat picture with a fake shadow. To use real artwork later, replace getSprite().
 */
export type SpriteName = 'pine' | 'sheep' | 'sheaf' | 'bricks' | 'peak' | 'cactus' | 'settlement' | 'city' | 'raider' | 'boat';

export interface Sprite {
  image: HTMLCanvasElement;
  shadow: HTMLCanvasElement;
  width: number; // in board units
  height: number;
}

const PX = 256;
const cache = new Map<string, Sprite>();

type Ctx = CanvasRenderingContext2D;
const poly = (c: Ctx, fill: string, points: number[]) => {
  c.beginPath();
  c.moveTo(points[0]!, points[1]!);
  for (let i = 2; i < points.length; i += 2) c.lineTo(points[i]!, points[i + 1]!);
  c.closePath();
  c.fillStyle = fill;
  c.fill();
};
const blob = (c: Ctx, fill: string, x: number, y: number, rx: number, ry = rx) => {
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  c.fillStyle = fill;
  c.fill();
};
export function shade(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(amount < 0 ? v * (1 + amount) : v + (255 - v) * amount)));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

/** Each painter draws into a 100 x 100 box standing on y = 100. */
const PAINTERS: Record<SpriteName, { size: [number, number]; paint: (c: Ctx, color: string) => void }> = {
  pine: { size: [0.34, 0.46], paint: (c) => {
    poly(c, '#7a5230', [44, 78, 56, 78, 56, 100, 44, 100]);
    for (const [y, w] of [[88, 44], [64, 36], [42, 28]] as const) {
      poly(c, '#2f6b3a', [50 - w, y, 50, y - 40, 50 + w, y]);
      poly(c, '#24542e', [50, y - 40, 50 + w, y, 50, y]);
    }
  } },
  sheep: { size: [0.36, 0.28], paint: (c) => {
    for (const x of [30, 44, 60, 72]) poly(c, '#4a4038', [x, 70, x + 7, 70, x + 7, 100, x, 100]);
    for (const [x, y, r] of [[34, 52, 24], [52, 42, 27], [70, 54, 23], [52, 64, 26]] as const) blob(c, '#fbf8ef', x, y, r);
    blob(c, '#4a4038', 82, 40, 15, 18);
    blob(c, '#fff', 86, 36, 3);
  } },
  sheaf: { size: [0.26, 0.36], paint: (c) => {
    for (let i = -3; i <= 3; i++) {
      c.strokeStyle = '#b98b22'; c.lineWidth = 6; c.beginPath();
      c.moveTo(50 + i * 4, 100); c.quadraticCurveTo(50 + i * 2, 60, 50 + i * 13, 26 + Math.abs(i) * 5); c.stroke();
      blob(c, '#f7dc6f', 50 + i * 13, 22 + Math.abs(i) * 5, 7, 15);
    }
    poly(c, '#8a5a1c', [36, 62, 64, 62, 62, 72, 38, 72]);
  } },
  bricks: { size: [0.36, 0.3], paint: (c) => {
    const brick = (x: number, y: number) => {
      poly(c, '#b4532f', [x, y, x + 36, y, x + 36, y + 22, x, y + 22]);
      poly(c, '#d5794f', [x, y, x + 8, y - 8, x + 44, y - 8, x + 36, y]);
      poly(c, '#8f3f22', [x + 36, y, x + 44, y - 8, x + 44, y + 14, x + 36, y + 22]);
    };
    brick(8, 78); brick(50, 78); brick(29, 54); brick(29, 30);
  } },
  peak: { size: [0.55, 0.52], paint: (c) => {
    poly(c, '#8b919e', [0, 100, 38, 14, 76, 100]);
    poly(c, '#666c7a', [38, 14, 76, 100, 46, 100]);
    poly(c, '#9aa0ac', [40, 100, 70, 40, 100, 100]);
    poly(c, '#70768a', [70, 40, 100, 100, 74, 100]);
    poly(c, '#f4f6fa', [38, 14, 26, 41, 35, 36, 41, 45, 50, 40]);
    poly(c, '#f4f6fa', [70, 40, 62, 56, 69, 53, 74, 60, 79, 57]);
  } },
  cactus: { size: [0.26, 0.4], paint: (c) => {
    c.strokeStyle = '#6c8f4e'; c.lineCap = 'round'; c.lineWidth = 17; c.beginPath();
    c.moveTo(50, 92); c.lineTo(50, 14); c.moveTo(50, 66); c.lineTo(20, 62); c.lineTo(20, 40);
    c.moveTo(50, 50); c.lineTo(80, 46); c.lineTo(80, 28); c.stroke();
  } },
  settlement: { size: [0.46, 0.46], paint: (c, color) => {
    poly(c, shade(color, 0.25), [10, 52, 62, 52, 62, 100, 10, 100]);
    poly(c, shade(color, -0.2), [62, 52, 90, 40, 90, 86, 62, 100]);
    poly(c, shade(color, -0.05), [2, 56, 36, 14, 70, 56]);
    poly(c, shade(color, -0.35), [36, 14, 66, 6, 96, 42, 70, 56]);
    poly(c, '#3b2a20', [28, 72, 44, 72, 44, 100, 28, 100]);
  } },
  city: { size: [0.66, 0.66], paint: (c, color) => {
    poly(c, shade(color, 0.25), [6, 58, 58, 58, 58, 100, 6, 100]);
    poly(c, shade(color, -0.05), [2, 62, 32, 34, 62, 62]);
    poly(c, shade(color, 0.12), [52, 26, 82, 26, 82, 100, 52, 100]);
    poly(c, shade(color, -0.25), [82, 26, 96, 18, 96, 90, 82, 100]);
    poly(c, shade(color, -0.35), [46, 30, 67, 0, 88, 30]);
    poly(c, shade(color, -0.45), [67, 0, 80, -2, 100, 22, 88, 30]);
    for (const [x, y] of [[62, 40], [62, 62], [18, 70], [38, 70]] as const) poly(c, '#fff3c4', [x, y, x + 10, y, x + 10, y + 13, x, y + 13]);
  } },
  raider: { size: [0.42, 0.7], paint: (c) => {
    poly(c, '#33303d', [20, 100, 34, 42, 66, 42, 80, 100]);
    blob(c, '#33303d', 50, 30, 23);
    blob(c, '#d9b38c', 50, 33, 13, 15);
    poly(c, '#1d1b24', [34, 30, 66, 30, 66, 38, 34, 38]);
    blob(c, '#fff', 44, 34, 3); blob(c, '#fff', 56, 34, 3);
    poly(c, '#c8434f', [30, 46, 70, 46, 64, 58, 36, 58]);
  } },
  boat: { size: [0.62, 0.56], paint: (c, color) => {
    poly(c, '#7a5230', [6, 74, 94, 74, 76, 100, 24, 100]);
    poly(c, '#5a3a20', [47, 8, 53, 8, 53, 74, 47, 74]);
    poly(c, '#fbf6e8', [54, 12, 94, 64, 54, 64]);
    poly(c, color, [46, 18, 14, 64, 46, 64]);
  } },
};

export function getSprite(name: SpriteName, color = '#888888'): Sprite {
  const key = `${name}:${color}`;
  let sprite = cache.get(key);
  if (sprite) return sprite;
  const image = document.createElement('canvas');
  image.width = image.height = PX;
  const c = image.getContext('2d')!;
  c.scale(PX / 104, PX / 104);
  c.translate(2, 3);
  PAINTERS[name].paint(c, color);
  const shadow = document.createElement('canvas');
  shadow.width = shadow.height = PX;
  const s = shadow.getContext('2d')!;
  s.drawImage(image, 0, 0);
  s.globalCompositeOperation = 'source-in';
  s.fillStyle = '#10202c';
  s.fillRect(0, 0, PX, PX);
  const [width, height] = PAINTERS[name].size;
  sprite = { image, shadow, width, height };
  cache.set(key, sprite);
  return sprite;
}
