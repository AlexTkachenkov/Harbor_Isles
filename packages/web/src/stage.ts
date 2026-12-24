/** The on-screen side of effects: flying tokens, banners, dice, shakes. */
import { longestTrail, type GameState } from '../../engine/src/index.ts';
import type { Anchor, Stage } from './effects.ts';
import { animations } from './motion.ts';
import type { Renderer } from './render/renderer.ts';
import { PLAYER_COLORS } from './theme.ts';
import { playTurnCall } from './turn-call.ts';

const reduced = () => !animations();

/** For the stereo pair: each copy looks up its own chips, and both draw the same "random" effects. */
export interface StageOptions { root?: ParentNode; random?: () => number }

export function createStage(
  layer: HTMLElement, renderer: Renderer, names: () => string[], view: () => GameState,
  { root = document, random = Math.random }: StageOptions = {},
): Stage {
  let delay = 0;
  const point = (a: Anchor) => {
    const base = layer.getBoundingClientRect();
    if (a === 'bank') return { x: base.width / 2, y: 8 };
    if ('hex' in a) {
      const p = renderer.screen({ kind: 'hex', id: a.hex });
      const canvas = renderer.canvas.getBoundingClientRect();
      return { x: p.x + canvas.left - base.left, y: p.y + canvas.top - base.top };
    }
    const chip = root.querySelector(`[data-player="${a.player}"]`)?.getBoundingClientRect();
    return chip ? { x: chip.left + chip.width / 2 - base.left, y: chip.top + chip.height / 2 - base.top } : { x: 0, y: 0 };
  };
  const spawn = (className: string, text: string, life: number) => {
    const el = document.createElement('div');
    el.className = className;
    el.textContent = text;
    layer.append(el);
    setTimeout(() => el.remove(), life);
    return el;
  };

  let endTurnCall = () => {};
  /** Said again when the person comes back to this tab, if it is still that turn. */
  const yourTurn = (player: number) => {
    if (document.hidden) {
      document.addEventListener('visibilitychange', () => {
        const s = view();
        if (s.winner === null && s.turn.player === player) yourTurn(player);
      }, { once: true });
      return;
    }
    layer.querySelector('.banner')?.remove();
    endTurnCall();
    endTurnCall = playTurnCall(layer, PLAYER_COLORS[player]!);
  };

  return {
    yourTurn,
    name: (p) => names()[p] ?? '',
    color: (p) => PLAYER_COLORS[p]!,
    fly(from, to, icon, count = 1) {
      if (reduced()) return;
      for (let i = 0; i < Math.min(count, 6); i++) {
        const a = point(from), b = point(to);
        const wait = (delay += 70) - 70;
        const el = spawn('flyer', '', 900 + wait);
        el.innerHTML = icon;
        el.animate(
          [
            { transform: `translate(${a.x}px, ${a.y}px) scale(.4)`, opacity: 0 },
            { transform: `translate(${a.x}px, ${a.y - 30}px) scale(1.3)`, opacity: 1, offset: 0.25 },
            { transform: `translate(${b.x}px, ${b.y}px) scale(.8)`, opacity: 1 },
          ],
          { duration: 800, delay: wait, easing: 'ease-in-out', fill: 'both' },
        );
        setTimeout(() => (delay = Math.max(0, delay - 70)), 900);
      }
    },
    banner(text, color = '#26333d') {
      layer.querySelector('.banner')?.remove();
      spawn('banner', text, 1600).style.background = color;
    },
    toast(text) {
      layer.querySelector('.toast')?.remove();
      spawn('toast', text, 2200);
    },
    loss(title, icon, text, color) {
      layer.querySelector('.loss')?.remove();
      const el = spawn('loss', '', 6000);
      el.style.borderColor = color;
      el.innerHTML = `<span class="loss-icon">${icon}</span><div><div class="loss-title"></div><b></b></div>`;
      // The title holds a name that a player typed, so it goes in as text.
      el.querySelector('.loss-title')!.textContent = title;
      el.querySelector('b')!.textContent = text;
    },
    dice(values) {
      endTurnCall();
      layer.querySelector('.roll')?.remove();
      const el = spawn('roll', '', 1300);
      const faces = values.map(() => el.appendChild(document.createElement('span')));
      const show = (v: number[]) => faces.forEach((f, i) => (f.textContent = '⚀⚁⚂⚃⚄⚅'[v[i]! - 1]!));
      let ticks = 0;
      const spin = () => {
        if (ticks++ >= (reduced() ? 0 : 7)) return show(values);
        show([1 + Math.floor(random() * 6), 1 + Math.floor(random() * 6)]);
        setTimeout(spin, 70);
      };
      spin();
    },
    drop: (kind, id) => renderer.drop(kind, id),
    moveRaider: (from) => renderer.moveRaider(from),
    glowTrails(player) {
      const s = view();
      if (longestTrail(s, player)) renderer.glowEdges(s.trails.flatMap((o, i) => (o === player ? [i] : [])), PLAYER_COLORS[player]!);
    },
    shake(player) {
      if (reduced()) return;
      requestAnimationFrame(() =>
        root.querySelector(`[data-player="${player}"]`)?.animate(
          [0, -6, 6, -4, 4, 0].map((x) => ({ transform: `translateX(${x}px)` })), { duration: 420 }));
    },
    celebrate() {
      if (reduced()) return;
      const width = layer.clientWidth, height = layer.clientHeight;
      for (let i = 0; i < 90; i++) {
        const el = spawn('confetti', '', 3200);
        el.style.background = PLAYER_COLORS[i % 4]!;
        const x = random() * width;
        el.animate(
          [{ transform: `translate(${x}px, -20px) rotate(0)` }, { transform: `translate(${x + (random() - 0.5) * 160}px, ${height}px) rotate(${random() * 900}deg)` }],
          { duration: 1800 + random() * 1300, easing: 'ease-in', fill: 'both' },
        );
      }
    },
  };
}
