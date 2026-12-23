// Sandbox for trying settlement drafts on the game's real board renderer. Not part of the game.
import { createGame } from '../../../engine/src/index.ts';
import { PLAYER_COLORS } from '../theme.ts';
import { Renderer } from '../render/renderer.ts';
import { houseDepth, tint } from '../render/house.ts';
import { attachPointer } from '../stereo/pointer.ts';

declare const MODEL: 'B' | 'C';
type V = [number, number, number];

/* ---------- the draft house ---------- */
// C is 30% larger than B.
const K = MODEL === 'C' ? 0.91 : 0.7, TURN = 0.6, SEEN = 0.5;
const VIEW: V = [0, 1, SEEN], LIGHT: V = [-0.6, 0.55, 0.58];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mid = (p: V[]): V => [0, 1, 2].map((i) => p.reduce((s, q) => s + q[i]!, 0) / p.length) as V;
const roofOf = (hex: string) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.68).toString(16).padStart(2, '0')).join('');
interface Face { pts: V[]; fill: string; near: number }

function solid(out: Face[], points: V[], sides: { ids: number[]; colour: string }[], inside: V, bias = 0) {
  for (const { ids, colour } of sides) {
    const pts = ids.map((i) => points[i]!);
    const a = sub(pts[1]!, pts[0]!), b = sub(pts.at(-1)!, pts[0]!);
    let n: V = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const centre = mid(pts);
    if (dot(n, sub(centre, inside)) < 0) n = [-n[0], -n[1], -n[2]];
    if (dot(n, VIEW) <= 0) continue;
    const lit = 0.66 + 0.48 * Math.max(0, dot(n, LIGHT) / (Math.hypot(...n) || 1));
    out.push({ pts, fill: tint(colour, lit), near: dot(centre, VIEW) + bias });
  }
}
/** A point of a building: u along it, v across it (towards the viewer), up from the ground. */
const frame = (x = 0, y = 0, turn = TURN) => (u: number, v: number, up: number): V =>
  [x + K * (u * Math.cos(turn) - v * Math.sin(turn)), y + K * (u * Math.sin(turn) + v * Math.cos(turn)), K * up];
type At = ReturnType<typeof frame>;
function gabled(out: Face[], at: At, colour: string, long: number, wide: number, wall: number, ridge: number, bias = 0) {
  const p = [at(-long, -wide, 0), at(long, -wide, 0), at(long, wide, 0), at(-long, wide, 0),
    at(-long, -wide, wall), at(long, -wide, wall), at(long, wide, wall), at(-long, wide, wall), at(-long, 0, ridge), at(long, 0, ridge)];
  const w = (ids: number[]) => ({ ids, colour });
  const r = (ids: number[]) => ({ ids, colour: roofOf(colour) });
  solid(out, p, [w([0, 1, 5, 4]), w([3, 2, 6, 7]), w([1, 2, 6, 9, 5]), w([0, 3, 7, 8, 4]), r([4, 5, 9, 8]), r([7, 6, 9, 8])], at(0, 0, wall * 0.8), bias);
}
function chimney(out: Face[], at: At, u: number, z0: number, z1: number) {
  const foot: [number, number][] = [[u - 0.04, -0.05], [u + 0.04, -0.05], [u + 0.04, 0.02], [u - 0.04, 0.02]];
  const p = [...foot.map(([a, b]) => at(a, b, z0)), ...foot.map(([a, b]) => at(a, b, z1))];
  const side = (ids: number[]) => ({ ids, colour: '#d8cfc0' });
  solid(out, p, [...[0, 1, 2, 3].map((i) => side([i, (i + 1) % 4, ((i + 1) % 4) + 4, i + 4])), side([4, 5, 6, 7])], at(u, -0.015, (z0 + z1) / 2), 1);
}
function patch(out: Face[], at: At, u0: number, u1: number, v: number, z0: number, z1: number, colour: string) {
  solid(out, [at(u0, v, z0), at(u1, v, z0), at(u1, v, z1), at(u0, v, z1)], [{ ids: [0, 1, 2, 3], colour }], at((u0 + u1) / 2, 0, (z0 + z1) / 2), 2);
}
function faces(colour: string): Face[] {
  const out: Face[] = [];
  const at = frame();
  if (MODEL === 'B') {
    gabled(out, at, colour, 0.22, 0.15, 0.19, 0.3);
    chimney(out, at, -0.11, 0.25, 0.39);
    patch(out, at, -0.05, 0.05, 0.152, 0, 0.13, '#4a2c1c');
    patch(out, at, -0.17, -0.09, 0.152, 0.07, 0.14, '#ffe08a');
    patch(out, at, 0.09, 0.17, 0.152, 0.07, 0.14, '#ffe08a');
  } else {
    const [bx, by] = at(-0.03, -0.05, 0);
    const main = frame(bx, by);
    gabled(out, main, colour, 0.24, 0.12, 0.19, 0.3);
    chimney(out, main, -0.15, 0.24, 0.39);
    const [wx, wy] = at(0.11, 0.11, 0);
    gabled(out, frame(wx, wy, TURN + Math.PI / 2), colour, 0.14, 0.1, 0.15, 0.24, 1);
  }
  return out.sort((a, b) => a.near - b.near);
}

