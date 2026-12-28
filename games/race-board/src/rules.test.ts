import { describe, expect, it } from 'vitest';
import { cells, distance, edges, finish, safeCells, start } from './board';
import {
  act,
  allHome,
  cell,
  move,
  names,
  position,
  roll,
  seen,
} from './board.test-helper';
import { legalActions, raceBoard } from './game';
import type { RaceState } from './game';

/** Legal moves as text, `from-to:die`. */
const moves = (state: RaceState) =>
  legalActions(state)
    .map((action) => {
      if (action.type !== 'move') throw new Error('Expected moves only');
      const { from, to, die } = action;
      return `${cells[from]!.name}-${cells[to]!.name}:${die}`;
    })
    .sort();

// Expected values below are worked out by hand from the diagram and rules in
// docs/rules/race-board.md. The numbers match the vectors listed there.
describe('board', () => {
  it('is the documented map', () => {
    expect(cells).toHaveLength(53);
    expect(edges).toHaveLength(56);
    expect(safeCells.map((id) => cells[id]!.name).sort()).toEqual(
      'B3 E4 F G4 J1 J2 J3 J4 L3 S X'.split(' '),
    );
    expect([cells[start]!.name, cells[finish]!.name]).toEqual(['S', 'F']);
    const forks = cells.filter(({ next }) => next.length === 2);
    expect(forks.map(({ name }) => name)).toEqual(['S', 'J1', 'J2', 'X']);
  });

  it.each([
    ['S', 19],
    ['J1', 14],
    ['J2', 13],
    ['X', 10],
    ['J3', 6],
    ['J4', 5],
    ['E7', 7],
    ['F', 0],
  ])('%s is %i steps from the finish', (name, steps) => {
    expect(distance[cell(name)]).toBe(steps);
  });

  it('can be drawn on its grid', () => {
    expect(new Set(cells.map(({ at }) => at.join())).size).toBe(cells.length);
    for (const [from, to] of edges) {
      const [a, b] = [cells[from]!.at, cells[to]!.at];
      expect(Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]))).toBe(1);
    }
  });
});

describe('moving', () => {
  it('1: opens with six choices from the start', () => {
    const state = roll(raceBoard.create({ players: names }, null), 6);
    expect(moves(state)).toEqual([
      'S-A3:3',
      'S-B3:3',
      'S-C1:6',
      'S-E1:6',
      'S-J2:6',
    ]);
  });

  it('2: chooses the die and the road at a fork', () => {
    const state = roll(position(['J1 F F', 'S S S'], { table: 5 }), 2);
    expect(moves(state)).toEqual(['J1-C2:2', 'J1-E2:2', 'J1-E5:5', 'J1-X:5']);
    const own = move(state, 'J1', 'C2', 2);
    expect([own.table, own.turn, own.rolled]).toEqual([5, 1, null]);
    const shared = move(state, 'J1', 'X', 5);
    expect([shared.table, shared.turn]).toEqual([2, 1]);
  });

  it('3: hits a pawn on an open cell back to where its street begins', () => {
    const state = roll(position(['J1 S S', 'C3 X S'], { table: 6 }), 3);
    const next = move(state, 'J1', 'C3', 3);
    expect(seen(next, 0)).toBe('C3 S S');
    expect(seen(next, 1)).toBe('J1 S X');
    expect(next.hits).toEqual([1, 0]);
  });

  it('4: a pocket holds one pawn and nobody can enter it', () => {
    for (const pawns of [
      ['S S S', 'B3 F F'],
      ['S S B3', 'F F S'],
    ])
      expect(
        moves(roll(position(pawns), 3)).filter((text) => text.startsWith('S')),
      ).toEqual(['S-A3:3']);
  });

  it('5: junctions are shared without hits', () => {
    const state = roll(position(['A3 J1 F', 'J1 J1 S']), 2);
    const next = move(state, 'A3', 'J1', 2);
    expect(seen(next, 0)).toBe('F J1 J1');
    expect(seen(next, 1)).toBe('J1 J1 S');
    expect(next.hits).toEqual([0, 0]);
  });

  it('6: an open cell never holds two pawns of one seat', () => {
    const state = roll(position(['S A1 F', 'S S S'], { table: 1 }), 1);
    expect(moves(state)).toEqual(['A1-A2:1', 'S-B1:1']);
  });

  it('7: passing over a pawn does nothing', () => {
    const state = roll(position(['D1 F F', 'D2 D3 S']), 4);
    const next = move(state, 'D1', 'K1', 4);
    expect(seen(next, 1)).toBe('D2 D3 S');
  });

  it('8: the finish needs an exact die', () => {
    const state = roll(position(['M3 F F', 'S S S'], { table: 4 }), 1);
    expect(moves(state)).toEqual(['M3-M4:1']);
    const exact = roll(position(['M3 S F', 'S S S'], { table: 4 }), 2);
    expect(seen(move(exact, 'M3', 'F', 2), 0)).toBe('F F S');
  });

  it('9: a seat without a move passes and its die goes to the table', () => {
    const state = roll(position(['M3 F F', 'S S S'], { table: 5 }), 4);
    expect([state.turn, state.table, state.rolled]).toEqual([1, 4, null]);
    expect(seen(state, 0)).toBe('F F M3');
    expect(legalActions(state)).toEqual([{ type: 'roll' }]);
  });
});

