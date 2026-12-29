/**
 * Tiles are physical ids 0 through 105. Below 104 the face is `id % 52`,
 * laid out as colour * 13 + number - 1. Ids 104 and 105 are the false jokers.
 */
export const colours = ['red', 'yellow', 'blue', 'black'] as const;
export type Colour = (typeof colours)[number];
export const symbols = {
  red: 'circle',
  yellow: 'triangle',
  blue: 'diamond',
  black: 'square',
} as const;

export const tileCount = 106;
export const faceCount = 52;
export const tiles: readonly number[] = Object.freeze(
  Array.from({ length: tileCount }, (_, id) => id),
);

export const isFalseJoker = (tile: number) => tile >= 104;
export const faceOf = (colour: Colour, number: number) =>
  colours.indexOf(colour) * 13 + number - 1;
export const colourOf = (face: number): Colour => colours[(face / 13) | 0]!;
export const numberOf = (face: number) => (face % 13) + 1;

/** The face that is wild: one above the indicator in its colour. */
export function okeyFace(indicator: number): number {
  const face = indicator % faceCount;
  return face - (face % 13) + ((face + 1) % 13);
}

export const isOkey = (tile: number, okey: number) =>
  !isFalseJoker(tile) && tile % faceCount === okey;

/** What the tile counts as. `null` is wild. A false joker is the okey's own face. */
export function playsAs(tile: number, okey: number): number | null {
  if (isFalseJoker(tile)) return okey;
  const face = tile % faceCount;
  return face === okey ? null : face;
}

export function isOrder(input: unknown): input is readonly number[] {
  return (
    Array.isArray(input) &&
    input.length === tileCount &&
    new Set(input).size === tileCount &&
    [...input].every(
      (id) =>
        Number.isInteger(id) && !Object.is(id, -0) && id >= 0 && id < tileCount,
    )
  );
}
