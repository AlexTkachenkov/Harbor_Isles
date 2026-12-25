// Produces the self-contained page dist/index.html, and dist/stereo/, which only sends old addresses there.
// Another folder than dist/ can be given: node build.mjs FOLDER
import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gameTags, redirectTags } from './policy.ts';
import { movedTo } from './src/links.ts';

const at = (p) => fileURLToPath(new URL(p, import.meta.url));
const dist = process.argv[2] ? resolve(process.argv[2]) : at('dist');
const read = (p) => readFileSync(at(p), 'utf8');

/** Drawings go into the script as text. */
const loader = { '.svg': 'text' };

async function page(entry, styles, out) {
  const bundle = await build({ entryPoints: [at(entry)], bundle: true, write: false, format: 'esm', target: 'es2022', charset: 'utf8', loader });
  const script = bundle.outputFiles[0].text.replaceAll('</script', '<\\/script');
  const html = read('src/index.html')
    .replace('<!--POLICY-->', () => gameTags(script))
    .replace('/*STYLE*/', () => styles.map(read).join(''))
    .replace('/*SCRIPT*/', () => script);
  writeFileSync(join(dist, out), html);
  console.log(`${out} ${(html.length / 1024).toFixed(0)} KB`);
}

mkdirSync(join(dist, 'stereo'), { recursive: true });
await page('src/main.ts', ['src/style.css', 'src/stereo/stereo.css', 'src/stereo/game.css', 'src/stereo/duo.css', 'src/stereo/short.css'], 'index.html');
// Stereo had a page of its own until 25 December 2026; old links and bookmarks are sent on.
const sendOn = `${movedTo}
location.replace(movedTo(location.href));`;
writeFileSync(join(dist, 'stereo/index.html'), `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
${redirectTags(sendOn)}
<title>Harbor Isles</title></head>
<body><p><a href="../?view=stereo">Harbor Isles in stereo</a></p>
<script>${sendOn}</script></body></html>
`);
// The link between two phones on one seat is its own file, loaded only when they are linked.
await build({ entryPoints: [at('src/stereo/duo-link.ts')], outfile: join(dist, 'link.js'), bundle: true, format: 'esm', target: 'es2022', minify: true });
// Firebase play is its own file, loaded only when no game server serves the page.
await build({ entryPoints: [at('src/online/firebase.ts')], outfile: join(dist, 'online.js'), bundle: true, format: 'esm', target: 'es2022', minify: true });
