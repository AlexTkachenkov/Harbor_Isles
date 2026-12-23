import { t } from './i18n/index.ts';
import { Renderer } from './render/renderer.ts';
import { LocalSession, type Saved } from './session/local.ts';
import { PLAYER_COLORS } from './theme.ts';
import { GameUI } from './ui.ts';

const KEY = 'harbor-isles.game.v1';
const $ = (id: string) => document.getElementById(id)!;
const hot = (window as unknown as { claude?: { hot?: { data?: unknown; snapshot?: (f: () => unknown) => void; ready?: (f: (d: unknown) => void) => void } } }).claude?.hot;

let ui: GameUI | null = null;
let current: Saved | null = null;
const renderer = new Renderer($('canvas') as HTMLCanvasElement);

function load(): Saved | null {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Saved | null;
    return saved?.state?.version === 1 && saved.state.winner === null ? saved : null;
  } catch { return null; }
}
function save(saved: Saved) {
  current = saved;
  try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* private browsing: play without saving */ }
}

function begin(session: LocalSession) {
  $('menu').hidden = true;
  $('game').hidden = false;
  $('fx').innerHTML = '';
  $('log').innerHTML = '';
  ui = new GameUI(session, renderer, session.hide, menu);
}

function menu() {
  ui = null;
  $('modal').hidden = true;
  $('game').hidden = true;
  $('menu').hidden = false;
  const saved = current ?? load();
  const resumable = saved && saved.state.winner === null ? saved : null;
  $('menu').innerHTML = `
    <div class="sheet">
      <h1>${t('app.title')}</h1>
      <p>${t('app.tagline')}</p>
      <label>${t('setup.players')}
        <select id="count">${[2, 3, 4].map((n) => `<option ${n === 4 ? 'selected' : ''}>${n}</option>`).join('')}</select>
      </label>
      <div id="names">${[0, 1, 2, 3].map((i) =>
        `<input id="name${i}" maxlength="14" style="--c:${PLAYER_COLORS[i]}" value="${t('setup.name', { n: i + 1 })}">`).join('')}</div>
      <label class="check"><input type="checkbox" id="hide" checked> ${t('setup.hide')}</label>
      <button class="primary" id="start">${t('setup.start')}</button>
      ${resumable ? `<button id="resume">${t('setup.resume')}</button>` : ''}
    </div>`;
  const count = $('count') as HTMLSelectElement;
  count.onchange = () => [0, 1, 2, 3].forEach((i) => ($(`name${i}`).hidden = i >= Number(count.value)));
  $('start').onclick = () => {
    const names = Array.from({ length: Number(count.value) }, (_, i) =>
      ($(`name${i}`) as HTMLInputElement).value.trim() || t('setup.name', { n: i + 1 }));
    begin(LocalSession.create(names, ($('hide') as HTMLInputElement).checked, save));
  };
  if (resumable) $('resume').onclick = () => begin(new LocalSession(resumable, save));
}

document.addEventListener('click', (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
  if (el && ui && !(el as HTMLButtonElement).disabled) void ui.click(el);
});
$('canvas').addEventListener('pointerdown', (e) => {
  const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
  ui?.tap(e.clientX - box.left, e.clientY - box.top);
});

function start(data: unknown) {
  const kept = data as Saved | null | undefined;
  if (kept?.state) begin(new LocalSession(kept, save));
  else menu();
}
hot?.snapshot?.(() => (ui ? current : null));
if (hot?.ready) hot.ready(start);
else start(hot?.data);
