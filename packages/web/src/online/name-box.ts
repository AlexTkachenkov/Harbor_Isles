/**
 * The name box in the lobby, in both displays. A new name is sent a moment after the last key, so there is
 * no button to press, and what is being typed is never overwritten when somebody else joins.
 */
export function createNameBox(save: (name: string) => Promise<void>, wait = 700) {
  let typed: string | null = null;
  let unsent = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const box = {
    /** What the box shows, given the name the player has now. */
    value: (current: string) => typed ?? current,
    type(text: string) {
      typed = text;
      unsent = true;
      clearTimeout(timer);
      timer = setTimeout(() => void box.send(), wait);
    },
    /** Send what is typed now, if it is new. An empty box changes nothing. */
    async send() {
      clearTimeout(timer);
      const name = typed?.trim();
      if (!unsent || !name) return;
      unsent = false;
      await save(name);
    },
    /** The cursor left the box. If it was left empty, the present name comes back. */
    left() {
      if (typed !== null) typed = typed.trim() || null;
    },
    /** Forget what was typed, for another room. */
    reset() {
      clearTimeout(timer);
      typed = null;
      unsent = false;
    },
  };
  return box;
}
