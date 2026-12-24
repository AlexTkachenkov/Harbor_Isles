import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { makeServer } from './http.ts';
import { Rooms } from './rooms.ts';

const port = Number(process.env.PORT ?? 8787);
const data = process.env.DATA_FILE ?? fileURLToPath(new URL('../../../data/rooms.json', import.meta.url));
const html = readFileSync(new URL('../../web/dist/index.html', import.meta.url), 'utf8');

const rooms = new Rooms(data);
const server = makeServer(rooms, () => html);
server.maxConnections = 2000;
server.listen(port, () => console.log(`Harbor Isles on http://localhost:${port}`));

// Save what is still waiting on every way out, a crash included. In a container this process is number 1, which the
// system lets ignore these signals unless they are handled; Docker would then wait 10 s and kill it.
process.on('exit', () => { if (!rooms.flush()) process.exitCode = 1; });
for (const signal of ['SIGTERM', 'SIGINT'] as const) process.on(signal, () => process.exit());
