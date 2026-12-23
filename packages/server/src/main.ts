import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { makeServer } from './http.ts';
import { Rooms } from './rooms.ts';

const port = Number(process.env.PORT ?? 8787);
const data = process.env.DATA_FILE ?? fileURLToPath(new URL('../../../data/rooms.json', import.meta.url));
const html = readFileSync(new URL('../../web/dist/index.html', import.meta.url), 'utf8');

makeServer(new Rooms(data), () => html).listen(port, () => console.log(`Harbor Isles on http://localhost:${port}`));
