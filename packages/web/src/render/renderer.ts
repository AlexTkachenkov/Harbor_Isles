import { RESOURCES, type GameState, type HarborType, type Hex } from '../../../engine/src/index.ts';
import { PLAYER_COLORS, RESOURCE_COLORS, TERRAIN_COLORS } from '../theme.ts';
import { getSprite, shade, type SpriteName } from './art.ts';
import { FOAM, MOST_RISE, boatBody, boatRise, boatShadow, boatShapes, type Shape } from './boat.ts';
import { Camera, EYE, type Point } from './camera.ts';
import { cityShadow, cityShapes } from './city.ts';
import { COIN, COIN_TOP, coinDepth } from './coin.ts';
import { HOVER, houseDepth, lift, seen, tint } from './house.ts';
import { hasPixels } from './canvas-size.ts';
import { junction, junctionShadow, meetings } from './junction.ts';
import { Land } from './land.ts';
import { pierShapes } from './pier.ts';
import { STAND, raiderShadow, raiderShapes } from './raider.ts';
import { settlementShadow, settlementShapes } from './settlement.ts';
import { Stamps, type Box } from './stamps.ts';
import { tile } from './tiles/index.ts';
import { mill } from './tiles/field.ts';
import { RATE_TALL, RATE_WIDE, rateSpot } from './rate.ts';
import { illustrated } from '../visuals.ts';
import { RESOURCE_EMOJI, resourceImage } from './icons.ts';
import { isDark } from '../appearance.ts';
import { animations } from '../motion.ts';
import { FLOAT, TOP_LIGHT, type Built, causeway, roadShadow, waveHeight } from './paving.ts';

export interface Highlights { vertices: number[]; edges: number[]; hexes: number[] }
export type Spot = { kind: 'vertex' | 'edge' | 'hex'; id: number };

const PROPS: Record<string, SpriteName> = {
  forest: 'pine', pasture: 'sheep', field: 'sheaf', claypit: 'bricks', mountain: 'peak', wasteland: 'cactus',
};
/** Where props stand inside a hex, leaving the middle free for the number token. */
const PROP_SPOTS: [number, number][] = [[-0.32, -0.45], [0.3, -0.48], [-0.55, 0.02], [0.55, -0.02], [-0.28, 0.5], [0.3, 0.47]];
const SEA_RADIUS = 5.35;
/** Height, in board units, above which a 3D boat, settlement or tile stands out in stereo much less. */
const LOW = 0.1;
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
/** Floating roads are drawn this much taller than their height, to make up for looking from above. */
const TALL = 1.8;
/** The size of a floating house next to a built settlement, before HOVER.size: about as wide as the plain house it replaced. */
const HOUSE = 0.8;
/** Milliseconds between the pictures of their movement. */
const BOB_STEP = 33;

