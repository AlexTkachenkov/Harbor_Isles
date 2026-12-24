/** What both stereo copies need to agree on. No page or canvas here, so it can be tested alone. */
import type { Stage } from '../effects.ts';

/** The same "random" numbers for the same seed, so both eyes see the same confetti. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = Math.imul(a ^ (a >>> 15), a | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/** One stage that plays every effect on all the copies. Names and colours come from the first. */
export function twin(stages: Stage[]): Stage {
  const each = (play: (stage: Stage) => void) => stages.forEach(play);
  return {
    name: (p) => stages[0]!.name(p),
    color: (p) => stages[0]!.color(p),
    fly: (from, to, icon, count) => each((s) => s.fly(from, to, icon, count)),
    banner: (text, color) => each((s) => s.banner(text, color)),
    yourTurn: (player) => each((s) => s.yourTurn(player)),
    toast: (text) => each((s) => s.toast(text)),
    loss: (title, icon, text, color) => each((s) => s.loss(title, icon, text, color)),
    dice: (values) => each((s) => s.dice(values)),
    drop: (kind, id) => each((s) => s.drop(kind, id)),
    moveRaider: (from) => each((s) => s.moveRaider(from)),
    glowTrails: (player) => each((s) => s.glowTrails(player)),
    shake: (player) => each((s) => s.shake(player)),
    celebrate: () => each((s) => s.celebrate()),
  };
}
