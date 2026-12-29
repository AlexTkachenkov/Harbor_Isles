// Builds a comparison page on the game's own tiles, number tokens and settlements:
//   node .claude/skills/stereo-ab/game.mjs mockups/<name>.js mockups/<name>.html [git-ref]
// The game code is read from the ref (default origin/main, fetch first), so a checkout that is behind still shows
// what is in the game. The page holds the tile code, not pictures of it, so it stays small and self-contained.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const [comparison, out, ref = 'origin/main'] = process.argv.slice(2);
if (!out) throw new Error('usage: node game.mjs comparison.js page.html [git-ref]');
const skill = dirname(fileURLToPath(import.meta.url)), root = resolve(skill, '../../..');
const work = join(root, 'mockups/.work/game-src');
rmSync(work, { recursive: true, force: true });
mkdirSync(work, { recursive: true });
execFileSync('tar', ['-x', '-C', work], { input: execFileSync('git', ['-C', root, 'archive', ref, 'packages/web/src', 'packages/engine/src'], { maxBuffer: 1 << 28 }) });
const web = './packages/web/src';
writeFileSync(join(work, 'entry.ts'), `
export { tile } from '${web}/render/tiles/index.ts';
export { sails } from '${web}/render/tiles/field.ts';
export { showing } from '${web}/render/tiles/scene.ts';
export { COIN, COIN_TOP } from '${web}/render/coin.ts';
export { settlementShapes, settlementShadow } from '${web}/render/settlement.ts';
export { causeway, roadShadow, TOP_LIGHT, waveHeight, FLOAT } from '${web}/render/paving.ts';
export { tint } from '${web}/render/house.ts';
export { getSprite } from '${web}/render/art.ts';
export { PLAYER_COLORS } from '${web}/theme.ts';
`);
const { build } = await import(join(root, 'node_modules/esbuild/lib/main.js'));
const game = (await build({ entryPoints: [join(work, 'entry.ts')], bundle: true, write: false, format: 'iife', globalName: 'G', logLevel: 'warning' })).outputFiles[0].text;
rmSync(work, { recursive: true, force: true });

let kit = readFileSync(join(skill, 'template.html'), 'utf8').split('<!-- ============ THE COMPARISON')[0];
/** Change one place in the kit, and fail loudly if the template no longer has it. */
const patch = (from, to) => {
  if (kit.split(from).length !== 2) throw new Error(`template.html changed, cannot find: ${from}`);
  kit = kit.replace(from, () => to);
};
patch('cx = w * (middle[0] + panX), cy = h * middle[1] + w * panY', 'cx = w * ((variant.middle || middle)[0] + panX), cy = h * (variant.middle || middle)[1] + w * panY');
patch('const S = w / units * zoom', 'const S = w / (variant.units || units) * zoom');
patch("const main = canvas.getContext('2d');", "let main = canvas.getContext('2d');");
patch('    variant.draw(scene);\n', `    const later = [];
    Object.assign(scene, {
      scale: S,
      /** Painted over the solids. */
      top(fn) { later.push(fn); },
      /** A fill running from ground point a to b. */
      gradient(a, b, stops) {
        const p = P(a), q = P(b), g = main.createLinearGradient(p[0], p[1], q[0], q[1]);
        if (!g) return stops[0][1];
        for (const [at, colour] of stops) g.addColorStop(at, colour);
        return g;
      },
      /** A flat picture standing on (x, y), as the renderer puts it. */
      onPicture(x, y, sprite) { const [px, py] = P([x, y, 0]), w1 = sprite.width * S, h1 = sprite.height * S; main.drawImage(sprite.image, px - w1 / 2, py - h1, w1, h1); },
      tag(x, y, text) { const [px, py] = P([x, y, 0]); main.font = '800 ' + Math.round(w / 15) + 'px system-ui'; main.textAlign = 'center'; main.textBaseline = 'middle'; main.lineWidth = w / 70; main.strokeStyle = '#fff'; main.strokeText(text, px, py); main.fillStyle = '#1d2b35'; main.fillText(text, px, py); },
      /** Draw in hundredths of a ground unit on the level plane at (x, y, z). */
      onPlane(x, y, z, fn) {
        const o = P([x, y, z]), u = P([x + 0.1, y, z]), v = P([x, y + 0.1, z]);
        main.save();
        main.transform((u[0] - o[0]) / 10, (u[1] - o[1]) / 10, (v[0] - o[0]) / 10, (v[1] - o[1]) / 10, o[0], o[1]);
        fn(main);
        main.restore();
      },
      /** What never moves: painted once for each copy, size and view, then reused. Call it first. */
      backdrop(draw) {
        const key = [canvas.width, canvas.height, zoom, panX, panY, way].join();
        if (canvas.still?.key !== key) {
          const picture = document.createElement('canvas');
          picture.width = canvas.width;
          picture.height = canvas.height;
          const on = main;
          main = picture.getContext('2d');
          main.setTransform(ratio, 0, 0, ratio, 0, 0);
          draw();
          main = on;
          canvas.still = { key, picture };
        }
        main.drawImage(canvas.still.picture, 0, 0, w, h);
      },
    });
    variant.draw(scene);
`);
patch('    for (const face of faces) warp(main, face, ratio);\n', '    for (const fn of later) fn();\n    for (const face of faces) warp(main, face, ratio);\n');

writeFileSync(out, `${kit}<script>\n${game}</script>\n<script>\n${readFileSync(join(skill, 'game-kit.js'), 'utf8')}</script>\n<script>\n${readFileSync(comparison, 'utf8')}</script>\n</html>\n`);
console.log(`${out}: built on the game at ${ref}`);
