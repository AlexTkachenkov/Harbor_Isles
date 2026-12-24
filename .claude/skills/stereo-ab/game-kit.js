'use strict';
// The game's own elements for a comparison built with game.mjs. Every variant that uses them needs `at: [0, 0]`
// (the game camera); ground (0, 0) is the middle of the board and a tile's radius is 1.
const CAMERA = [0, 17 * Math.sin((34 * Math.PI) / 180), 17 * Math.cos((34 * Math.PI) / 180)];

function hexagon(x, y, r, z = 0) { return [0, 1, 2, 3, 4, 5].map((i) => [...hexCorner(0, 0, i).map((v, k) => v * r + [x, y][k]), z]); }

/** The number token, as renderer.ts draws it. */
function gameCoin(s, x, y, number, rest = 0) {
  s.polygon(Array.from({ length: 32 }, (_, i) => [x + 0.05 + 0.32 * Math.cos(i / 5.093), y + 0.06 + 0.32 * Math.sin(i / 5.093), rest]), 'rgba(0,0,0,.3)');
  for (const { radius, height, fill, edge } of G.COIN) {
    const z = rest + height;
    const round = Array.from({ length: 48 }, (_, i) => [x + radius * Math.cos(i * Math.PI / 24), y + radius * Math.sin(i * Math.PI / 24), z]);
    s.polygon(round, typeof fill === 'string' ? fill : s.gradient([x - radius, y, z], [x + radius, y, z], fill), edge, 0.008 * s.scale);
  }
  s.onPlane(x, y, rest + G.COIN_TOP, (c) => {
    const pips = 6 - Math.abs(7 - number);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = '700 31px Georgia, serif';
    for (const [colour, o] of [['rgba(255,240,205,.8)', 1.1], [number === 6 || number === 8 ? '#9c1f1f' : '#3b2412', 0]]) {
      c.fillStyle = colour;
      c.fillText(String(number), o, o - 4);
      for (let i = 0; i < pips; i++) c.fillRect((i - (pips - 1) / 2) * 6.6 + o - 1.8, 15.5 + o - 1.8, 3.6, 3.6);
    }
  });
}

/**
 * Real tiles, as on the board: [[terrain, x, y, number?], ...] with terrain forest, pasture, field, claypit,
 * mountain or wasteland. Neighbours are sqrt(3) apart in a row; rows are 1.5 apart. Call it first in draw().
 */
function gameBoard(s, tiles) {
  s.backdrop(() => {
    const far = [...tiles].sort((a, b) => a[2] - b[2]);
    for (const [, x, y] of far) s.polygon(hexagon(x, y, 1.04), '#f0dca8');
    for (const [terrain, x, y] of far) {
      const [light, dark] = G.tile(terrain).floor;
      s.polygon(hexagon(x, y, 0.95), s.gradient([x, y - 1, 0], [x, y + 1, 0], [[0, light], [1, dark]]));
    }
    for (const [terrain, x, y] of far) {
      const model = G.tile(terrain), eye = [CAMERA[0] - x, CAMERA[1] - y, CAMERA[2]];
      const layers = terrain === 'field' ? [...model.layers, G.sails(0.6)] : model.layers;
      for (const layer of layers) for (const f of G.showing(layer, eye)) s.polygon(f.points.map(([a, b, c]) => [a + x, b + y, c]), f.fill, f.edge, 0.008 * s.scale);
    }
    for (const [terrain, x, y, number] of far) if (number) gameCoin(s, x, y, number, G.tile(terrain).rest);
  });
}

/** A built settlement, painted over the solids. */
function gameHouse(s, x, y, colour) {
  const to = [CAMERA[0] - x, CAMERA[1] - y, CAMERA[2]], long = Math.hypot(...to);
  s.top(() => {
    for (const shape of [...G.settlementShadow(), ...G.settlementShapes(colour, to.map((v) => Math.round((v / long) * 1000) / 1000))]) {
      s.polygon(shape.points.map(([a, b, c]) => [x + a, y + b, c]), shape.fill, shape.stroke, 0.005 * s.scale);
    }
  });
}