/** How far the tiles stand out in stereo (DEPTH.tile in renderer.ts). */
const TILE = 0.1;

/* Put the draft where the game draws its flat settlement picture. The game's code is not changed. */
const proto = Renderer.prototype as any;
const sprite = proto.sprite;
proto.sprite = function (name: string, x: number, y: number, color: string, ...rest: unknown[]) {
  if (name !== 'settlement') return sprite.call(this, name, x, y, color, ...rest);
  const gy = y - 0.12; // the game hands the picture its foot, a little below the corner
  const c: CanvasRenderingContext2D = this.ctx;
  c.save();
  const ground = this.camera.stand(x, gy, TILE, [0, 0, 0]);
  const all = faces(color);
  c.fillStyle = 'rgba(0,0,0,.28)';
  for (const f of all) {
    c.beginPath();
    f.pts.forEach(([dx, dy], i) => {
      const px = ground.x + (dx * 1.12 + 0.02) * ground.scale, py = ground.y + (dy * 1.12 + 0.02) * SEEN * ground.scale;
      i ? c.lineTo(px, py) : c.moveTo(px, py);
    });
    c.fill();
  }
  c.lineJoin = 'round';
  for (const f of all) {
    c.beginPath();
    let scale = 0;
    f.pts.forEach(([dx, dy, up], i) => {
      const foot = this.camera.stand(x, gy, TILE + houseDepth(up, 0.19 * K), [0, 0, 0]);
      scale = foot.scale;
      const px = foot.x + dx * scale, py = foot.y + (dy * SEEN - up) * scale;
      i ? c.lineTo(px, py) : c.moveTo(px, py);
    });
    c.closePath();
    c.fillStyle = f.fill;
    c.fill();
    c.strokeStyle = 'rgba(30,10,5,.7)';
    c.lineWidth = Math.max(0.5, scale * 0.008);
    c.stroke();
  }
  c.restore();
};

/* ---------- the board and what is on it ---------- */
const state = createGame({ players: 4, seed: 'drafts' });
const { board } = state;
const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const edgesAt = (v: number) => board.edges.map((e, id) => ({ e, id })).filter(({ e }) => e.a === v || e.b === v);
const neighbours = (v: number) => edgesAt(v).map(({ e }) => (e.a === v ? e.b : e.a));
const open = () => board.vertices.map((_, v) => v).filter((v) => !state.buildings[v] && neighbours(v).every((n) => !state.buildings[n]));

/** A starting scene: two settlements of each colour, each with a road of two pieces. */
function sample() {
  clear();
  [3, 41, 14, 30, 22, 49, 9, 36].forEach((want, i) => {
    const free = open();
    const v = free.includes(want) ? want : free[(want * 7) % free.length]!;
    const player = i % 4;
    state.buildings[v] = { type: 'settlement', player };
    let from = v;
    for (let step = 0; step < 2; step++) {
      const next = edgesAt(from).find(({ id }) => state.trails[id] === null);
      if (!next) break;
      state.trails[next.id] = player;
      from = next.e.a === from ? next.e.b : next.e.a;
    }
  });
}
function clear() { state.buildings.fill(null); state.trails.fill(null); }

let tool: 'house' | 'road' | 'erase' = 'house';
let colour = 0;
let floating = true;
const eyes = [...document.querySelectorAll<HTMLElement>('.eye')];
const renderers = eyes.map((eye, side) => new Renderer(eye.querySelector('canvas')!, side ? -0.5 : 0.5));
function draw() {
  state.turn.player = colour as typeof state.turn.player;
  const highlights = { vertices: floating && tool === 'house' ? open() : [], edges: [], hexes: [] };
  renderers.forEach((r) => r.update(state, highlights, null));
}

function tap(x: number, y: number, side: number) {
  const r = renderers[side]!;
  const at = (v: number) => r.screen({ kind: 'vertex', id: v });
  let house = -1, road = -1, hd = Infinity, rd = Infinity;
  board.vertices.forEach((_, v) => {
    const p = at(v), d = Math.hypot(p.x - x, p.y - y);
    if (d < hd && d < Math.max(22, p.scale * 0.45)) [house, hd] = [v, d];
  });
  board.edges.forEach((e, id) => {
    const a = at(e.a), b = at(e.b), d = Math.hypot((a.x + b.x) / 2 - x, (a.y + b.y) / 2 - y);
    if (d < rd && d < Math.max(20, a.scale * 0.42)) [road, rd] = [id, d];
  });
  if (tool === 'house' && house >= 0) state.buildings[house] = { type: 'settlement', player: colour as 0 };
  if (tool === 'road' && road >= 0) state.trails[road] = colour as 0;
  if (tool === 'erase') {
    if (house >= 0 && state.buildings[house] && hd <= rd) state.buildings[house] = null;
    else if (road >= 0) state.trails[road] = null;
  }
  draw();
}

