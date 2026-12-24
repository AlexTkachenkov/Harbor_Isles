import { build } from 'esbuild';
import { writeFileSync } from 'node:fs';
const names = { B: 'B: cottage', C: 'C: side wing' };
for (const model of ['B', 'C']) {
  const out = await build({ entryPoints: ['packages/web/src/sandbox/sandbox.ts'], bundle: true, write: false, format: 'iife', target: 'es2022',
    charset: 'utf8', loader: { '.svg': 'text' }, define: { MODEL: JSON.stringify(model) } });
  const script = out.outputFiles[0].text.replaceAll('</script', '<\\/script');
  const eye = `<div class="eye"><i class="dot"></i><canvas></canvas><i class="pointer" hidden></i></div>`;
  writeFileSync(`settlements-${model}.html`, `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Settlement draft ${names[model]}</title>
<style>
body{margin:0;padding:10px;font:14px/1.4 system-ui,sans-serif;background:#10171c;color:#e9eef0}
h1{font-size:17px;margin:0 0 6px;text-align:center}
.bar{display:flex;flex-wrap:wrap;gap:6px 10px;justify-content:center;align-items:center;margin:6px 0}
button{font:inherit;min-height:34px;min-width:34px;padding:3px 10px;border-radius:8px;border:2px solid #56656f;background:#1c2830;color:inherit;cursor:pointer}
button[aria-pressed=true]{border-color:#fff;box-shadow:0 0 0 2px #fff}
.eyes{display:flex;gap:12px;justify-content:center}.eyes.cross{flex-direction:row-reverse}
.eye{position:relative;width:var(--w,420px);height:var(--w,420px)}
canvas{width:100%;height:100%;display:block;touch-action:none;background:#17405a;border-radius:10px}
.dot{position:absolute;top:5px;left:50%;width:8px;height:8px;margin-left:-4px;border-radius:50%;background:#fff;pointer-events:none}
.pointing,.pointing *{cursor:none}
.pointer{position:absolute;pointer-events:none;width:14px;height:14px;margin:-7px 0 0 -7px;border-radius:50%;background:#fff;border:2px solid #000}
.pointer[hidden]{display:none}
</style>
<h1>Settlement draft ${names[model]}</h1>
<div class="bar">
<button data-tool="house">Settlement</button><button data-tool="road">Road</button><button data-tool="erase">Erase</button>
<span>Colour</span><button data-colour="0" aria-label="Red"></button><button data-colour="1" aria-label="Blue"></button><button data-colour="2" aria-label="Orange"></button><button data-colour="3" aria-label="Purple"></button>
<button id="out" aria-label="Zoom out">−</button><span id="level">100%</span><button id="in" aria-label="Zoom in">+</button><button id="fit">Whole map</button>
<button id="sample">Sample</button><button id="clear">Clear</button>
</div>
<div class="eyes">${eye}${eye}</div>
<div class="bar">
<label><input type="checkbox" id="floating" checked> Show floating settlements (current game)</label>
<label><input type="checkbox" id="cross"> Cross-eyed view</label>
<label>Size <input type="range" id="size" min="240" max="720" value="322"></label>
</div>
<div class="bar">Click to place. Scroll or pinch to zoom, drag to move.</div>
<script>${script}</script>
</html>`);
}
