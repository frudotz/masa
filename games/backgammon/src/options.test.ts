import { expect, test } from 'vitest';
import { act, fixture, move, players, spectator } from './board.test-helper';
import { backgammon, betweenGames, gameRollLimit } from './game';
import type { BackgammonOptions } from './options';

const start = (options: BackgammonOptions) =>
  backgammon.create({ players, options }, null);
const roll = { type: 'roll' } as const;

test.each([1, 3, 5] as const)(
  'ends only when the score reaches %i',
  (target) => {
    let state = start({ target, mars: 2 });
    for (let n = 1; n <= target; n++) {
      const before = {
        ...state,
        ...fixture([1], [24], [1, 2]),
        turn: 0 as const,
      };
      const played = act(before, move([1, 'off', 1]));
      state = played.state;
      const projected = backgammon.project(before, spectator);
      expect(backgammon.reduceView(projected, played.event, 0)).toEqual(
        backgammon.project(state, spectator),
      );
      if (target > 1) expect(state.series?.score).toEqual([n, 0]);
      if (n === target) {
        expect(backgammon.result(state)).toEqual({ winners: [players[0]] });
      } else {
        expect(betweenGames(state)).toMatchObject({ winner: 0, points: 1 });
        expect(backgammon.result(state)).toBeNull();
        expect(
          backgammon.validate(state, move([1, 'off', 1]), { actor: players[0] })
            .ok,
        ).toBe(false);
        expect(
          backgammon.decide(state, roll, { actor: players[0] }, [1, 2]).ok,
        ).toBe(false);
        state = act(state, roll, 2).state;
        expect(state.opening).toEqual([2, null]);
        expect(state.off).toEqual([0, 0]);
        state = act(state, roll, 5).state;
        expect(state.turn).toBe(1);
      }
    }
  },
);

test.each([
  [1, 3, 25, 2],
  [3, 2, 25, 2],
  [3, 3, 25, 3],
  [5, 3, 3, 3],
  [5, 3, 7, 2],
] as const)(
  'target %i and mars %i with a loser checker at %i scores %i',
  (target, mars, at, points) => {
    const before = {
      ...start({ target, mars }),
      ...fixture([1], [at, ...Array<number>(14).fill(12)], [1, 2]),
    };
    const { state } = act(before, move([1, 'off', 1]));
    expect((state.end ?? betweenGames(state))?.points).toBe(points);
  },
);

test('triple mars uses the winner’s own home, and requires all opposing checkers in play', () => {
  const match = start({ target: 5, mars: 3 });
  const full = {
    ...match,
    ...fixture([21, ...Array<number>(14).fill(13)], [24], [1, 2], 1),
  };
  const oneOff = {
    ...match,
    ...fixture([25, ...Array<number>(13).fill(13)], [24], [1, 2], 1),
  };
  const last = move([24, 'off', 1]);
  expect(betweenGames(act(full, last).state)?.points).toBe(3);
  expect(betweenGames(act(oneOff, last).state)?.points).toBe(1);
});

test('a series of tied openings still reaches a result, and resignation ends the whole match', () => {
  let state = start({ target: 5, mars: 3 });
  for (let i = 0; i < gameRollLimit; i++) state = act(state, roll, 4).state;
  expect(betweenGames(state)).toEqual({
    winner: 1,
    points: 1,
    reason: 'roll-limit',
  });
  state = act(state, { type: 'resign' }).state;
  expect(backgammon.result(state)).toEqual({ winners: [players[1]] });
  expect(state.end?.reason).toBe('resignation');
});

test('a pre-option table keeps its original public shape', () => {
  const state = backgammon.create({ players }, null);
  expect(state).not.toHaveProperty('options');
  expect(state).not.toHaveProperty('series');
});
