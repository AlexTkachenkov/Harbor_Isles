import type { GameState, HarborType } from '../../../engine/src/index.ts';
import { PLAYER_COLORS, RESOURCE_ICONS, TERRAIN_COLORS } from '../theme.ts';
import { getSprite, shade, type SpriteName } from './art.ts';
import { Camera, type Point } from './camera.ts';

export interface Highlights { vertices: number[]; edges: number[]; hexes: number[] }
export type Spot = { kind: 'vertex' | 'edge' | 'hex'; id: number };

const PROPS: Record<string, SpriteName> = {
  forest: 'pine', pasture: 'sheep', field: 'sheaf', claypit: 'bricks', mountain: 'peak', wasteland: 'cactus',
};
/** Where props stand inside a hex, leaving the middle free for the number token. */
const PROP_SPOTS: [number, number][] = [[-0.32, -0.45], [0.3, -0.48], [-0.55, 0.02], [0.55, -0.02], [-0.28, 0.5], [0.3, 0.47]];
const SEA_RADIUS = 5.35;
/**
 * How far each layer stands out from the sea in the stereo pair, in board units. The flat board
 * ignores these. Keep the total small, or the two copies get hard to merge.
 */
const DEPTH = { shallows: 0.03, beach: 0.05, tile: 0.1, pier: 0.12, piece: 0.16, token: 0.18, trail: 0.2, ghost: 0.22, marker: 0.24, label: 0.28 };
/** How much nearer the top of a standing picture is than its foot, per unit of its height. */
const RISE = 0.6;
/** Less for houses and the raider, whose tops otherwise float well off the board. */
const PIECE_RISE = 0.18;
const PIECES: readonly SpriteName[] = ['settlement', 'city', 'raider'];

/** How the markers on legal spots are built up in the stereo pair. */
export type SpotStyle = 'current' | 'rounded' | 'trapezoid' | 'dish' | 'floating';

