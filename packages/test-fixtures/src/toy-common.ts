export function validateRoster(players: readonly string[], max: number): void {
  if (
    players.length < 2 ||
    players.length > max ||
    new Set(players).size !== players.length ||
    [...players].some(
      (id) => typeof id !== 'string' || id.length < 1 || id.length > 128,
    )
  ) {
    throw new Error('Invalid player roster');
  }
}

export function intent(input: unknown): Readonly<Record<string, unknown>> {
  if (
    typeof input === 'object' &&
    input !== null &&
    Object.getPrototypeOf(input) === Object.prototype
  ) {
    return input as Readonly<Record<string, unknown>>;
  }
  return {};
}