describe('endings', () => {
  it('10: the round is completed after a seat finishes', () => {
    let state = roll(position(['M4 F F', 'S S S', 'S S S']), 1);
    state = move(state, 'M4', 'F', 1);
    expect([state.end, state.turn]).toEqual([null, 1]);
    state = move(roll(state, 1), 'S', 'A1', 1);
    state = move(roll(state, 2), 'S', 'A2', 2);
    expect(state.end).toEqual({ reason: 'finished', winners: [0] });
    expect(raceBoard.result(state)).toEqual({ winners: ['ada'] });
  });

  it.each([
    [
      [0, 0],
      [0, 1],
    ],
    [
      [1, 1],
      [0, 1],
    ],
    [[0, 2], [1]],
    [[3, 2], [0]],
  ])('11: finishing together with hits %j is won by %j', (hits, winners) => {
    const state = roll(position([allHome, 'M4 F F'], { turn: 1, hits }), 1);
    expect(move(state, 'M4', 'F', 1).end).toEqual({
      reason: 'finished',
      winners,
    });
  });

  it('12: the round limit compares pawns home, steps left, then hits', () => {
    const last = { turn: 1, round: 60 };
    const play = (first: string, rest: Partial<RaceState> = {}) =>
      move(
        roll(position([first, 'J3 S F'], { ...last, ...rest }), 1),
        'J3',
        'L1',
        1,
      ).end;
    // Seat 1 ends with one pawn home and 5 + 19 = 24 steps left.
    expect(play('F F S')).toEqual({ reason: 'round-limit', winners: [0] });
    expect(play('J4 J4 J4')).toEqual({ reason: 'round-limit', winners: [1] });
    expect(play('F X J1')).toEqual({ reason: 'round-limit', winners: [0, 1] });
    expect(play('F X J1', { hits: [0, 1] })?.winners).toEqual([1]);
    expect(play('F J1 E1')?.winners).toEqual([1]);
    expect(play('F X X')?.winners).toEqual([0]);
    expect(play('F F S', { round: 59 })).toBeNull();
  });
});

describe('resigning and leaving', () => {
  const removal = { type: 'remove-seat', seat: 1 };

  it('13: resigning in a two-player match loses it', () => {
    const state = act(position(['S S S', 'S S S']), 1, { type: 'resign' });
    expect(state.end).toEqual({ reason: 'last-player', winners: [0] });
  });

  it('14: a resigned seat loses all pawns and its turns', () => {
    let state = position(['S S S', 'B3 A1 F', 'S S S'], { turn: 1 });
    state = roll(state, 5);
    state = act(state, 1, { type: 'resign' });
    expect(state.pawns[1]).toEqual([]);
    expect([state.turn, state.table, state.rolled]).toEqual([2, 3, null]);
    state = move(roll(state, 1), 'S', 'B3', 3);
    expect([state.turn, state.round]).toEqual([0, 2]);
    state = move(roll(state, 6), 'S', 'A1', 1);
    expect(state.turn).toBe(2);
  });

  it('15: a removal out of turn leaves the running turn alone', () => {
    const before = roll(position(['S S S', 'S S S', 'S S S']), 5);
    const after = act(before, 2, removal, { removed: 1 });
    expect([after.turn, after.rolled, after.table]).toEqual([0, 5, 3]);
    expect(after.status).toEqual(['playing', 'removed', 'playing']);
    expect(after.pawns[1]).toEqual([]);
  });

  it('16: removing the last seat of a round completes the round', () => {
    const pawns = [allHome, 'S S S', 'S S S', 'S S S'];
    const state = position(pawns, { turn: 3 });
    const leave = { type: 'remove-seat', seat: 3 };
    expect(act(state, 0, leave, { removed: 3 }).end).toEqual({
      reason: 'finished',
      winners: [0],
    });
  });

  it('17: the last seat still playing wins', () => {
    let state = position(['S S S', 'S S S', 'S S S']);
    state = act(state, 2, { type: 'resign' });
    expect(state.end).toBeNull();
    // The resigned seat is still a member and may submit the certified removal.
    state = act(state, 2, removal, { removed: 1 });
    expect(state.end).toEqual({ reason: 'last-player', winners: [0] });
  });

  it('removes a resigned seat without touching the race', () => {
    const start = position(['S S S', 'S S S', 'S S S', 'S S S']);
    const resigned = act(start, 1, { type: 'resign' });
    const removed = act(resigned, 0, removal, { removed: 1 });
    expect(removed).toEqual({
      ...resigned,
      status: ['playing', 'removed', 'playing', 'playing'],
    });
  });

  it('needs the certified removal and three members', () => {
    const three = position(['S S S', 'S S S', 'S S S']);
    for (const facts of [null, 1, { removed: 2 }, { removed: 1, x: 1 }])
      expect(() => act(three, 0, removal, facts as null)).toThrow(
        'invalid-facts',
      );
    expect(() => act(three, 1, removal, { removed: 1 })).toThrow('illegal');
    const two = act(three, 0, removal, { removed: 1 });
    expect(() => act(two, 0, removal, { removed: 1 })).toThrow('illegal');
    expect(() => act(two, 0, { ...removal, seat: 2 }, { removed: 2 })).toThrow(
      'illegal',
    );
    expect(() => act(two, 1, { type: 'resign' })).toThrow('illegal');
  });
});
