/** Stands in for firebase/app and firebase/auth in play.test.ts: every tab is an app, and so a player, of its own. */
import { initializeApp as real } from 'firebase/app';

export * from 'firebase/auth';
// Node has no session storage.
export { inMemoryPersistence as browserSessionPersistence } from 'firebase/auth';

let tabs = 0;
export const initializeApp = (config: object) => real(config, `tab${tabs++}`);