export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private camera: Camera;
  /** The 3D tiles of the illustrated look. */
  private land: Land;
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
  /* For what floats (boats, houses and roads): the board without it, a layer to see it through, and its clock. */
  private below: HTMLCanvasElement | null = null;
  private housePicture: HousePicture | null = null;
  private layer: HTMLCanvasElement | null = null;
  private ticking = 0;
  private step = 0;
  /* Set by each full drawing where roads float: the pieces that stand over them. */
  private over: Standing[] = [];
  /* Set by each full drawing: the outline of each harbor's piers on the screen, which the waves stay out of. */
  private docks: Path2D[] = [];
  /* Set by each full drawing: the outlines of the windmills on the screen, which floating roads pass behind. */
  private millAreas: { area: Path2D; box: Box }[] = [];
  /* Set by each full drawing: the harbors' labels, which in the illustrated look follow the boats. */
  private labels: { box: Box; draw: () => void }[] = [];
  /* Pictures of what keeps its shape, for the steps between full drawings. */
  private stamps = new Stamps();
  private stepping = false;
  /** `eye`: 0 draws the flat board, +0.5 or -0.5 one copy of a stereo pair (see camera.ts). */
  constructor(readonly canvas: HTMLCanvasElement, private eye = 0) {
    this.camera = new Camera(eye);
    this.ctx = canvas.getContext('2d')!;
    this.land = new Land(this.camera, DEPTH.tile, LOW, () => this.redraw());
    new ResizeObserver(() => this.resize()).observe(canvas);
    for (const r of RESOURCES) resourceImage(r).addEventListener('load', () => this.redraw());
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
      // The 3D boat's mast reaches higher than the picture of the simple look.
      points.push([x, y, illustrated() ? 1.05 : 0.75]);
      if (illustrated()) {
        const [rx, ry] = this.rateSpot(harbor.edge);
        points.push([rx - RATE_WIDE, ry - RATE_TALL], [rx + RATE_WIDE, ry + RATE_TALL]);
      } else points.push([x - 0.65, y + 0.55], [x + 0.65, y + 0.55]);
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

  /** Where the illustrated look writes a harbor's rate: on the water beside its boat. */
  private rateSpot(edge: number): [number, number] {
    const { edges, hexes } = this.state!.board;
    return rateSpot(this.harborSpot(edge), hexes[edges[edge]!.hexes[0]!]!, hexes);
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
    // The window may have changed size without word of it yet, and the drag counts in its new pixels.
    if (this.canvas.clientWidth !== this.width || this.canvas.clientHeight !== this.height) this.resize();
    const got = this.camera.look(zoom, panX, panY);
    this.redraw();
    return got;
  }

  /** How far the board is dragged now, in pixels. */
  get drag() { return this.camera.drag; }

  /** Screen position (CSS pixels inside the canvas) of a board feature. */
  screen(spot: Spot): Point {
    const board = this.state!.board;
    const at = (x: number, y: number, z: number) => this.camera.project(x, y, 0, z);
    if (spot.kind === 'vertex') return at(board.vertices[spot.id]!.x, board.vertices[spot.id]!.y, DEPTH.marker);
    if (spot.kind === 'hex') return at(board.hexes[spot.id]!.x, board.hexes[spot.id]!.y, DEPTH.token);
    const e = board.edges[spot.id]!;
    const a = board.vertices[e.a]!, b = board.vertices[e.b]!;
    if (this.paved()) return this.aloft((a.x + b.x) / 2, (a.y + b.y) / 2, FLOAT, DEPTH.trail);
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
    this.path(circle(x, y, radius), h, z);
    this.ctx.fillStyle = fill;
    this.ctx.fill();
  }

  /** The number token of the simple look: a flat cream disc. */
  private token(h: Hex, number: number) {
    const c = this.ctx;
    this.disc(h.x + 0.04, h.y + 0.05, 0.31, 'rgba(16,32,44,.28)', 0, DEPTH.tile);
    this.disc(h.x, h.y, 0.31, '#fbf3dc', 0.04, DEPTH.token);
    const p = this.camera.project(h.x, h.y, 0.04, DEPTH.token);
    const hot = number === 6 || number === 8;
    c.fillStyle = hot ? '#b7283a' : '#26333d';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `700 ${p.scale * 0.31}px Georgia, serif`;
    c.fillText(String(number), p.x, p.y - p.scale * 0.04);
    const pips = 6 - Math.abs(7 - number);
    for (let i = 0; i < pips; i++) c.fillRect(p.x + (i - (pips - 1) / 2) * p.scale * 0.065 - p.scale * 0.018, p.y + p.scale * 0.14, p.scale * 0.036, p.scale * 0.036);
  }

  /** The number token of the illustrated look: a wooden chit, its number and pips lying flat on its top. */
  private coin(h: Hex, number: number) {
    const c = this.ctx;
    // The ground under it can be higher than the tile's edge.
    const { height, out } = this.land.rest(h);
    // In stereo its foot lies on the ground, and its top stands out no more than its own small height.
    const depth = (up: number) => DEPTH.tile + out + coinDepth(up);
    this.disc(h.x + 0.05, h.y + 0.06, 0.32, 'rgba(0,0,0,.3)', height, depth(0));
    for (const { radius, height: up, fill, edge } of COIN) {
      this.path(circle(h.x, h.y, radius), height + up, depth(up));
      if (typeof fill === 'string') c.fillStyle = fill;
      else {
        const left = this.camera.project(h.x - radius, h.y, height + up, depth(up));
        const right = this.camera.project(h.x + radius, h.y, height + up, depth(up));
        const across = c.createLinearGradient(left.x, left.y, right.x, right.y);
        for (const [at, colour] of fill) across.addColorStop(at, colour);
        c.fillStyle = across;
      }
      c.fill();
      if (edge) {
        c.strokeStyle = edge;
        c.lineWidth = this.camera.project(h.x, h.y, height, depth(0)).scale * 0.008;
        c.stroke();
      }
    }
    // Drawn in hundredths of a board unit, on the plane of the top.
    const at = (x: number, y: number) => this.camera.project(h.x + x, h.y + y, height + COIN_TOP, depth(COIN_TOP));
    const middle = at(0, 0), east = at(0.1, 0), south = at(0, 0.1);
    c.save();
    c.transform((east.x - middle.x) / 10, (east.y - middle.y) / 10, (south.x - middle.x) / 10, (south.y - middle.y) / 10, middle.x, middle.y);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = '700 31px Georgia, serif';
    const pips = 6 - Math.abs(7 - number);
    const figures = (colour: string, offset: number) => {
      c.fillStyle = colour;
      c.fillText(String(number), offset, offset - 4);
      for (let i = 0; i < pips; i++) c.fillRect((i - (pips - 1) / 2) * 6.6 + offset - 1.8, 15.5 + offset - 1.8, 3.6, 3.6);
    };
    // A light copy just below and to the right makes them look carved in.
    figures('rgba(255,240,205,.8)', 1.1);
    figures(number === 6 || number === 8 ? '#9c1f1f' : '#3b2412', 0);
    c.restore();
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
    // A canvas with no pixels (hidden, or no height) can't be copied: drawImage would throw below.
    if (!s || !this.width || !hasPixels(this.canvas)) return;
    let busy = false;
    const progress = (start: number, duration: number) => {
      // With animations off, everything is already where it ends up.
      const k = still() ? 1 : Math.min(1, (now - start) / duration);
      if (k < 1) busy = true;
      return k;
    };
    const { board } = s;

    // Sea, shallows, beach.
    this.path(this.seaOutline());
    const night = isDark();
    c.fillStyle = night ? '#1d5b82' : '#3f9ccb';
    c.fill();
    c.lineWidth = 3;
    c.strokeStyle = night ? '#154566' : '#2b7fae';
    c.stroke();
    c.fillStyle = night ? '#2a7399' : '#6fc0dc';
    for (const h of board.hexes) { this.path(this.hexPoints(h.x, h.y, 1.3), 0, DEPTH.shallows); c.fill(); }
    for (const h of board.hexes) { this.path(this.hexPoints(h.x, h.y, 1.12), 0, DEPTH.beach); c.fillStyle = night ? '#cbb985' : '#efdca6'; c.fill(); }

    // Tiles. In the illustrated look the 3D land stands on them.
    const relief = illustrated();
    for (const h of board.hexes) {
      const [light, dark] = relief ? tile(h.terrain).floor : TERRAIN_COLORS[h.terrain];
      const top = this.camera.project(h.x, h.y - 1), bottom = this.camera.project(h.x, h.y + 1);
      const gradient = c.createLinearGradient(0, top.y, 0, bottom.y);
      gradient.addColorStop(0, light);
      gradient.addColorStop(1, dark);
      this.path(this.hexPoints(h.x, h.y, 0.95), 0, DEPTH.tile);
      c.fillStyle = gradient;
      c.fill();
      if (!relief) this.highlight(h);
    }
    this.docks = [];
    if (relief) {
      // The piers come before the land, which hides them where it stands in front.
      for (const { edge } of board.harbors) {
        const a = board.vertices[board.edges[edge]!.a]!, b = board.vertices[board.edges[edge]!.b]!;
        const [x, y] = this.harborSpot(edge);
        const shapes = pierShapes([a.x, a.y], [b.x, b.y], [x, y], [EYE[0] - x, EYE[1] - y, EYE[2]]);
        this.standing(x, y, shapes, DEPTH.beach);
        this.docks.push(this.outline(x, y, shapes.filter((shape) => shape.stroke), DEPTH.beach));
      }
      // So do the shadows of what hovers. They keep still while the houses bob, so they need no repainting.
      for (const id of this.floating()) this.mark(board.vertices[id]!.x, board.vertices[id]!.y, HOVER.size);
      const chosen = this.chosen();
      // The chosen one is as big as a built one, and so is what lies under it.
      if (chosen) this.mark(chosen.x, chosen.y, 1 / HOUSE);
      this.land.draw(c, board.hexes, this.width, this.height);
      for (const h of board.hexes) this.highlight(h);
    }

    // Harbors: a boat with the rate, and in the simple look two piers. The 3D boats bob, so they are drawn with what moves.
    const boats = illustrated();
    this.labels = [];
    for (const harbor of board.harbors) {
      const e = board.edges[harbor.edge]!;
      const a = board.vertices[e.a]!, b = board.vertices[e.b]!;
      const [x, y] = this.harborSpot(harbor.edge);
      for (const v of boats ? [] : [a, b]) {
        const p = this.camera.project(v.x, v.y, 0, DEPTH.pier), q = this.camera.project(x, y, 0, DEPTH.shallows);
        c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(q.x, q.y);
        c.strokeStyle = '#8a6236'; c.lineWidth = p.scale * 0.09; c.stroke();
      }
      if (!boats) this.sprite('boat', x, y, harborColor(harbor.type), 0, 1, DEPTH.shallows);
      const [rateX, rateY] = boats ? this.rateSpot(harbor.edge) : [x, y + 0.3];
      const p = this.camera.project(rateX, rateY, 0, DEPTH.label);
      const reach = Math.max(9, p.scale * 0.24) * 3;
      this.labels.push({ box: { left: p.x - reach, right: p.x + reach, top: p.y - reach, bottom: p.y + reach }, draw: () => {
        const c = this.ctx;
        const icon = harbor.type !== 'any' && illustrated() ? resourceImage(harbor.type) : null;
        const text = harbor.type === 'any' ? '3:1' : icon ? '2:1' : `2:1 ${RESOURCE_EMOJI[harbor.type]}`;
        const size = Math.max(9, p.scale * 0.24);
        c.font = `600 ${size}px system-ui, sans-serif`;
        const side = icon ? size * 1.35 : 0, gap = icon ? size * 0.2 : 0;
        const w = c.measureText(text).width + gap + side + size * 0.8;
        c.fillStyle = '#fdf8ea';
        c.beginPath(); c.roundRect(p.x - w / 2, p.y - size * 0.7, w, size * 1.4, size * 0.5); c.fill();
        c.fillStyle = '#26333d'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText(text, p.x - (gap + side) / 2, p.y + 1);
        if (icon?.complete) c.drawImage(icon, p.x + w / 2 - size * 0.4 - side, p.y - side / 2, side, side);
      } });
    }

    // Number tokens lie flat.
    for (const h of board.hexes) {
      if (h.number === null) continue;
      if (relief) this.coin(h, h.number);
      else this.token(h, h.number);
    }

    // In the illustrated look, built roads are stone causeways lying on the ground.
    const paved = this.paved();
    const laid: Road[] = [];
    this.over = [];
    s.trails.forEach((owner, id) => {
      if (owner === null) return;
      const start = this.drops.get(`edge${id}`);
      const k = start === undefined ? 1 : progress(start, 450);
      // A new one comes down from the height it was chosen at.
      const up = (1 - ease(k)) * FLOAT;
      if (paved) laid.push({ id, color: PLAYER_COLORS[owner]!, floor: () => up, shine: 0 });
      else this.trail(id, PLAYER_COLORS[owner]!, (1 - ease(k)) * 1.2, Math.min(1, k * 3));
    });
    if (this.glow) {
      const k = progress(this.glow.start, 1800);
      c.save();
      c.shadowColor = '#fff';
      c.shadowBlur = 18 * Math.sin(k * Math.PI);
      if (k >= 1) this.glow = null;
      else if (paved) {
        for (const road of laid) if (this.glow.edges.includes(road.id)) road.shine = Math.sin(k * Math.PI) * 0.6;
      }
      else for (const id of this.glow.edges) this.trail(id, this.glow.color, 0.06 * Math.sin(k * Math.PI));
      c.restore();
    }
    if (laid.length) {
      c.save();
      const corners = this.corners(laid);
      this.roadShadows(c, laid, corners);
      this.pave(c, laid, corners, DEPTH.tile + 0.02);
      c.restore();
    }
    // The windmills stand in front of the roads behind them; their sails follow with what moves.
    if (relief) this.land.mills(c, board.hexes);
    this.millAreas = relief ? board.hexes.filter((h) => h.terrain === 'field').map((h) => ({ area: this.outline(h.x, h.y, mill, DEPTH.tile), box: this.around(h.x, h.y, 1, 0.8) })) : [];

    // Everything that stands up, far to near.
    const standing: { y: number; draw: () => void }[] = [];
    for (const h of relief ? [] : board.hexes) {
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
      // The settlement that is about to become a city makes room for it.
      if (illustrated() && this.ghost?.kind === 'vertex' && this.ghost.id === id) return;
      const v = board.vertices[id]!;
      const start = this.drops.get(`vertex${id}`);
      const k = start === undefined ? 1 : progress(start, 550);
      const piece = { x: v.x, y: v.y + 0.05, draw: () => {
        if (k < 1) this.disc(v.x, v.y, 0.15 + k * 0.5, `rgba(255,255,255,${0.5 * (1 - k)})`, 0, DEPTH.tile);
        const up = (1 - ease(k)) * 1.4;
        if (b.type === 'settlement' && illustrated()) this.settlement(v.x, v.y, PLAYER_COLORS[b.player]!, up);
        else if (illustrated()) this.city(v.x, v.y, PLAYER_COLORS[b.player]!, up);
        else this.sprite(b.type, v.x, v.y + 0.12, PLAYER_COLORS[b.player], up, 1, DEPTH.piece);
      } };
      // Floating roads pass under the houses, so these wait until the roads are drawn.
      if (paved) this.over.push(piece);
      else standing.push(piece);
    });
    {
      const to = board.hexes[s.raider]!;
      let x = to.x, y = to.y + 0.3, lift = 0;
      // The 3D one stands on the land, which is higher on some tiles.
      let ground = relief ? this.land.rest(to).height : 0;
      if (this.raiderMove) {
        const k = progress(this.raiderMove.start, 700);
        const from = board.hexes[this.raiderMove.from]!;
        x = from.x + (to.x - from.x) * ease(k);
        y = from.y + 0.3 + (to.y - from.y) * ease(k);
        lift = Math.sin(k * Math.PI) * 1.2;
        if (relief) ground += (this.land.rest(from).height - ground) * (1 - ease(k));
        if (k === 1) this.raiderMove = null;
      }
      if (relief) standing.push({ y, draw: () => this.raider(x + STAND[0], y - 0.3 + STAND[1], ground, lift) });
      else standing.push({ y, draw: () => this.sprite('raider', x + 0.22, y, undefined, lift, 1, DEPTH.piece) });
    }
    standing.sort((a, b) => a.y - b.y).forEach((item) => item.draw());
    if (!boats) this.labels.forEach(({ draw }) => draw());

    this.step = Math.floor(now / BOB_STEP);
    this.stamps.renew();
    // Keep the board as it is now, so that bobbing only redraws what lies on it, and the piers can be laid over the waves.
    if (relief || (this.moving() && !still())) this.below = copy(this.below, this.canvas);
    if (this.moving() && !still()) this.bob();
    this.spots();
    if (busy) this.redraw();
  }

  /** The harbors' boats on their water, far to near, and then the rates. */
  private boats() {
    const time = still() ? 0 : (this.step * BOB_STEP) / 1000;
    this.state!.board.harbors
      .map((harbor, i) => ({ at: this.harborSpot(harbor.edge), i, colour: boatColor(harbor.type), phase: i * 1.7 }))
      .sort((a, b) => a.at[1] - b.at[1])
      .forEach(({ at: [x, y], i, colour, phase }) => {
        const box = this.around(x, y, 0.75, 0.6);
        if (box.right < 0 || box.left > this.width || box.bottom < 0 || box.top > this.height) return;
        const view = this.camera.towards(x, y), dock = this.docks[i];
        const shapes = boatShapes(time, colour, view, phase, this.stepping);
        // From the water up: the boat's shadow and waves, the piers, the boat.
        this.standing(x, y, [boatShadow(), ...shapes.slice(0, FOAM)], DEPTH.shallows);
        if (dock) this.uncover(dock, `pier ${i}`, box);
        this.standing(x, y, shapes.slice(FOAM), DEPTH.shallows);
        if (!this.stepping) return;
        // The rest of the boat keeps its shape, and only rises and sinks.
        const down = (rise: number) => this.camera.project(x, y, 0.2 + rise).y - this.camera.project(x, y, 0.2).y;
        this.stamps.put(this.ctx, `boat ${i}`, this.around(x, y, 0.45, 0.6), (on) => this.standing(x, y, boatBody(colour, view), DEPTH.shallows, 0, on),
          down(boatRise(time, phase)), Math.abs(down(MOST_RISE)));
      });
    this.labels.forEach(({ box, draw }, i) => this.same(`label ${i}`, box, draw));
  }

  /** The part of the screen that something takes that stands here, this far to each side and this tall. */
  private around(x: number, y: number, reach: number, tall: number): Box {
    const corners = [-reach, reach].flatMap((dx) => [-reach, reach].flatMap((dy) => [0, tall].map((up) => this.camera.project(x + dx, y + dy, up))));
    const xs = corners.map((p) => p.x), ys = corners.map((p) => p.y);
    // A little more, for outlines and for the stereo depth.
    const more = 3 + corners[0]!.scale * 0.05;
    return { left: Math.min(...xs) - more, right: Math.max(...xs) + more, top: Math.min(...ys) - more, bottom: Math.max(...ys) + more };
  }

  /** Paint something that looks the same until the next full drawing: between those, a picture of it does. */
  private same(key: string, box: Box, paint: () => void) {
    if (!this.stepping) return paint();
    this.stamps.put(this.ctx, key, box, (on) => {
      const board = this.ctx;
      this.ctx = on;
      try { paint(); } finally { this.ctx = board; }
    });
  }

  /** The illustrated look's built settlement, `up` board units above the ground its shadow stays on. */
  private settlement(x: number, y: number, color: string, up = 0) {
    this.standing(x, y, settlementShadow(), DEPTH.tile);
    this.standing(x, y, settlementShapes(color, this.camera.towards(x, y)), DEPTH.tile, up);
  }

  /** The illustrated look's city, `up` board units above the ground its shadow stays on. */
  private city(x: number, y: number, color: string, up = 0, c = this.ctx) {
    this.standing(x, y, cityShadow(), DEPTH.tile, 0, c);
    this.standing(x, y, cityShapes(color, this.camera.towards(x, y)), DEPTH.tile, up, c);
  }

  /** The illustrated look's raider, on land of this height and `up` above it while it moves. */
  private raider(x: number, y: number, ground: number, up: number) {
    this.standing(x, y, raiderShadow(), DEPTH.tile, ground);
    this.standing(x, y, raiderShapes([EYE[0] - x, EYE[1] - y, EYE[2] - ground - up]), DEPTH.tile, ground + up);
  }

  /**
   * Paint something that stands at a place on the map, each of its points through the camera. `rests`
   * is how far what it stands on is out in stereo, and `up` lifts it off that, in board units.
   */
  private standing(x: number, y: number, shapes: Shape[], rests: number, up = 0, c = this.ctx) {
    this.shapes(c, shapes, ([dx, dy, height]) =>
      // The camera adds half the height to the stereo depth: take that off, so tall parts pop out only a little.
      this.camera.project(x + dx, y + dy, height + up, rests + houseDepth(height, LOW) - (height + up) * 0.5));
  }

  /** The area that standing shapes cover on the screen. */
  private outline(x: number, y: number, shapes: Pick<Shape, 'points'>[], rests: number) {
    const path = new Path2D();
    for (const { points } of shapes) {
      const spots = points.map(([dx, dy, height]) => this.camera.project(x + dx, y + dy, height, rests + houseDepth(height, LOW) - height * 0.5));
      // All the same way round, so that where two overlap counts as inside.
      const area = spots.reduce((sum, p, i) => { const q = spots[(i + 1) % spots.length]!; return sum + p.x * q.y - q.x * p.y; }, 0);
      if (area < 0) spots.reverse();
      spots.forEach((p, i) => (i ? path.lineTo(p.x, p.y) : path.moveTo(p.x, p.y)));
      path.closePath();
    }
    return path;
  }

  /** Bring back the still board in this area, which lies in `box`, over what was just painted there. */
  private uncover(area: Path2D, key: string, box: Box) {
    this.same(key, box, () => {
      if (!this.below) return;
      const c = this.ctx;
      c.save();
      c.clip(area);
      c.drawImage(this.below, 0, 0, this.width, this.height);
      c.restore();
    });
  }

  /** Paint flat shapes, each point where `place` puts it on the screen. */
  private shapes(c: CanvasRenderingContext2D, shapes: Shape[], place: (point: Shape['points'][number]) => Point, thinnest = 0.5) {
    c.lineJoin = 'round';
    for (const { points, fill, stroke, width = 0 } of shapes) {
      c.beginPath();
      let scale = 0;
      points.forEach((point, i) => {
        const p = place(point);
        scale = p.scale;
        i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y);
      });
      c.closePath();
      if (fill) { c.fillStyle = fill; c.fill(); }
      if (stroke) { c.strokeStyle = stroke; c.lineWidth = Math.max(thinnest, width * scale); c.stroke(); }
    }
  }

  /** A tile that can be picked is lit up. */
  private highlight(h: Hex) {
    if (!this.highlights.hexes.includes(h.id)) return;
    const c = this.ctx;
    this.path(this.hexPoints(h.x, h.y, 0.95), 0, DEPTH.tile);
    c.fillStyle = this.ghost?.kind === 'hex' && this.ghost.id === h.id ? 'rgba(255,255,255,.55)' : 'rgba(255,255,255,.2)';
    c.fill();
    c.strokeStyle = '#fff';
    c.lineWidth = 2;
    c.stroke();
  }

  /** What is drawn over the still board: the turning windmills, the 3D boats, legal spots and the tentative piece. */
  private spots() {
    const { board, buildings } = this.state!;
    const sails = () => this.land.sails(this.ctx, board.hexes, still() ? 0 : (this.step * BOB_STEP) / 1000);
    if (illustrated()) {
      sails();
      this.boats();
    }
    const floating = this.floating();
    const chosen = this.chosen();
    const paved = this.paved();
    if (paved && (this.highlights.edges.length || this.ghost?.kind === 'edge')) {
      this.roads();
      // The windmills stand in front of the floating roads too.
      this.millAreas.forEach(({ area, box }, i) => this.uncover(area, `mill ${i}`, box));
      sails();
    }
    this.over.forEach(({ x, y, draw }, i) => this.same(`building ${i}`, this.around(x, y, 0.5, 0.65), draw));
    for (const id of this.highlights.vertices) {
      if (!floating.includes(id) && board.vertices[id] !== chosen) this.marker(board.vertices[id]!.x, board.vertices[id]!.y);
    }
    for (const id of paved ? [] : this.highlights.edges) {
      const e = board.edges[id]!;
      this.marker((board.vertices[e.a]!.x + board.vertices[e.b]!.x) / 2, (board.vertices[e.a]!.y + board.vertices[e.b]!.y) / 2);
    }
    if (floating.length) this.houses(floating.map((id) => board.vertices[id]!));
    if (this.ghost?.kind === 'edge' && !paved) this.trail(this.ghost.id, this.ghostColor, 0.1, 0.85);
    if (this.ghost?.kind === 'vertex') {
      const v = board.vertices[this.ghost.id]!;
      const type = buildings[this.ghost.id] ? 'city' : 'settlement';
      // As it will stand once built, only a little above the ground and see-through.
      if (chosen) this.veil(0.85, (l) => this.standing(v.x, v.y, settlementShapes(this.ghostColor, this.camera.towards(v.x, v.y)), DEPTH.tile, 0.15, l));
      else if (illustrated()) this.veil(0.85, (l) => this.city(v.x, v.y, this.ghostColor, 0.1, l));
      else this.sprite(type, v.x, v.y + 0.12, this.ghostColor, 0.15, 0.85, DEPTH.ghost);
    }
  }

  /** The illustrated look, flat board and stereo alike: roads are paved, and float while one is chosen. */
  private paved() { return illustrated(); }

  private moving() {
    // The boats of the illustrated look are always afloat.
    if (illustrated() && this.state?.board.harbors.length) return true;
    if (this.floating().length) return true;
    return this.paved() && (this.highlights.edges.length > 0 || this.ghost?.kind === 'edge');
  }

  /** Where something that floats at this height appears, standing out of the board only a little. */
  private aloft(x: number, y: number, height: number, z: number, floor = FLOAT): Point {
    return this.camera.project(x, y, height * TALL, z + houseDepth(height, floor) - height * TALL * 0.5);
  }

  /** The floating roads, while one is being chosen: where one can go, and fainter than the pick. */
  private roads() {
    const { board, trails } = this.state!;
    const time = still() ? 0 : this.step * BOB_STEP;
    const float = (id: number): Road => ({ id, color: this.ghostColor, floor: (x, y) => waveHeight(x, y, time), shine: 0 });
    const chosen = this.ghost?.kind === 'edge' && trails[this.ghost.id] === null ? this.ghost.id : -1;
    const picked = chosen < 0 ? [] : [float(chosen)];
    const open = this.highlights.edges.filter((id) => id !== chosen).map(float);
    const all = [...picked, ...open], corners = this.corners(all);
    this.roadShadows(this.ctx, all, corners);
    this.veil(0.85, (l) => this.pave(l, picked, [], DEPTH.trail));
    // A junction always has a road in it that isn't picked, so it is as faint as those.
    this.veil(0.55, (l) => this.pave(l, open, corners, DEPTH.trail));
  }

  /** What stands on the ends of an edge, which its road stops short of. */
  private ends(id: number): [Built, Built] {
    const { board, buildings } = this.state!;
    const e = board.edges[id]!;
    return [buildings[e.a]?.type ?? false, buildings[e.b]?.type ?? false];
  }

  /** Where some roads meet with no building between them. */
  private corners(roads: Road[]): Corner[] {
    const { board, buildings } = this.state!;
    return meetings(board.edges, roads, (vertex) => Boolean(buildings[vertex])).flatMap((corner) => {
      // A new road brings its own side of the junction down with it. Until it lands, two that were there keep theirs.
      const lying = corner.roads.filter((road) => road.floor(0, 0) === 0);
      return lying.length > 1 && lying.length < corner.roads.length ? [{ ...corner, roads: lying }, { ...corner, landing: true }] : [corner];
    });
  }

  /** The other end of a road that ends at this corner of the map. */
  private beyond(vertex: number, id: number) {
    const { edges, vertices } = this.state!.board;
    return vertices[edges[id]!.a === vertex ? edges[id]!.b : edges[id]!.a]!;
  }

  private roadShadows(c: CanvasRenderingContext2D, roads: Road[], corners: Corner[]) {
    const { edges, vertices } = this.state!.board;
    // All in one go, so that no line shows where a road's shadow goes on in that of a junction.
    c.beginPath();
    for (const outline of [
      ...roads.map(({ id }) => roadShadow(vertices[edges[id]!.a]!, vertices[edges[id]!.b]!, this.ends(id))),
      ...corners.map(({ vertex, roads }) => junctionShadow(vertices[vertex]!, roads.map(({ id }) => this.beyond(vertex, id)))),
    ]) {
      outline.forEach(([x, y], i) => {
        const p = this.camera.project(x, y, 0, DEPTH.tile);
        if (i) c.lineTo(p.x, p.y);
        else c.moveTo(p.x, p.y);
      });
      c.closePath();
    }
    c.fillStyle = 'rgba(0,0,0,.2)';
    c.fill();
  }

  /** Draw the stones of some roads and junctions, at the stereo depth of what they rest on or float over. */
  private pave(l: CanvasRenderingContext2D, roads: Road[], corners: Corner[], z: number) {
    const { board } = this.state!;
    const pieces = roads.flatMap(({ id, color, floor, shine }) => {
      const e = board.edges[id]!;
      return causeway(board.vertices[e.a]!, board.vertices[e.b]!, color, this.ends(id))
        .map((piece) => ({ piece, shine, floor: floor(...piece.centre) }));
    });
    for (const { vertex, roads, landing } of corners) {
      const arms = roads.map(({ id, color }) => ({ to: this.beyond(vertex, id), colour: color }));
      for (const { piece, arm } of junction(board.vertices[vertex]!, arms)) {
        const own = arm === null ? roads : [roads[arm]!];
        const floor = Math.max(...own.map((road) => road.floor(...piece.centre)));
        if (!landing || floor > 0) pieces.push({ piece, shine: Math.max(...own.map((road) => road.shine)), floor });
      }
    }
    pieces.sort((a, b) => a.piece.centre[1] - b.piece.centre[1]);
    l.lineJoin = 'round';
    l.strokeStyle = 'rgba(30,15,0,.5)';
    for (const { piece, shine, floor } of pieces) {
      // Only the floating height is drawn taller; the stones keep their true size.
      const put = ([x, y, up]: [number, number, number]) => this.aloft(x, y, floor + up / TALL, z, floor);
      const low = piece.low.map(put), high = piece.high.map(put);
      l.lineWidth = Math.max(0.4, low[0]!.scale * 0.006);
      const face = (points: Point[], colour: string, light: number) => {
        l.beginPath();
        points.forEach((p, i) => (i ? l.lineTo(p.x, p.y) : l.moveTo(p.x, p.y)));
        l.closePath();
        l.fillStyle = tint(colour, light + shine);
        l.fill();
        l.stroke();
      };
      for (const { from, light } of piece.sides) {
        const to = (from + 1) % low.length;
        face([low[from]!, low[to]!, high[to]!, high[from]!], piece.colour, light);
      }
      face(high, piece.top, TOP_LIGHT);
    }
  }

  /** Draw on a spare layer, then lay that over the board so that the board shows through. */
  private veil(alpha: number, paint: (layer: CanvasRenderingContext2D) => void) {
    if (!hasPixels(this.canvas)) return;
    const c = this.ctx;
    this.layer = copy(this.layer, this.canvas, false);
    const l = this.layer.getContext('2d')!;
    l.setTransform(c.getTransform());
    paint(l);
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = alpha;
    c.drawImage(this.layer, 0, 0);
    c.restore();
  }

  /** The place of the settlement being chosen, in the illustrated look: picked, but not confirmed yet. */
  private chosen(): { x: number; y: number } | null {
    const s = this.state;
    return s && illustrated() && this.ghost?.kind === 'vertex' && !s.buildings[this.ghost.id] ? s.board.vertices[this.ghost.id]! : null;
  }

  /** The spots marked with a floating house: the other places for a new settlement, in the illustrated look. */
  private floating(): number[] {
    const s = this.state;
    if (!s || !illustrated()) return [];
    const chosen = this.ghost?.kind === 'vertex' ? this.ghost.id : -1;
    return this.highlights.vertices.filter((id) => !s.buildings[id] && id !== chosen);
  }

  /** What lies on the ground under a hovering settlement: a shadow and a ring around the spot. */
  private mark(x: number, y: number, size: number) {
    const c = this.ctx;
    // Both lie on the board, so in stereo they are no nearer than the tiles.
    this.disc(x, y, 0.2 * size, 'rgba(0,0,0,.25)', 0, DEPTH.tile);
    this.path(circle(x, y, 0.25 * size), 0, DEPTH.tile);
    c.strokeStyle = 'rgba(255,255,255,.9)';
    c.lineWidth = 1.5;
    c.stroke();
  }

  /** The floating houses: the settlement that would be built, smaller and the same everywhere. */
  private houses(at: { x: number; y: number }[]) {
    const floor = lift(still() ? 0 : this.step * BOB_STEP, HOVER);
    const picture = this.house();
    if (!picture) return;
    this.veil(HOVER.opacity, (l) => {
      for (const { x, y } of [...at].sort((a, b) => a.y - b.y)) {
        const foot = this.camera.stand(x, y, DEPTH.marker + houseDepth(floor, floor), [0, 0, 0]);
        const [, down] = seen([0, 0, floor]);
        l.drawImage(picture.canvas, foot.x + picture.left, foot.y + down * foot.scale + picture.top, picture.width, picture.height);
      }
    });
  }

  /**
   * A picture of the floating house, measured from the middle of its floor. It is painted once and used for every
   * spot, as they all look alike: a settlement has too many faces to paint dozens of them for each step of the bob.
   */
  private house(): HousePicture | null {
    const ratio = this.ctx.getTransform().a;
    // Any place will do. The stereo shift of its own height differs between places by far less than a pixel.
    const foot = this.camera.stand(0, 0, 0, [0, 0, 0]);
    const key = `${this.ghostColor} ${foot.scale} ${ratio} ${HOVER.size}`;
    if (this.housePicture?.key === key) return this.housePicture;
    const size = HOVER.size * HOUSE;
    const place = ([dx, dy, up]: Shape['points'][number]): Point => {
      const [right, down] = seen([dx * size, dy * size, up * size]);
      const at = this.camera.stand(0, 0, houseDepth(up * size, 0), [0, 0, 0]);
      return { x: at.x - foot.x + right * foot.scale, y: down * foot.scale, scale: foot.scale };
    };
    const shapes = settlementShapes(this.ghostColor);
    const points = shapes.flatMap((shape) => shape.points.map(place));
    const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
    // A white line around the whole house, so that it stands out from the land behind it.
    const outline = Math.max(1, foot.scale * size * 0.02);
    const left = Math.min(...xs) - outline - 1, top = Math.min(...ys) - outline - 1;
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil((Math.max(...xs) + outline + 1 - left) * ratio);
    canvas.height = Math.ceil((Math.max(...ys) + outline + 1 - top) * ratio);
    if (!hasPixels(canvas)) return null;
    const c = canvas.getContext('2d')!;
    c.scale(ratio, ratio);
    c.translate(-left, -top);
    this.shapes(c, shapes.map(({ points }) => ({ points, stroke: '#fff' })), place, outline * 2);
    this.shapes(c, shapes, place, 0.1);
    return this.housePicture = { key, canvas, left, top, width: canvas.width / ratio, height: canvas.height / ratio };
  }

  /** Keep what floats moving, for as long as there is any to see. */
  private bob() {
    if (this.ticking) return;
    const tick = (now: number) => {
      this.ticking = 0;
      // A renderer that was replaced, or a game that is off screen, stops; drawing starts it again.
      if (!this.canvas.isConnected || !this.canvas.clientWidth || !hasPixels(this.canvas) || !this.moving() || still()) return;
      this.ticking = requestAnimationFrame(tick);
      // Both copies count the same steps of time, so what floats is always at the same height in both.
      const step = Math.floor(now / BOB_STEP);
      if (this.frame || step === this.step || !this.below) return;
      this.step = step;
      const c = this.ctx;
      c.save();
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, this.canvas.width, this.canvas.height);
      c.drawImage(this.below, 0, 0);
      c.restore();
      this.stepping = true;
      try { this.spots(); } finally { this.stepping = false; }
    };
    this.ticking = requestAnimationFrame(tick);
  }

  private marker(x: number, y: number) {
    this.disc(x, y, 0.19, 'rgba(255,255,255,.85)', 0, DEPTH.marker);
    this.disc(x, y, 0.1, this.ghostColor, 0, DEPTH.marker);
  }
}

