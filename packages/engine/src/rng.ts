/** Small seeded generator (sfc32). Its state lives in the game state so games can be replayed. */
export type RngState = [number, number, number, number];

/** A number or text is hashed to 32 bits: fine for replays and tests. Pass four random words where players must not guess it. */
export function seedRng(seed: number | string | RngState): RngState {
  if (Array.isArray(seed)) return [...seed];
  let h = 2166136261;
  for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const split = () => {
    h = (h + 0x9e3779b9) | 0;
    let t = h ^ (h >>> 16);
    t = Math.imul(t, 0x21f0aaad);
    t ^= t >>> 15;
    t = Math.imul(t, 0x735a2d97);
    return (t ^ (t >>> 15)) >>> 0;
  };
  return [split(), split(), split(), split()];
}

/** Returns an integer in [0, n) and advances the state in place. */
export function randomInt(s: RngState, n: number): number {
  const [a, b, c, d] = s;
  const t = (((a + b) | 0) + d) | 0;
  s[3] = (d + 1) | 0;
  s[0] = b ^ (b >>> 9);
  s[1] = (c + (c << 3)) | 0;
  s[2] = (((c << 21) | (c >>> 11)) + t) | 0;
  return Math.floor(((t >>> 0) / 4294967296) * n);
}

export function shuffle<T>(s: RngState, items: readonly T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(s, i + 1);
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}
