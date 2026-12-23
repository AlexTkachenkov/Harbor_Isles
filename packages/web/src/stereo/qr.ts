/**
 * A small QR code writer, enough for a join link: byte mode, error correction level M,
 * versions 1 to 10 (up to 213 bytes). No page code here, so it can be tested alone.
 */

/** Per version: error correction bytes in each block, number of blocks, data bytes in all. */
const SHAPE: [ecc: number, blocks: number, data: number][] = [
  [10, 1, 16], [16, 1, 28], [26, 1, 44], [18, 2, 64], [24, 2, 86],
  [16, 4, 108], [18, 4, 124], [22, 4, 154], [22, 5, 182], [26, 5, 216],
];
/** Where the small alignment squares are centred, per version. */
const ALIGN = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

/* Arithmetic in the field the error correction works in. */
const EXP: number[] = [];
const LOG: number[] = [];
for (let i = 0, x = 1; i < 255; i++, x = (x << 1) ^ (x & 128 ? 0x11d : 0)) {
  EXP[i] = x;
  LOG[x] = i;
}
const times = (a: number, b: number) => (a && b ? EXP[(LOG[a]! + LOG[b]!) % 255]! : 0);

/** The Reed-Solomon bytes that protect one block. */
function correction(data: number[], length: number): number[] {
  let divisor = [1];
  for (let i = 0; i < length; i++) divisor = [...divisor, 0].map((c, j) => c ^ times(divisor[j - 1] ?? 0, EXP[i]!));
  const rest = new Array<number>(length).fill(0);
  for (const byte of data) {
    const factor = byte ^ rest.shift()!;
    rest.push(0);
    for (let j = 0; j < length; j++) rest[j]! ^= times(divisor[j + 1]!, factor);
  }
  return rest;
}

/** The text as the bytes that fill the code, data and correction interleaved across blocks. */
function codewords(text: string): { version: number; bytes: number[] } {
  const input = [...new TextEncoder().encode(text)];
  const countBits = (version: number) => (version < 10 ? 8 : 16);
  const version = 1 + SHAPE.findIndex(([, , data], i) => 4 + countBits(i + 1) + input.length * 8 <= data * 8);
  if (!version) throw new Error('too long for a QR code');
  const [ecc, blocks, size] = SHAPE[version - 1]!;

  const bits: number[] = [];
  const put = (value: number, length: number) => { for (let i = length - 1; i >= 0; i--) bits.push((value >> i) & 1); };
  put(0b0100, 4); // byte mode
  put(input.length, countBits(version));
  for (const byte of input) put(byte, 8);
  put(0, Math.min(4, size * 8 - bits.length));
  put(0, (8 - (bits.length % 8)) % 8);
  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let pad = 0xec; data.length < size; pad ^= 0xec ^ 0x11) data.push(pad);

  // The last blocks take the bytes left over, one each.
  const short = Math.floor(size / blocks), longFrom = blocks - (size % blocks);
  const parts: number[][] = [];
  for (let i = 0, at = 0; i < blocks; i++) {
    const length = short + (i >= longFrom ? 1 : 0);
    parts.push(data.slice(at, (at += length)));
  }
  const checks = parts.map((part) => correction(part, ecc));
  const bytes: number[] = [];
  for (let i = 0; i <= short; i++) for (const part of parts) if (i < part.length) bytes.push(part[i]!);
  for (let i = 0; i < ecc; i++) for (const check of checks) bytes.push(check[i]!);
  return { version, bytes };
}