interface HousePicture { key: string; canvas: HTMLCanvasElement; left: number; top: number; width: number; height: number }

interface Standing { x: number; y: number; draw: () => void }

interface Road {
  id: number;
  color: string;
  /** The height of the underside of its stones at a place on the map. */
  floor: (x: number, y: number) => number;
  shine: number;
}
/** A place where roads meet with no building between them. */
interface Corner {
  vertex: number;
  roads: Road[];
  /** Only draw the stones that are still coming down. */
  landing?: boolean;
}

const still = () => !animations();
const circle = (x: number, y: number, radius: number): [number, number][] =>
  Array.from({ length: 24 }, (_, i) => [x + Math.cos((i * Math.PI) / 12) * radius, y + Math.sin((i * Math.PI) / 12) * radius]);
/** A spare canvas the size of `like`, empty or holding its picture. */
function copy(into: HTMLCanvasElement | null, like: HTMLCanvasElement, picture = true): HTMLCanvasElement {
  const canvas = into ?? document.createElement('canvas');
  // Setting a size, even the same one, also wipes the canvas.
  canvas.width = like.width;
  canvas.height = like.height;
  if (picture) canvas.getContext('2d')!.drawImage(like, 0, 0);
  return canvas;
}

const ease = (k: number) => (k < 0.75 ? (k / 0.75) ** 2 : 1 - Math.sin(((k - 0.75) / 0.25) * Math.PI) * 0.08);
const harborColor = (type: HarborType) => (type === 'any' ? '#d8d2c4' : RESOURCE_COLORS[type]);
/** On the 3D boat the any-resource harbor is darker, to stand apart from the cream stripes. */
const boatColor = (type: HarborType) => (type === 'any' ? '#a49c8b' : harborColor(type));