export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private camera: Camera;
  private state: GameState | null = null;
  private highlights: Highlights = { vertices: [], edges: [], hexes: [] };
  private ghost: Spot | null = null;
  private ghostColor = '#fff';
  private width = 0;
  private height = 0;
  private drops = new Map<string, number>(); // piece key -> start time
  private raiderMove: { from: number; start: number } | null = null;
  private glow: { edges: number[]; start: number; color: string } | null = null;
  private frame = 0;
  /** Only the stereo pair changes this; the flat board has no depth to shape. */
  spotStyle: SpotStyle = 'current';

  /** `eye`: 0 draws the flat board, +0.5 or -0.5 one copy of a stereo pair (see camera.ts). */
  constructor(readonly canvas: HTMLCanvasElement, private eye = 0) {
    this.camera = new Camera(eye);
    this.ctx = canvas.getContext('2d')!;
    new ResizeObserver(() => this.resize()).observe(canvas);
  }

  private resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    this.width = this.canvas.clientWidth;
    this.height = this.canvas.clientHeight;
    this.canvas.width = Math.round(this.width * ratio);
    this.canvas.height = Math.round(this.height * ratio);
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.fit();
    this.redraw();
  }

  /** Fit everything that is drawn: the sea, and each harbor's mast, shadow and label beyond it. */
  private fit() {
    const points: [number, number, number?][] = this.seaOutline();
    for (const harbor of this.state?.board.harbors ?? []) {
      const [x, y] = this.harborSpot(harbor.edge);
      points.push([x, y, 0.75], [x - 0.65, y + 0.55], [x + 0.65, y + 0.55]);
    }
    // A stereo copy needs a little room at the sides for what moves there.
    this.camera.fit(this.width, this.height, points, this.eye ? 12 : 6);
  }

  /** Where a harbor's boat stands: out to sea from its coast edge. */
  private harborSpot(edge: number): [number, number] {
    const board = this.state!.board;
    const e = board.edges[edge]!;
    const a = board.vertices[e.a]!, b = board.vertices[e.b]!;
    const hex = board.hexes[e.hexes[0]!]!;
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    return [mx + (mx - hex.x) * 0.85, my + (my - hex.y) * 0.85];
  }

  private seaOutline(): [number, number][] {
    return Array.from({ length: 6 }, (_, i) => {
      const a = (Math.PI / 3) * i;
      return [Math.cos(a) * SEA_RADIUS, Math.sin(a) * SEA_RADIUS];
    });
  }

  update(state: GameState, highlights: Highlights, ghost: Spot | null) {
    this.state = state;
    this.highlights = highlights;
    this.ghost = ghost;
    this.ghostColor = PLAYER_COLORS[state.turn.player]!;
    this.fit();
    this.redraw();
  }

  drop(kind: 'vertex' | 'edge', id: number) { this.drops.set(`${kind}${id}`, performance.now()); this.redraw(); }
  moveRaider(from: number) { this.raiderMove = { from, start: performance.now() }; this.redraw(); }
  glowEdges(edges: number[], color: string) { this.glow = { edges, color, start: performance.now() }; this.redraw(); }

  /** Zoom and drag the board (see Camera.look). */
  look(zoom: number, panX: number, panY: number): { x: number; y: number } {
    const got = this.camera.look(zoom, panX, panY);
    this.redraw();
    return got;
  }

  /** Screen position (CSS pixels inside the canvas) of a board feature. */
  screen(spot: Spot): Point {
    const board = this.state!.board;
    const at = (x: number, y: number, z: number) => this.camera.project(x, y, 0, z);
    if (spot.kind === 'vertex') return at(board.vertices[spot.id]!.x, board.vertices[spot.id]!.y, DEPTH.marker);
    if (spot.kind === 'hex') return at(board.hexes[spot.id]!.x, board.hexes[spot.id]!.y, DEPTH.token);
    const e = board.edges[spot.id]!;
    const a = board.vertices[e.a]!, b = board.vertices[e.b]!;
    return at((a.x + b.x) / 2, (a.y + b.y) / 2, DEPTH.marker);
  }

  /** How much further right the board at this height of the canvas sits in the other stereo copy. */
  apart(screenY: number): number {
    return this.camera.apart(screenY, DEPTH.token);
  }

  /** The highlighted spot nearest to a tap, if close enough. */
  hit(x: number, y: number): Spot | null {
    let best: Spot | null = null;
    let bestDistance = Infinity;
    const consider = (kind: Spot['kind'], id: number, reach: number) => {
      const p = this.screen({ kind, id });
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < Math.max(24, p.scale * reach) && d < bestDistance) [best, bestDistance] = [{ kind, id }, d];
    };
    this.highlights.vertices.forEach((id) => consider('vertex', id, 0.5));
    this.highlights.edges.forEach((id) => consider('edge', id, 0.45));
    this.highlights.hexes.forEach((id) => consider('hex', id, 0.9));
    return best;
  }

  redraw() {
    if (!this.frame) this.frame = requestAnimationFrame((now) => this.draw(now));
  }

  private path(points: [number, number][], h = 0, z = 0) {
    const c = this.ctx;
    c.beginPath();
    points.forEach(([x, y], i) => {
      const p = this.camera.project(x, y, h, z);
      i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y);
    });
    c.closePath();
  }

  private hexPoints(x: number, y: number, radius: number): [number, number][] {
    return Array.from({ length: 6 }, (_, i) => {
      const a = (Math.PI / 180) * (60 * i - 90);
      return [x + Math.cos(a) * radius, y + Math.sin(a) * radius];
    });
  }

  private disc(x: number, y: number, radius: number, fill: string, h = 0, z = 0) {
    this.path(Array.from({ length: 24 }, (_, i) => [x + Math.cos((i * Math.PI) / 12) * radius, y + Math.sin((i * Math.PI) / 12) * radius]), h, z);
    this.ctx.fillStyle = fill;
    this.ctx.fill();
  }

  /** A standing picture with its shadow cast to the lower right. */
  private sprite(name: SpriteName, x: number, y: number, color?: string, lift = 0, alpha = 1, z = DEPTH.tile) {
    const s = getSprite(name, color);
    const c = this.ctx;
    const base = this.camera.project(x, y, 0, z);
    const w = s.width * base.scale, h = s.height * base.scale;
    c.save();
    c.translate(base.x, base.y);
    c.globalAlpha = 0.28 * alpha;
    c.transform(1, 0, -0.75, 0.42, 0, 0);
    c.drawImage(s.shadow, -w / 2, -h, w, h);
    c.restore();
    // In stereo the picture leans a little, so its top stands out further than its foot.
    const rise = PIECES.includes(name) ? PIECE_RISE : RISE;
    const lean = this.camera.project(x, y, 0, z + s.height * rise).x - base.x;
    c.save();
    c.translate(base.x, base.y);
    c.transform(1, 0, -lean / h, 1, 0, 0);
    c.globalAlpha = alpha;
    c.drawImage(s.image, -w / 2, -h - lift * base.scale, w, h);
    c.restore();
  }

  private trail(edge: number, color: string, lift = 0, alpha = 1) {
    const board = this.state!.board;
    const e = board.edges[edge]!;
    const a = board.vertices[e.a]!, b = board.vertices[e.b]!;
    const at = (k: number, h: number) => this.camera.project(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, h, DEPTH.trail);
    const c = this.ctx;
    const line = (h: number, width: number, style: string, dx = 0, dy = 0) => {
      const p = at(0.18, h), q = at(0.82, h);
      c.beginPath();
      c.moveTo(p.x + dx * p.scale, p.y + dy * p.scale);
      c.lineTo(q.x + dx * q.scale, q.y + dy * q.scale);
      c.strokeStyle = style;
      c.lineWidth = width * p.scale;
      c.lineCap = 'round';
      c.stroke();
    };
    c.globalAlpha = alpha;
    line(0, 0.15, 'rgba(16,32,44,.3)', 0.07, 0.05);
    line(0.02 + lift, 0.16, shade(color, -0.35));
    line(0.09 + lift, 0.14, color);
    c.globalAlpha = 1;
  }

  private draw(now: number) {
    this.frame = 0;
    const s = this.state;
    const c = this.ctx;
    c.clearRect(0, 0, this.width, this.height);
    if (!s || !this.width) return;
    let busy = false;
    const progress = (start: number, duration: number) => {
      const k = Math.min(1, (now - start) / duration);
      if (k < 1) busy = true;
      return k;
    };
    const { board } = s;

    // Sea, shallows, beach.
    this.path(this.seaOutline());
    c.fillStyle = '#3f9ccb';
    c.fill();
    c.lineWidth = 3;
    c.strokeStyle = '#2b7fae';
    c.stroke();
    c.fillStyle = '#6fc0dc';
    for (const h of board.hexes) { this.path(this.hexPoints(h.x, h.y, 1.3), 0, DEPTH.shallows); c.fill(); }
    for (const h of board.hexes) { this.path(this.hexPoints(h.x, h.y, 1.12), 0, DEPTH.beach); c.fillStyle = '#efdca6'; c.fill(); }

    // Tiles.
    for (const h of board.hexes) {
      const [light, dark] = TERRAIN_COLORS[h.terrain];
      const top = this.camera.project(h.x, h.y - 1), bottom = this.camera.project(h.x, h.y + 1);
      const gradient = c.createLinearGradient(0, top.y, 0, bottom.y);
      gradient.addColorStop(0, light);
      gradient.addColorStop(1, dark);
      this.path(this.hexPoints(h.x, h.y, 0.95), 0, DEPTH.tile);
      c.fillStyle = gradient;
      c.fill();
      if (this.highlights.hexes.includes(h.id)) {
        c.fillStyle = this.ghost?.kind === 'hex' && this.ghost.id === h.id ? 'rgba(255,255,255,.55)' : 'rgba(255,255,255,.2)';
        c.fill();
        c.strokeStyle = '#fff';
        c.lineWidth = 2;
        c.stroke();
      }
    }

    // Harbors: two piers and a boat with the rate.
    const labels: (() => void)[] = [];
    for (const harbor of board.harbors) {
      const e = board.edges[harbor.edge]!;
      const a = board.vertices[e.a]!, b = board.vertices[e.b]!;
      const [x, y] = this.harborSpot(harbor.edge);
      for (const v of [a, b]) {
        const p = this.camera.project(v.x, v.y, 0, DEPTH.pier), q = this.camera.project(x, y, 0, DEPTH.shallows);
        c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(q.x, q.y);
        c.strokeStyle = '#8a6236'; c.lineWidth = p.scale * 0.09; c.stroke();
      }
      this.sprite('boat', x, y, harborColor(harbor.type), 0, 1, DEPTH.shallows);
      labels.push(() => {
        const p = this.camera.project(x, y + 0.3, 0, DEPTH.label);
        const text = harbor.type === 'any' ? '3:1' : `2:1 ${RESOURCE_ICONS[harbor.type].icon}`;
        const size = Math.max(9, p.scale * 0.24);
        c.font = `600 ${size}px system-ui, sans-serif`;
        const w = c.measureText(text).width + size * 0.8;
        c.fillStyle = '#fdf8ea';
        c.beginPath(); c.roundRect(p.x - w / 2, p.y - size * 0.7, w, size * 1.4, size * 0.5); c.fill();
        c.fillStyle = '#26333d'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText(text, p.x, p.y + 1);
      });
    }

    // Number tokens lie flat.
    for (const h of board.hexes) {
      if (h.number === null) continue;
      this.disc(h.x + 0.04, h.y + 0.05, 0.31, 'rgba(16,32,44,.28)', 0, DEPTH.tile);
      this.disc(h.x, h.y, 0.31, '#fbf3dc', 0.04, DEPTH.token);
      const p = this.camera.project(h.x, h.y, 0.04, DEPTH.token);
      const hot = h.number === 6 || h.number === 8;
      c.fillStyle = hot ? '#b7283a' : '#26333d';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = `700 ${p.scale * 0.31}px Georgia, serif`;
      c.fillText(String(h.number), p.x, p.y - p.scale * 0.04);
      const pips = 6 - Math.abs(7 - h.number);
      for (let i = 0; i < pips; i++) c.fillRect(p.x + (i - (pips - 1) / 2) * p.scale * 0.065 - p.scale * 0.018, p.y + p.scale * 0.14, p.scale * 0.036, p.scale * 0.036);
    }

    s.trails.forEach((owner, id) => {
      if (owner === null) return;
      const start = this.drops.get(`edge${id}`);
      const k = start === undefined ? 1 : progress(start, 450);
      this.trail(id, PLAYER_COLORS[owner]!, (1 - ease(k)) * 1.2, Math.min(1, k * 3));
    });
    if (this.glow) {
      const k = progress(this.glow.start, 1800);
      c.save();
      c.shadowColor = '#fff';
      c.shadowBlur = 18 * Math.sin(k * Math.PI);
      if (k < 1) for (const id of this.glow.edges) this.trail(id, this.glow.color, 0.06 * Math.sin(k * Math.PI));
      else this.glow = null;
      c.restore();
    }

    // Everything that stands up, far to near.
    const standing: { y: number; draw: () => void }[] = [];
    for (const h of board.hexes) {
      PROP_SPOTS.forEach(([dx, dy], i) => {
        if (h.terrain === 'wasteland' && i !== 2 && i !== 3) return;
        if ((h.terrain === 'mountain' || h.terrain === 'claypit') && (i === 1 || i === 4)) return;
        const jitter = (((h.id * 7 + i * 13) % 5) - 2) * 0.025;
        const x = h.x + dx + jitter, y = h.y + dy - jitter;
        standing.push({ y, draw: () => this.sprite(PROPS[h.terrain]!, x, y) });
      });
    }
    s.buildings.forEach((b, id) => {
      if (!b) return;
      const v = board.vertices[id]!;
      const start = this.drops.get(`vertex${id}`);
      const k = start === undefined ? 1 : progress(start, 550);
      standing.push({ y: v.y + 0.05, draw: () => {
        if (k < 1) this.disc(v.x, v.y, 0.15 + k * 0.5, `rgba(255,255,255,${0.5 * (1 - k)})`, 0, DEPTH.tile);
        this.sprite(b.type, v.x, v.y + 0.12, PLAYER_COLORS[b.player], (1 - ease(k)) * 1.4, 1, DEPTH.piece);
      } });
    });
    {
      const to = board.hexes[s.raider]!;
      let x = to.x, y = to.y + 0.3, lift = 0;
      if (this.raiderMove) {
        const k = progress(this.raiderMove.start, 700);
        const from = board.hexes[this.raiderMove.from]!;
        x = from.x + (to.x - from.x) * ease(k);
        y = from.y + 0.3 + (to.y - from.y) * ease(k);
        lift = Math.sin(k * Math.PI) * 1.2;
        if (k === 1) this.raiderMove = null;
      }
      standing.push({ y, draw: () => this.sprite('raider', x + 0.22, y, undefined, lift, 1, DEPTH.piece) });
    }
    standing.sort((a, b) => a.y - b.y).forEach((item) => item.draw());
    labels.forEach((draw) => draw());

    // Legal spots and the tentative piece.
    for (const id of this.highlights.vertices) this.marker(board.vertices[id]!.x, board.vertices[id]!.y);
    for (const id of this.highlights.edges) {
      const e = board.edges[id]!;
      this.marker((board.vertices[e.a]!.x + board.vertices[e.b]!.x) / 2, (board.vertices[e.a]!.y + board.vertices[e.b]!.y) / 2);
    }
    if (this.ghost?.kind === 'edge') this.trail(this.ghost.id, this.ghostColor, 0.1, 0.85);
    if (this.ghost?.kind === 'vertex') {
      const v = board.vertices[this.ghost.id]!;
      const type = s.buildings[this.ghost.id] ? 'city' : 'settlement';
      this.sprite(type, v.x, v.y + 0.12, this.ghostColor, 0.15, 0.85, DEPTH.ghost);
    }
    if (busy) this.redraw();
  }

  /**
   * A legal spot. Apart from 'current', each style is a stack of rings whose depths trace its
   * shape: in stereo the sideways step from ring to ring reads as height.
   */
  private marker(x: number, y: number) {
    const color = this.ghostColor;
    const ring = (radius: number, z: number, fill: string, h = 0) => this.disc(x, y, radius, fill, h, z);
    const base = DEPTH.tile, tall = 0.22;
    switch (this.spotStyle) {
      case 'rounded': // a dome, lit towards the top
        for (let i = 0; i < 7; i++) {
          const t = 1 - i / 7;
          ring(0.2 * t, base + tall * (1 - t * t), shade(color, -0.25 + i * 0.16));
        }
        break;
      case 'trapezoid': // sloped sides up to a flat top
        for (let i = 0; i < 5; i++) ring(0.21 - i * 0.018, base + (tall * i) / 4, shade(color, -0.45 + i * 0.07));
        ring(0.125, base + tall, '#ffffff');
        ring(0.06, base + tall, color);
        break;
      case 'dish': // a socket sunk into the board
        ring(0.21, base + 0.08, '#ffffff');
        for (let i = 0; i < 5; i++) {
          const t = 0.82 - i * 0.15;
          ring(0.2 * t, base + 0.08 - tall * (1 - t * t), shade(color, -0.05 - i * 0.12));
        }
        break;
      case 'floating': // a ring on the ground with a bead hovering over it
        ring(0.2, base, 'rgba(255,255,255,.9)');
        ring(0.14, base, shade(color, -0.3));
        ring(0.1, base, 'rgba(255,255,255,.9)');
        ring(0.11, base + tall + 0.08, color, 0.2);
        ring(0.04, base + tall + 0.1, shade(color, 0.6), 0.22);
        break;
      default:
        ring(0.19, DEPTH.marker, 'rgba(255,255,255,.85)');
        ring(0.1, DEPTH.marker, color);
    }
  }
}

const ease = (k: number) => (k < 0.75 ? (k / 0.75) ** 2 : 1 - Math.sin(((k - 0.75) / 0.25) * Math.PI) * 0.08);
const harborColor = (type: HarborType) => (type === 'any' ? '#d8d2c4' : RESOURCE_ICONS[type].color);
