// Produces self-contained pages: dist/index.html, and the stereogram edition in dist/stereo/.
import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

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
await page('src/main.ts', ['src/style.css'], 'dist/index.html');
// Games on one device only, so no online.js beside it.
await page('src/stereo/main.ts', ['src/style.css', 'src/stereo/stereo.css', 'src/stereo/game.css', 'src/stereo/duo.css', 'src/stereo/short.css'], 'dist/stereo/index.html');
// The link between two phones on one seat is its own file, loaded only when they are linked.
await build({ entryPoints: [at('src/stereo/duo-link.ts')], outfile: at('dist/stereo/link.js'), bundle: true, format: 'esm', target: 'es2022', minify: true });
// Firebase play is its own file, loaded only when no game server serves the page.
await build({ entryPoints: [at('src/online/firebase.ts')], outfile: at('dist/online.js'), bundle: true, format: 'esm', target: 'es2022', minify: true });
