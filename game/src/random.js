// A seeded random source: one 32-bit state, advanced by xorshift and whitened by a multiply.
// The seed printed in the panel is the whole game: same seed, same pass, same loot, same weather.

export function createRandom(seed) {
  let s = seed >>> 0 || 0x9e3779b9;
  const next = () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s;
  };
  return {
    next,
    int(n) { return n <= 0 ? 0 : next() % n; },
    range(a, b) { return a + (next() % (b - a + 1)); },
    pick(list) { return list[next() % list.length]; },
    chance(p) { return next() / 4294967296 < p; },
    shuffle(list) {
      const a = list.slice();
      for (let i = a.length - 1; i > 0; i--) {
        const j = next() % (i + 1);
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    },
  };
}

// A second stream derived from the seed, so a region can be rebuilt without disturbing the
// order in which the pass itself was drawn.
export function streamFor(seed, ...parts) {
  let h = seed >>> 0;
  for (const p of parts) h = (Math.imul(h ^ (p | 0), 0x85ebca6b) ^ (h >>> 13)) >>> 0;
  return createRandom(h);
}
