/**
 * The second phone's presses on their way to the first (duo-link.ts), one at a time and in order. A finger's moves
 * and the board's zoom come faster than that, and only the latest of each matters, so an older one that is still
 * waiting makes way for it.
 */
import { readTap } from './duo-protocol.ts';

/** What a newer one replaces: 'look' or 'finger', or null for what must arrive. A finger going up must. */
function passing(text: string) {
  const tap = readTap(text);
  return tap?.do === 'look' || (tap?.do === 'finger' && tap.at) ? tap.do : null;
}

/** `put` says whether the tap went through; if not, the one before it is still waiting and it is tried again. */
export function createTapQueue(put: (text: string) => Promise<boolean>, pause = { first: 40, most: 1000 }) {
  const waiting: string[] = [];
  let busy = false;
  let stopped = false;

  async function run() {
    busy = true;
    let wait = pause.first;
    while (waiting.length && !stopped) {
      const text = waiting.shift()!;
      if (await put(text)) { wait = pause.first; continue; }
      // Back to the front, unless something newer has made it pointless.
      const kind = passing(text);
      if (!kind || !waiting.some((later) => passing(later) === kind)) waiting.unshift(text);
      await new Promise((done) => setTimeout(done, wait));
      wait = Math.min(wait * 2, pause.most); // the first phone may be asleep
    }
    busy = false;
  }

  return {
    add(text: string) {
      const kind = passing(text);
      if (kind) {
        for (let i = waiting.length - 1; i >= 0 && passing(waiting[i]!); i--) if (passing(waiting[i]!) === kind) waiting.splice(i, 1);
      }
      waiting.push(text);
      if (!busy) void run();
    },
    stop() { stopped = true; },
  };
}
