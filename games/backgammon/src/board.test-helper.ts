import { backgammon } from './game';
import type { BackgammonAction, BackgammonState } from './game';
import type { Dice, Move, Position, Seat, Step } from './moves';

export const players = ['ada', 'bora'] as const;
export const spectator = { kind: 'spectator' } as const;
export const begin = () => backgammon.create({ players }, null);

export function act(
  state: BackgammonState,
  action: BackgammonAction,
  facts: unknown = null,
) {
  const actor = { actor: players[state.turn] };
  const checked = backgammon.validate(state, action, actor);
  if (!checked.ok) throw new Error(checked.code);
  const event = backgammon.decide(state, checked.value, actor, facts);
  if (!event.ok) throw new Error(event.code);
  return {
    state: backgammon.reduce(state, event.value, 0),
    event: event.value,
  };
}

export function fixture(
  left: readonly number[],
  right: readonly number[],
  rolled: Dice | null,
  turn: Seat = 0,
): BackgammonState {
  // Fixtures list absolute points. 25 means bar, 0 is off. Unlisted checkers are off.
  const board = Array<number>(24).fill(0);
  const bar: [number, number] = [0, 0];
  const off: [number, number] = [15 - left.length, 15 - right.length];
  for (const seat of [0, 1] as const)
    for (const point of seat === 0 ? left : right) {
      if (point === 0) off[seat]++;
      else if (point === 25) bar[seat]++;
      else {
        if (board[point - 1]! * (seat === 0 ? 1 : -1) < 0)
          throw new Error('Overlapping fixture');
        board[point - 1] = board[point - 1]! + (seat === 0 ? 1 : -1);
      }
    }
  return { ...begin(), board, bar, off, rolled, turn, opening: [6, 5] };
}

export const move = (
  ...entries: [Step['from'], Step['to'], number][]
): Move => ({
  type: 'move',
  steps: entries.map(([from, to, die]) => ({ from, to, die })),
});

export function key({ board, bar, off }: Position): string {
  return JSON.stringify([board, bar, off]);
}

export function randomSource(seed: number) {
  return (limit: number) => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return Math.floor((seed / 0x100000000) * limit);
  };
}
