import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { makeServer } from './http.ts';
import { Rooms } from './rooms.ts';

const port = Number(process.env.PORT ?? 8787);
const data = process.env.DATA_FILE ?? fileURLToPath(new URL('../../../data/rooms.json', import.meta.url));
const html = readFileSync(new URL('../../web/dist/index.html', import.meta.url), 'utf8');

const rooms = new Rooms(data);
setInterval(() => {
  try { rooms.sweep(); } catch (e) { console.error(e); }
}, 10 * 60 * 1000);
const server = makeServer(rooms, () => html);
server.maxConnections = 2000;
server.listen(port, () => console.log(`Harbor Isles on http://localhost:${port}`));
