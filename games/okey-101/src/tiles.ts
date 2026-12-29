export const colours = ['red', 'yellow', 'blue', 'black'] as const;
export type Colour = (typeof colours)[number];
export const symbols = {
  red: 'circle',
  yellow: 'triangle',
  blue: 'diamond',
  black: 'square',
} as const;
export const faceCount = 52;
export const tileCount = 106;
export const tiles: readonly number[] = Object.freeze(
  Array.from({ length: tileCount }, (_, i) => i),
);
export const faceOf = (colour: Colour, n: number) =>
  13 * colours.indexOf(colour) + n - 1;
export const numberOf = (face: number) => 1 + (face % 13);
export const colourOf = (face: number) => colours[Math.floor(face / 13)]!;
export const isFalseJoker = (id: number) => id >= 104;
export const okeyFace = (indicator: number) =>
  faceOf(colourOf(indicator % 52), (numberOf(indicator) % 13) + 1);
export const isOkey = (id: number, wild: number) =>
  id % 52 === wild && !isFalseJoker(id);
export const playsAs = (id: number, wild: number) =>
  isFalseJoker(id) ? wild : isOkey(id, wild) ? null : id % 52;
export function isTile(x: unknown): x is number {
  return (
    typeof x === 'number' &&
    Number.isInteger(x) &&
    !Object.is(x, -0) &&
    x >= 0 &&
    x < tileCount
  );
}
export function isOrder(x: unknown): x is readonly number[] {
  return (
    Array.isArray(x) &&
    x.length === tileCount &&
    [...x].every(isTile) &&
    new Set(x).size === tileCount
  );
}
