import { describe, expect, it } from 'vitest';
import {
  act,
  begin,
  fixture,
  move,
  players,
  spectator,
} from './board.test-helper';
import { backgammon, legalActions } from './game';
import type { BackgammonEvent } from './game';
import { nextSteps, pipCount } from './moves';
import type { Dice, Move } from './moves';

const roll = { type: 'roll' } as const;

describe('classic Tavla', () => {
  it('begins with mirrored 2-5-3-5, 15 each', () => {
    expect(begin().board).toEqual([
      -2, 0, 0, 0, 0, 5, 0, 3, 0, 0, 0, -5, 5, 0, 0, 0, -3, 0, -5, 0, 0, 0, 0,
      2,
    ]);
    expect(begin().bar).toEqual([0, 0]);
    expect(begin().off).toEqual([0, 0]);
  });

  it.each([
    [1, 2, 1],
    [6, 3, 0],
  ] as const)(
    'repeats a tie, then %i–%i starts seat %i with two fresh dice',
    (one, two, winner) => {
      const first = act(begin(), roll, 4).state;
      expect(first.opening).toEqual([4, null]);
      expect(first.turn).toBe(1);
      const tied = act(first, roll, 4).state;
      expect(tied).toEqual(begin());
      const won = act(act(tied, roll, one).state, roll, two).state;
      expect(won.opening).toEqual([one, two]);
      expect(won.turn).toBe(winner);
      expect(won.rolled).toBeNull();
      const fresh = act(won, roll, [3, 3]).state;
      expect(fresh.rolled).toEqual([3, 3]);
      expect(
        legalActions(fresh).every(
          (action) => action.type === 'move' && action.steps.length === 4,
        ),
      ).toBe(true);
    },
  );

  const scenarios: {
    name: string;
    left: number[];
    right: number[];
    dice: Dice;
    accepts: Move;
    rejects?: Move;
  }[] = [
    {
      name: 'both dice by moving two checkers',
      left: [10, 10],
      right: [23],
      dice: [3, 2],
      accepts: move([10, 7, 3], [10, 8, 2]),
      rejects: move([10, 7, 3]),
    },
    {
      name: 'small die first to use both',
      left: [10],
      right: [7, 7],
      dice: [3, 2],
      accepts: move([10, 8, 2], [8, 5, 3]),
      rejects: move([10, 5, 3]),
    },
    {
      name: 'high die first to use both',
      left: [10],
      right: [8, 8],
      dice: [2, 3],
      accepts: move([10, 7, 3], [7, 5, 2]),
      rejects: move([10, 7, 3]),
    },
    {
      name: 'larger of two playable single dice',
      left: [10],
      right: [5, 5],
      dice: [2, 3],
      accepts: move([10, 7, 3]),
      rejects: move([10, 8, 2]),
    },
    {
      name: 'smaller die when the larger is blocked',
      left: [10],
      right: [7, 7, 5, 5],
      dice: [2, 3],
      accepts: move([10, 8, 2]),
      rejects: move([10, 7, 3]),
    },
    {
      name: 'double plays as many as possible',
      left: [10],
      right: [4, 4],
      dice: [2, 2],
      accepts: move([10, 8, 2], [8, 6, 2]),
      rejects: move([10, 8, 2]),
    },
    {
      name: 'a hit is optional',
      left: [10],
      right: [7],
      dice: [2, 3],
      accepts: move([10, 8, 2], [8, 5, 3]),
    },
    {
      name: 'a hit in the home board can move on',
      left: [5],
      right: [3],
      dice: [1, 2],
      accepts: move([5, 3, 2], [3, 2, 1]),
    },
    {
      name: 'one viable bar entry, then any checker',
      left: [25, 10],
      right: [23, 23],
      dice: [2, 3],
      accepts: move(['bar', 22, 3], [10, 8, 2]),
      rejects: move([10, 8, 2], ['bar', 22, 3]),
    },
    {
      name: 'all bar checkers enter first',
      left: [25, 25, 10],
      right: [23],
      dice: [2, 3],
      accepts: move(['bar', 22, 3], ['bar', 23, 2]),
      rejects: move(['bar', 22, 3], [10, 8, 2]),
    },
    {
      name: 'no bearing off from a lower point with higher checkers left',
      left: [3, 6],
      right: [22],
      dice: [5, 1],
      accepts: move([6, 1, 5], [1, 'off', 1]),
      rejects: move([3, 'off', 5], [6, 5, 1]),
    },
    {
      name: 'exact and oversized bearing off',
      left: [3, 4],
      right: [22],
      dice: [3, 6],
      accepts: move([3, 'off', 3], [4, 'off', 6]),
      rejects: move([3, 'off', 6], [4, 1, 3]),
    },
    {
      name: 'can move within home instead of bearing off with an exact die',
      left: [3, 6],
      right: [22],
      dice: [3, 1],
      accepts: move([6, 3, 3], [3, 2, 1]),
    },
    {
      name: 'small die can bring last checker home before bearing off',
      left: [7, 1],
      right: [22],
      dice: [1, 6],
      accepts: move([7, 6, 1], [6, 'off', 6]),
      rejects: move([1, 'off', 1], [7, 1, 6]),
    },
    {
      name: 'bar prevents bearing off',
      left: [25, 1],
      right: [19, 19],
      dice: [6, 1],
      accepts: move(['bar', 24, 1], [24, 18, 6]),
      rejects: move([1, 'off', 1]),
    },
    {
      name: 'either die can win when it bears off the last checker',
      left: [1],
      right: [22],
      dice: [1, 6],
      accepts: move([1, 'off', 1]),
    },
    {
      name: 'one die is enough when it bears off the last checker',
      left: [3],
      right: [22],
      dice: [1, 6],
      accepts: move([3, 'off', 6]),
      rejects: move([3, 2, 1]),
    },
  ];

  it.each(scenarios)('$name', ({ left, right, dice, accepts, rejects }) => {
    const state = fixture(left, right, dice);
    expect(backgammon.validate(state, accepts, { actor: players[0] }).ok).toBe(
      true,
    );
    if (rejects)
      expect(
        backgammon.validate(state, rejects, { actor: players[0] }).ok,
      ).toBe(false);
  });

  it('mirrors direction, entry and bearing off for seat 1', () => {
    let state = fixture([3], [25, 24], [3, 2], 1);
    state = act(state, move(['bar', 3, 3], [3, 5, 2])).state;
    expect(state.bar).toEqual([1, 0]);
    expect(state.board[4]).toBe(-1);
    const home = fixture([3], [22, 24], [4, 1], 1);
    expect(act(home, move([22, 'off', 4], [24, 'off', 1])).state.end).toEqual({
      winner: 1,
      points: 1,
      reason: 'borne-off',
    });
  });

  it('passes a blocked turn in the roll entry', () => {
    const blocked = fixture([25, 10], [24, 24, 23, 23], null);
    const { state, event } = act(blocked, roll, [1, 2]);
    expect(state).toEqual({ ...blocked, turn: 1 });
    expect(event.rolled).toEqual([1, 2]);
    expect(legalActions(state)).toEqual([roll]);
  });

  it('keeps the exact accepted path and applies intermediate hits in replay', () => {
    const state = fixture([10], [7], [2, 3]);
    const hit = move([10, 7, 3], [7, 5, 2]);
    const quiet = move([10, 8, 2], [8, 5, 3]);
    const { state: next, event } = act(state, hit);
    expect(event.action).toEqual(hit);
    expect(next.bar).toEqual([0, 1]);
    expect(act(state, quiet).state.bar).toEqual([0, 0]);
    expect(
      backgammon.reduceView(backgammon.project(state, spectator), event, 0),
    ).toEqual(backgammon.project(next, spectator));
    const empty = fixture([10], [22], [2, 3]);
    expect(legalActions(empty)).toEqual([hit]);
    expect(act(empty, quiet).event.action).toEqual(quiet);
    expect(act(empty, quiet).state).toEqual(act(empty, hit).state);
    expect(legalActions({ ...empty, rolled: [3, 2] })).toEqual(
      legalActions(empty),
    );
  });

  it.each([
    { right: [22], points: 1 },
    { right: Array<number>(15).fill(22), points: 2 },
    { right: [25, 4, ...Array<number>(13).fill(22)], points: 2 },
    { right: [25, ...Array<number>(13).fill(22)], points: 1 },
  ])('scores $points when the last checker comes off', ({ right, points }) => {
    const { state } = act(fixture([1], right, [6, 6]), move([1, 'off', 6]));
    expect(state.end).toEqual({ winner: 0, points, reason: 'borne-off' });
    expect(backgammon.result(state)).toEqual({ winners: [players[0]] });
    expect(legalActions(state)).toEqual([]);
    expect(backgammon.validate(state, roll, { actor: players[0] })).toEqual({
      ok: false,
      code: 'match-ended',
    });
  });
});

