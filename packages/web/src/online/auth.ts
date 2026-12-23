/**
 * Who the player is. Today every player is a guest (anonymous sign-in). Seats are tied to the
 * user id, so adding Google sign-in later means adding a function here: linking a Google account
 * to the guest keeps the same id and therefore the same seat.
 */
import { browserSessionPersistence, setPersistence, signInAnonymously, type Auth } from 'firebase/auth';

export async function signInAsGuest(auth: Auth): Promise<string> {
  // Per tab: a reload keeps the seat, and two tabs are two players.
  await setPersistence(auth, browserSessionPersistence);
  await auth.authStateReady();
  return (auth.currentUser ?? (await signInAnonymously(auth)).user).uid;
}
