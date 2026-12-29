import { expect, test } from 'vitest';
import { cornerOf, trackLength } from './board';
import { names, position } from './board.test-helper';
import { legalActions, moveTo, optionsOf, raceBoard } from './game';
import { defaultOptions } from './options';

test.each(['no', 'yes'] as const)(
  'only blocks on %s allow two own pawns together',
  (block) => {
    const options = { ...defaultOptions, block };
    const state = position(
      [
        [0, 1, 3, 5],
        [0, 0, 0, 0],
      ],
      { options, rolled: 6 },
    );
    const enter = { type: 'move', from: 0 } as const;
    if (block === 'no') {
      expect(legalActions(state)).not.toContainEqual(enter);
      return;
    }
    const event = { seat: 0, action: enter, rolled: null };
    const next = raceBoard.reduce(state, event, 0);
    expect(next.pawns[0]).toEqual([1, 1, 3, 5]);
    expect(moveTo(next, 1, 2)).toBe(3);
    expect(moveTo(next, 3, 2)).toBe(5);
    expect(
      moveTo(
        position(
          [
            [0, 1, 1, 3],
            [0, 0, 0, 0],
          ],
          { options },
        ),
        0,
        6,
      ),
    ).toBeNull();
    expect(
      moveTo(
        position(
          [
            [1, 1, 3, 5],
            [0, 0, 0, 0],
          ],
          { options },
        ),
        1,
        2,
      ),
    ).toBe(3);
    expect(
      moveTo(
        position(
          [
            [1, 3, 3, 5],
            [0, 0, 0, 0],
          ],
          { options },
        ),
        1,
        2,
      ),
    ).toBeNull();
  },
);

test('rivals can neither hit, pass, nor come out onto a block', () => {
  expect(cornerOf(1, 2)).toBe(2);
  const options = { ...defaultOptions, block: 'yes' } as const;
  // For opposite seats, the rival's 21st cell is our start.
  const state = position(
    [
      [0, 0, 0, 20],
      [0, 0, 21, 21],
    ],
    { options, rolled: 6 },
  );
  expect(moveTo(state, 0, 6)).toBeNull();
  const crossing = position(
    [
      [0, 0, 0, 19],
      [0, 0, 1, 1],
    ],
    { options, rolled: 3 },
  );
  expect(moveTo(crossing, 19, 1)).toBe(20);
  expect(moveTo(crossing, 19, 2)).toBeNull();
  expect(moveTo(crossing, 19, 3)).toBeNull();
  const noMove = position(
    [
      [0, 0, 0, 0],
      [0, 0, 21, 21],
    ],
    { options, misses: 2, round: 300, turn: 0 },
  );
  const pass = raceBoard.reduce(
    noMove,
    { seat: 0, action: { type: 'roll' }, rolled: 6 },
    0,
  );
  expect(pass.turn).toBe(1);
  expect(pass.rolled).toBeNull();
  expect(pass.round).toBe(300);
  expect(
    moveTo(
      position(
        [
          [trackLength, 41, 0, 0],
          [0, 0, 0, 0],
        ],
        { options },
      ),
      trackLength,
      2,
    ),
  ).toBeNull();
});

test('a saved table with the previous options keeps its shape and defaults to no blocks', () => {
  const state = raceBoard.create(
    { players: names.slice(0, 2), options: { tries: 1, hit: 'again' } },
    null,
  );
  expect(state.options).toEqual({ tries: 1, hit: 'again' });
  expect(optionsOf(state)).toEqual({ tries: 1, hit: 'again', block: 'no' });
});