/* ---------- zoom and drag, both copies alike ---------- */
const seen = { zoom: 1, x: 0, y: 0 };
function look(zoom: number, x: number, y: number) {
  seen.zoom = Math.min(7, Math.max(1, zoom));
  for (const r of renderers) ({ x: seen.x, y: seen.y } = r.look(seen.zoom, x, y));
  byId('level').textContent = `${Math.round(seen.zoom * 100)}%`;
}
function zoomBy(factor: number, px = 0, py = 0) {
  const zoom = Math.min(7, Math.max(1, seen.zoom * factor)), k = zoom / seen.zoom;
  look(zoom, px - (px - seen.x) * k, py - (py - seen.y) * k);
}
eyes.forEach((eye, side) => {
  const canvas = eye.querySelector('canvas')!;
  const fingers = new Map<number, { x: number; y: number }>();
  let start: { x: number; y: number; panX: number; panY: number } | null = null;
  let dragged = false;
  const at = (e: MouseEvent) => { const b = canvas.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
  const middle = (p: { x: number; y: number }) => [p.x - canvas.clientWidth / 2, p.y - canvas.clientHeight / 2] as const;
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    try { canvas.setPointerCapture(e.pointerId); } catch { /* gone */ }
    fingers.set(e.pointerId, at(e));
    dragged = fingers.size > 1;
    if (!dragged) start = { ...at(e), panX: seen.x, panY: seen.y };
  });
  canvas.addEventListener('pointermove', (e) => {
    const before = fingers.get(e.pointerId);
    if (!before || !start) return;
    const now = at(e), other = [...fingers].find(([id]) => id !== e.pointerId)?.[1];
    fingers.set(e.pointerId, now);
    if (other) {
      const was = Math.hypot(before.x - other.x, before.y - other.y);
      if (was > 0) zoomBy(Math.hypot(now.x - other.x, now.y - other.y) / was, ...middle({ x: (now.x + other.x) / 2, y: (now.y + other.y) / 2 }));
      return;
    }
    if (!dragged && Math.hypot(now.x - start.x, now.y - start.y) < 6) return;
    dragged = true;
    look(seen.zoom, start.panX + now.x - start.x, start.panY + now.y - start.y);
  });
  const lift = (e: PointerEvent, tapped: boolean) => {
    if (!fingers.delete(e.pointerId)) return;
    if (fingers.size) { start = { ...[...fingers.values()][0]!, panX: seen.x, panY: seen.y }; return; }
    if (tapped && !dragged && start) tap(start.x, start.y, side);
    start = null;
  };
  canvas.addEventListener('pointerup', (e) => lift(e, true));
  canvas.addEventListener('pointercancel', (e) => lift(e, false));
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const step = e.ctrlKey ? -Math.max(-25, Math.min(25, e.deltaY)) * 0.01 : -e.deltaY * 0.0015;
    zoomBy(Math.exp(step), ...middle(at(e)));
  }, { passive: false });
});
attachPointer(document.querySelector<HTMLElement>('.eyes')!, (_hit, side, _other, _x, y) => renderers[side]!.apart(y));

/* ---------- buttons ---------- */
const all = <T extends HTMLElement>(q: string) => [...document.querySelectorAll<T>(q)];
const press = (q: string, on: (b: HTMLButtonElement) => boolean) => all<HTMLButtonElement>(q).forEach((b) => b.setAttribute('aria-pressed', String(on(b))));
const marks = () => {
  press('[data-tool]', (b) => b.dataset.tool === tool);
  press('[data-colour]', (b) => Number(b.dataset.colour) === colour);
};
all<HTMLButtonElement>('[data-colour]').forEach((b) => {
  b.style.background = PLAYER_COLORS[Number(b.dataset.colour)]!;
  b.onclick = () => { colour = Number(b.dataset.colour); marks(); draw(); };
});
all<HTMLButtonElement>('[data-tool]').forEach((b) => { b.onclick = () => { tool = b.dataset.tool as typeof tool; marks(); draw(); }; });
byId('in').onclick = () => zoomBy(1.4);
byId('out').onclick = () => zoomBy(1 / 1.4);
byId('fit').onclick = () => look(1, 0, 0);
byId('sample').onclick = () => { sample(); draw(); };
byId('clear').onclick = () => { clear(); draw(); };
byId<HTMLInputElement>('floating').onchange = (e) => { floating = (e.target as HTMLInputElement).checked; draw(); };
byId<HTMLInputElement>('cross').onchange = (e) => { document.querySelector('.eyes')!.classList.toggle('cross', (e.target as HTMLInputElement).checked); };
const size = byId<HTMLInputElement>('size');
const fit = () => {
  const room = (document.querySelector('.eyes')!.clientWidth - 12) / 2;
  document.documentElement.style.setProperty('--w', `${Math.floor(Math.min(Number(size.value), room))}px`);
};
size.oninput = fit;
addEventListener('resize', fit);
fit();
sample();
marks();
draw();
