// Produces the self-contained page dist/index.html, the same page as the beta in dist/beta_chat/, and dist/stereo/, which only sends old addresses there.
import { build } from 'esbuild';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BETA, betaPage } from './src/edition.ts';
import { movedTo } from './src/links.ts';

const at = (p) => fileURLToPath(new URL(p, import.meta.url));
const read = (p) => readFileSync(at(p), 'utf8');

/** Drawings go into the script as text. */
const loader = { '.svg': 'text' };

async function page(entry, styles, out) {
  const bundle = await build({ entryPoints: [at(entry)], bundle: true, write: false, format: 'esm', target: 'es2022', charset: 'utf8', loader });
  const script = bundle.outputFiles[0].text.replaceAll('</script', '<\\/script');
  const html = read('src/index.html')
    .replace('/*STYLE*/', () => styles.map(read).join(''))
    .replace('/*SCRIPT*/', () => script);
  writeFileSync(at(out), html);
  console.log(`${out} ${(html.length / 1024).toFixed(0)} KB`);
}

mkdirSync(at('dist/stereo'), { recursive: true });
await page('src/main.ts', ['src/style.css', 'src/stereo/stereo.css', 'src/stereo/game.css', 'src/stereo/duo.css', 'src/stereo/short.css'], 'dist/index.html');
// Stereo had a page of its own until 25 December 2026; old links and bookmarks are sent on.
writeFileSync(at('dist/stereo/index.html'), `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Harbor Isles</title></head>
<body><p><a href="../?view=stereo">Harbor Isles in stereo</a></p>
<script>${movedTo}
location.replace(movedTo(location.href));</script></body></html>
`);
// The link between two phones on one seat is its own file, loaded only when they are linked.
await build({ entryPoints: [at('src/stereo/duo-link.ts')], outfile: at('dist/link.js'), bundle: true, format: 'esm', target: 'es2022', minify: true });
// Firebase play is its own file, loaded only when no game server serves the page.
await build({ entryPoints: [at('src/online/firebase.ts')], outfile: at('dist/online.js'), bundle: true, format: 'esm', target: 'es2022', minify: true });
// The beta with chat (src/edition.ts): the same page and files, told that they are the beta.
mkdirSync(at(`dist/${BETA}`), { recursive: true });
writeFileSync(at(`dist/${BETA}/index.html`), betaPage(read('dist/index.html')));
for (const file of ['link.js', 'online.js']) copyFileSync(at(`dist/${file}`), at(`dist/${BETA}/${file}`));
