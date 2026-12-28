/** Small seeded generator for hand-drawn wobble and wood grain. Never used for a game. */
export function wobble(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Two decimals are enough for a drawing. */
export const round = (value: number): number => Math.round(value * 100) / 100;

/** A name that has to fit on a printed board. */
export const shortName = (name: string, limit = 12): string =>
  name.length > limit
    ? `${name.slice(0, limit - 1).replace(/[\s(.,-]+\S?$/, '')}…`
    : name;

/** Children of a drawing on paper that have no colour of their own. */
export const ink = '#16211f';