describe('resigning', () => {
  it.each([0, 1] as const)(
    'ends the match for seat %i, on turn or not',
    (seat) => {
      const state = fixture([10], [22], [2, 3]);
      const actor = { actor: players[seat] };
      const checked = backgammon.validate(state, { type: 'resign' }, actor);
      if (!checked.ok) throw new Error(checked.code);
      const event = backgammon.decide(state, checked.value, actor, null);
      if (!event.ok) throw new Error(event.code);
      const next = backgammon.reduce(state, event.value, 0);
      expect(next.end).toEqual({
        winner: 1 - seat,
        points: 1,
        reason: 'resignation',
      });
      expect(next.rolled).toBeNull();
      expect(backgammon.result(next)).toEqual({ winners: [players[1 - seat]] });
      expect(
        backgammon.reduceView(
          backgammon.project(state, spectator),
          event.value,
          0,
        ),
      ).toEqual(backgammon.project(next, spectator));
      expect(backgammon.validate(next, { type: 'resign' }, actor).ok).toBe(
        false,
      );
    },
  );

  it('takes no other fields and no dice', () => {
    const actor = { actor: players[0] };
    expect(
      backgammon.validate(begin(), { type: 'resign', seat: 1 }, actor),
    ).toEqual({ ok: false, code: 'invalid-action' });
    expect(backgammon.decide(begin(), { type: 'resign' }, actor, 3)).toEqual({
      ok: false,
      code: 'invalid-facts',
    });
  });
});

