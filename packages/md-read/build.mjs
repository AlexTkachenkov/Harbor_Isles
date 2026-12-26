// Puts the Markdown viewer beside the built game, so that GitHub Pages serves it at /md-read/. Runs after packages/web/build.mjs.
import { cpSync, rmSync } from 'node:fs';

const to = new URL('../web/dist/md-read/', import.meta.url);
rmSync(to, { recursive: true, force: true });
cpSync(new URL('page/', import.meta.url), to, { recursive: true });
console.log('dist/md-read/');
