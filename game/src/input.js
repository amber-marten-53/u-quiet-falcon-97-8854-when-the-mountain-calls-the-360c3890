// Keyboard only, one keystroke one turn. Arrow keys and WASD and hjkl all move; the rest are
// verbs. The listener is replaced on every boot, so a restart leaves nothing behind.

const MOVES = {
  ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
  w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0],
  k: [0, -1], j: [0, 1], h: [-1, 0], l: [1, 0],
};

export function createInput(handlers) {
  function onKey(event) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const dir = MOVES[event.key];
    if (dir) {
      event.preventDefault();
      handlers.move(dir[0], dir[1]);
      return;
    }
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if (key === 'enter' || key === 'Enter') { event.preventDefault(); handlers.enter(); return; }
    if (key === 'g') { event.preventDefault(); handlers.guard(); return; }
    if (key === 'x') { event.preventDefault(); handlers.shove(); return; }
    if (key === 'f') { event.preventDefault(); handlers.brandish(); return; }
    if (key === 'e') { event.preventDefault(); handlers.interact(); return; }
    if (key === '.' || key === ' ') { event.preventDefault(); handlers.wait(); return; }
    if (key === 'r') { event.preventDefault(); handlers.restart(); return; }
  }
  window.addEventListener('keydown', onKey);
  return () => window.removeEventListener('keydown', onKey);
}