const MASKS: ((row: number, column: number) => boolean)[] = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (_, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

/** A value followed by its check bits (a BCH code). */
function checked(value: number, generator: number, length: number): number {
  let rest = value << length;
  for (let bit = 31 - Math.clz32(rest); bit >= length; bit = 31 - Math.clz32(rest)) rest ^= generator << (bit - length);
  return (value << length) | rest;
}

/** The finished grid for one mask: true is a dark square. */
function draw(version: number, bytes: number[], mask: number): boolean[][] {
  const size = 17 + 4 * version;
  const grid: (boolean | null)[][] = Array.from({ length: size }, () => new Array<boolean | null>(size).fill(null));
  const set = (r: number, c: number, dark: boolean) => { if (r >= 0 && c >= 0 && r < size && c < size) grid[r]![c] = dark; };
  const square = (r: number, c: number, reach: number, light: number) => {
    for (let y = -reach; y <= reach; y++) for (let x = -reach; x <= reach; x++) {
      set(r + y, c + x, Math.max(Math.abs(x), Math.abs(y)) !== light);
    }
  };
  // The three big corner squares with their light borders, then the small ones and the dotted lines.
  for (const [r, c] of [[3, 3], [3, size - 4], [size - 4, 3]] as const) {
    square(r, c, 4, 2);
    for (let i = -4; i <= 4; i++) for (const [y, x] of [[r - 4, c + i], [r + 4, c + i], [r + i, c - 4], [r + i, c + 4]] as const) set(y, x, false);
  }
  const centres = ALIGN[version - 1]!;
  for (const r of centres) for (const c of centres) if (grid[r]![c] === null) square(r, c, 2, 1);
  for (let i = 8; i < size - 8; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  // Which level and mask were used, written twice beside the corners.
  const format = checked(mask, 0x537, 10) ^ 0x5412; // level M is 00
  for (let i = 0; i < 15; i++) {
    const dark = ((format >> i) & 1) === 1;
    set(i < 6 ? i : i < 8 ? i + 1 : size - 15 + i, 8, dark);
    set(8, i < 8 ? size - 1 - i : i < 9 ? 15 - i : 14 - i, dark);
  }
  set(size - 8, 8, true);
  if (version >= 7) {
    const info = checked(version, 0x1f25, 12);
    for (let i = 0; i < 18; i++) {
      const dark = ((info >> i) & 1) === 1;
      set(Math.floor(i / 3), size - 11 + (i % 3), dark);
      set(size - 11 + (i % 3), Math.floor(i / 3), dark);
    }
  }
  // The data snakes up and down two columns at a time, from the right.
  let bit = 0, up = true;
  for (let right = size - 1; right > 0; right -= 2) {
    if (right === 6) right--; // the dotted column is skipped
    for (let step = 0; step < size; step++) {
      const r = up ? size - 1 - step : step;
      for (const c of [right, right - 1]) {
        if (grid[r]![c] !== null) continue;
        const dark = bit < bytes.length * 8 && ((bytes[bit >> 3]! >> (7 - (bit & 7))) & 1) === 1;
        bit++;
        grid[r]![c] = dark !== MASKS[mask]!(r, c);
      }
    }
    up = !up;
  }
  return grid as boolean[][];
}

/** How hard a grid would be to read: long runs, blocks, false corner marks, uneven colour. */
function penalty(grid: boolean[][]): number {
  const size = grid.length;
  let score = 0, dark = 0;
  const lines = [...grid, ...grid.map((_, c) => grid.map((row) => row[c]!))];
  for (const line of lines) {
    const text = line.map((d) => (d ? '1' : '0')).join('');
    for (const run of text.match(/0{5,}|1{5,}/g) ?? []) score += run.length - 2;
    score += 40 * (text.match(/(?=00001011101|10111010000)/g)?.length ?? 0);
  }
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) {
    if (grid[r]![c]) dark++;
    if (r && c && grid[r]![c] === grid[r - 1]![c] && grid[r]![c] === grid[r]![c - 1] && grid[r]![c] === grid[r - 1]![c - 1]) score += 3;
  }
  return score + 10 * Math.floor(Math.abs((dark * 20) / (size * size) - 10));
}

/** The QR code for a text, as rows of squares (true is dark). `mask` is only for tests. */
export function qr(text: string, mask?: number): boolean[][] {
  const { version, bytes } = codewords(text);
  if (mask !== undefined) return draw(version, bytes, mask);
  const all = MASKS.map((_, m) => draw(version, bytes, m));
  const scores = all.map(penalty);
  return all[scores.indexOf(Math.min(...scores))]!;
}

/** As a picture: black on white with the quiet margin scanners need, whatever the page's colours. */
export function qrSvg(text: string, label: string): string {
  const grid = qr(text);
  const margin = 4, side = grid.length + margin * 2;
  const path = grid.map((row, r) => row.map((dark, c) => (dark ? `M${c + margin} ${r + margin}h1v1h-1z` : '')).join('')).join('');
  return `<svg class="qr" viewBox="0 0 ${side} ${side}" shape-rendering="crispEdges" role="img" aria-label="${label}">`
    + `<rect width="${side}" height="${side}" fill="#fff"/><path d="${path}" fill="#000"/></svg>`;
}
