/** A fair number from 0 to `sides - 1`, from the browser's cryptographic source. */
export function randomBelow(sides: number): number {
  const limit = Math.floor(2 ** 32 / sides) * sides;
  const buffer = new Uint32Array(1);
  do crypto.getRandomValues(buffer);
  while (buffer[0]! >= limit);
  return buffer[0]! % sides;
}
