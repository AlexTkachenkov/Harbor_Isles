// Produces one self-contained page: dist/index.html.
import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const at = (p) => fileURLToPath(new URL(p, import.meta.url));
const out = await build({ entryPoints: [at('src/main.ts')], bundle: true, write: false, format: 'esm', target: 'es2022', charset: 'utf8' });
const script = out.outputFiles[0].text.replaceAll('</script', '<\\/script');
const html = readFileSync(at('src/index.html'), 'utf8')
  .replace('/*STYLE*/', () => readFileSync(at('src/style.css'), 'utf8'))
  .replace('/*SCRIPT*/', () => script);
mkdirSync(at('dist'), { recursive: true });
// Firebase play is its own file, loaded only when no game server serves the page.
await build({ entryPoints: [at('src/online/firebase.ts')], outfile: at('dist/online.js'), bundle: true, format: 'esm', target: 'es2022', minify: true });
writeFileSync(at('dist/index.html'), html);
console.log(`dist/index.html ${(html.length / 1024).toFixed(0)} KB`);