describe('one step after the other', () => {
  const steps = (
    left: number[],
    right: number[],
    dice: [number, number],
    played: Move['steps'] = [],
  ) =>
    nextSteps(fixture(left, right, dice), 0, dice, played).map(
      ({ from, to, die }) => [from, to, die],
    );

  it('leaves out a step that would waste a die', () => {
    // 7-6 is a legal move, but then no checker is left that can play the 6.
    expect(steps([7, 14], [8, 8], [6, 1])).toEqual([
      [7, 1, 6],
      [14, 13, 1],
    ]);
  });
  it('asks for the higher die when only one can be played', () => {
    expect(steps([10], [1, 1], [6, 3])).toEqual([[10, 4, 6]]);
    expect(steps([10], [1, 1, 4, 4], [6, 3])).toEqual([[10, 7, 3]]);
    expect(steps([10], [1, 1], [6, 3], move([10, 4, 6]).steps)).toEqual([]);
  });
  it('offers any die that takes off the last checker', () => {
    expect(steps([3], [22], [6, 1])).toEqual([
      [3, 'off', 6],
      [3, 2, 1],
    ]);
    expect(steps([3], [22], [6, 1], move([3, 'off', 6]).steps)).toEqual([]);
  });
  it('counts pips from the own side', () => {
    expect(pipCount(begin(), 0)).toBe(167);
    expect(pipCount(begin(), 1)).toBe(167);
    expect(pipCount(fixture([25, 3], [22, 0], null), 0)).toBe(28);
    expect(pipCount(fixture([25, 3], [22, 25], null), 1)).toBe(28);
  });
});

describe('action and event validation', () => {
  it('checks player, order, pending roll, and exact intent shape', () => {
    const before = begin();
    const pending = fixture([10], [22], [2, 3]);
    for (const [action, actor, state] of [
      [roll, 'eve', before],
      [roll, players[1], before],
      [roll, players[0], pending],
      [{ type: 'roll', dice: [3, 2] }, players[0], before],
      [move([10, 7, 3], [7, 5, 2]), players[0], before],
      [{ type: 'move', steps: [null] }, players[0], pending],
      [{ type: 'move', steps: Array<unknown>(1) }, players[0], pending],
      [move([10, 7, 3], [7, 4, 3]), players[0], pending],
      [move([10, 11, 3], [11, 13, 2]), players[0], pending],
      [
        { type: 'move', steps: [{ from: 10, to: 7, die: 3, extra: true }] },
        players[0],
        pending,
      ],
    ] as const)
      expect(backgammon.validate(state, action, { actor }).ok).toBe(false);
  });

  it('takes only phase-appropriate dice facts and rejects invalid replays', () => {
    const fresh = begin();
    const ready = fixture([10], [22], null);
    const pending = { ...ready, rolled: [2, 3] as const };
    const actor = { actor: players[0] };
    for (const facts of [
      undefined,
      null,
      0,
      7,
      1.5,
      '3',
      [3],
      [3, 4],
      { die: 3 },
    ])
      expect(backgammon.decide(fresh, roll, actor, facts).ok).toBe(false);
    for (const facts of [undefined, null, 3, [3], [3, 0], [3, 7], [3, 2, 1]])
      expect(backgammon.decide(ready, roll, actor, facts).ok).toBe(false);
    const forged: [typeof fresh, BackgammonEvent][] = [
      [fresh, { seat: 1, action: roll, rolled: 1 }],
      [fresh, { seat: 0, action: roll, rolled: [3, 2] }],
      [ready, { seat: 0, action: roll, rolled: 3 }],
      [pending, { seat: 0, action: roll, rolled: [3, 2] }],
      [pending, { seat: 0, action: move([10, 7, 3], [7, 5, 2]), rolled: 2 }],
      [pending, { seat: 0, action: move([10, 7, 3]), rolled: null }],
    ];
    for (const [state, event] of forged)
      expect(() => backgammon.reduce(state, event, 0)).toThrow();
    for (const roster of [['a'], ['a', 'a'], ['', 'b'], ['a', 'b', 'c']])
      expect(() => backgammon.create({ players: roster }, null)).toThrow();
  });
});
