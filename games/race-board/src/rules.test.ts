import { describe, expect, it } from 'vitest';
import { corners, cornerOf, pointOf, track, trackIndex } from './board';
import { act, move, names, position, roll } from './board.test-helper';
import { legalActions, raceBoard } from './game';
import type { RaceState } from './game';

/** Progress of the pawns that may move. */
const movable = (state: RaceState) =>
  legalActions(state).map((action) => {
    if (action.type !== 'move') throw new Error('Expected moves only');
    return action.from;
  });
const yard = [0, 0, 0, 0];

// Expected values are worked out by hand from docs/rules/race-board.md; the numbers match the
// vectors listed there.
describe('board', () => {
  it('has a closed track of 40 cells on the 11 by 11 cross', () => {
    expect(track).toHaveLength(40);
    track.forEach(([x, y], index) => {
      const [nextX, nextY] = track[(index + 1) % 40]!;
      expect(Math.abs(x - nextX) + Math.abs(y - nextY)).toBe(1);
    });
    const all = [
      ...track,
      ...corners.flatMap(({ yard, home }) => [...yard, ...home]),
    ];
    expect(new Set(all.map((at) => at.join())).size).toBe(72);
    expect(all.flat().every((value) => value >= 0 && value <= 10)).toBe(true);
  });

  it('has the start cells, home rows and yards where the drawing shows them', () => {
    expect(corners.map(({ start }) => track[start])).toEqual([
      [0, 4],
      [6, 0],
      [10, 6],
      [4, 10],
    ]);
    expect(corners.map(({ home }) => [home[0], home[3]])).toEqual([
      [
        [1, 5],
        [4, 5],
      ],
      [
        [5, 1],
        [5, 4],
      ],
      [
        [9, 5],
        [6, 5],
      ],
      [
        [5, 9],
        [5, 6],
      ],
    ]);
    expect(corners.map(({ yard }) => yard[0])).toEqual([
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
    ]);
  });

  it('leads from the last track cell straight into the own home row', () => {
    expect([0, 1, 2, 3].map((corner) => pointOf(corner, 40, 0))).toEqual([
      [0, 5],
      [5, 0],
      [10, 5],
      [5, 10],
    ]);
    expect(pointOf(1, 44, 0)).toEqual([5, 4]);
    expect(pointOf(2, 0, 3)).toEqual([9, 9]);
    expect([trackIndex(3, 10), trackIndex(3, 11)]).toEqual([39, 0]);
    expect([trackIndex(0, 0), trackIndex(0, 41)]).toEqual([null, null]);
  });

  it('seats two players opposite each other', () => {
    expect([0, 1].map((seat) => cornerOf(seat, 2))).toEqual([0, 2]);
    expect([0, 1, 2].map((seat) => cornerOf(seat, 3))).toEqual([0, 1, 2]);
  });
});

describe('leaving the yard', () => {
  const opening = raceBoard.create({ players: names.slice(0, 2) }, null);

  it('1: gives three rolls while no pawn is on the track', () => {
    const twice = roll(opening, 5, 1);
    expect([twice.turn, twice.misses, twice.rolled]).toEqual([0, 2, null]);
    const passed = roll(twice, 3);
    expect([passed.turn, passed.misses]).toEqual([1, 0]);
  });

  it('1b: gives one roll where the table chose no extra tries', () => {
    const strict = raceBoard.create(
      {
        players: names.slice(0, 2),
        options: { tries: 1, hit: 'pass', block: 'no' },
      },
      null,
    );
    expect(roll(strict, 5).turn).toBe(1);
    // A 6 still brings the pawn out and another roll.
    const out = move(roll(strict, 6), 0);
    expect([out.turn, out.sixes, out.rolled]).toEqual([0, 1, null]);
    const bad = { tries: 2, hit: 'pass', block: 'no' } as never;
    expect(() =>
      raceBoard.create({ players: names.slice(0, 2), options: bad }, null),
    ).toThrow();
  });

  it('2: a 6 puts a pawn on the start cell and rolls again, without new tries', () => {
    let state = roll(opening, 2, 4, 6);
    expect(movable(state)).toEqual([0]);
    state = move(state, 0);
    expect(state.pawns[0]).toEqual([0, 0, 0, 1]);
    expect([state.turn, state.rolled]).toEqual([0, null]);
    state = move(roll(state, 3), 1);
    expect(state.pawns[0]).toEqual([0, 0, 0, 4]);
    expect(state.turn).toBe(1);
  });

  it('3: gives one roll with a pawn on the track', () => {
    const state = roll(position([[0, 0, 0, 38], yard]), 5);
    expect(state.turn).toBe(0);
    const blocked = roll(position([[0, 0, 40, 41], yard]), 5);
    expect(blocked.turn).toBe(1);
  });

  it('4: gives three rolls when the other pawns are at home', () => {
    const state = position([[0, 0, 43, 44], yard]);
    expect(roll(state, 5, 4).turn).toBe(0);
    expect(roll(state, 5, 4, 1).turn).toBe(1);
    // A pawn that can still move at home must do so, and that ends the turn.
    const inside = roll(position([[0, 0, 0, 42], yard]), 5, 2);
    expect(movable(inside)).toEqual([42]);
    expect(move(inside, 42).turn).toBe(1);
  });

  it('5: a 6 may be played on the track instead', () => {
    const state = roll(position([[0, 0, 5, 9], yard]), 6);
    expect(movable(state)).toEqual([0, 5, 9]);
    expect(move(state, 9).pawns[0]).toEqual([0, 0, 5, 15]);
  });

  it('6: a pawn on the start cell blocks the yard but need not leave', () => {
    expect(movable(roll(position([[0, 0, 1, 9], yard]), 6))).toEqual([1, 9]);
    expect(movable(roll(position([[0, 0, 1, 9], yard]), 2))).toEqual([1, 9]);
  });
});

describe('moving', () => {
  it('7: a hit sends a rival back to its yard', () => {
    // Opposite seats start 20 cells apart: progress 25 is the rival's 5.
    const state = roll(
      position([
        [0, 0, 0, 22],
        [0, 0, 5, 6],
      ]),
      3,
    );
    const next = move(state, 22);
    expect(next.pawns).toEqual([
      [0, 0, 0, 25],
      [0, 0, 0, 6],
    ]);
    expect(next.turn).toBe(1);
  });

  it('7b: a hit brings another roll where the table chose it, also after a 6 but not twice', () => {
    const pawns = [
      [0, 0, 0, 22],
      [0, 0, 5, 6],
    ];
    const options = { tries: 3, hit: 'again', block: 'no' } as const;
    const next = move(roll(position(pawns, { options }), 3), 22);
    expect([next.turn, next.rolled, next.sixes]).toEqual([0, null, 0]);
    // The next pawn, one step ahead, is hit as well. Without a hit the turn passes.
    const twice = move(roll(next, 1), 25);
    expect(twice.pawns[1]).toEqual([0, 0, 0, 0]);
    expect(twice.turn).toBe(0);
    expect(move(roll(twice, 2), 26).turn).toBe(1);
    const six = move(
      roll(position([[0, 0, 0, 19], pawns[1]!], { options }), 6),
      19,
    );
    expect(six.pawns[1]).toEqual([0, 0, 0, 6]);
    expect([six.turn, six.sixes]).toEqual([0, 1]);
    expect(move(roll(six, 4), 25).turn).toBe(1);
  });

  it('8: a start cell gives no protection, for owner or guest', () => {
    const guest = roll(position([yard, [0, 0, 0, 21]]), 6);
    expect(move(guest, 0).pawns).toEqual([[0, 0, 0, 1], yard]);
    const owner = roll(
      position(
        [
          [0, 0, 0, 1],
          [0, 0, 0, 19],
        ],
        { turn: 1 },
      ),
      2,
    );
    expect(move(owner, 19).pawns).toEqual([yard, [0, 0, 0, 21]]);
  });

  it('9: hitting is a choice', () => {
    const state = roll(
      position([
        [0, 0, 10, 22],
        [0, 0, 0, 5],
      ]),
      3,
    );
    expect(movable(state)).toEqual([10, 22]);
  });

  it('10: an own pawn blocks its cell but may be passed on the track', () => {
    const own = position([[0, 0, 7, 10], yard]);
    expect(movable(roll(own, 3))).toEqual([10]);
    expect(move(roll(own, 5), 7).pawns[0]).toEqual([0, 0, 10, 12]);
  });

  it('11: rivals may be passed without a hit', () => {
    const state = roll(
      position([
        [0, 0, 0, 22],
        [0, 0, 4, 5],
      ]),
      4,
    );
    expect(move(state, 22).pawns[1]).toEqual([0, 0, 4, 5]);
  });

  it('12: home needs an exact count and pawns there cannot be passed', () => {
    const state = position([[0, 38, 40, 43], yard]);
    expect(movable(roll(state, 1))).toEqual([38, 40, 43]);
    expect(movable(roll(state, 2))).toEqual([40]);
    expect(movable(roll(state, 3))).toEqual([38]);
    // 38 passes 40 on the track, but 40 may not pass 43 at home.
    expect(movable(roll(state, 4))).toEqual([38]);
    expect(roll(state, 5).turn).toBe(1);
  });

  it('13: home is private', () => {
    // Opposite seats: a home pawn and a rival never share a cell.
    const state = roll(
      position(
        [
          [0, 0, 0, 41],
          [0, 0, 0, 20],
        ],
        { turn: 1 },
      ),
      1,
    );
    expect(move(state, 20).pawns[0]).toEqual([0, 0, 0, 41]);
  });
});

describe('sixes', () => {
  it('14: the third 6 of a turn is not played and ends the turn', () => {
    let state = roll(position([[0, 0, 0, 1], yard]), 6);
    state = roll(move(state, 1), 6);
    state = roll(move(state, 7), 6);
    expect(state.pawns[0]).toEqual([0, 0, 0, 13]);
    expect([state.turn, state.sixes, state.rolled]).toEqual([1, 0, null]);
  });

  it('15: a 6 that cannot be played passes the turn', () => {
    expect(roll(position([[39, 42, 43, 44], yard]), 6).turn).toBe(1);
  });

  it('16: after a 6 a roll without a move ends the turn', () => {
    const stuck = position([[0, 0, 35, 42], yard], { rolled: 6 });
    expect(roll(move(stuck, 35), 5)).toMatchObject({ turn: 1, misses: 0 });
  });
});

describe('endings', () => {
  it('17: the fourth pawn at home wins at once', () => {
    const state = move(roll(position([[39, 42, 43, 44], yard, yard]), 2), 39);
    expect(state.end).toEqual({ reason: 'finished', winners: [0] });
    expect(raceBoard.result(state)).toEqual({ winners: ['ada'] });
  });

  it.each([
    [[0, 0, 43, 44], [0, 39, 40, 44], [0]],
    [[0, 0, 0, 44], [0, 0, 6, 42], [1]],
    [
      [0, 0, 0, 44],
      [0, 0, 2, 42],
      [0, 1],
    ],
  ])('18: the round limit compares %j with %j', (first, second, winners) => {
    // A third 6 ends the last turn of the round without moving a pawn.
    const state = position([first, second], { turn: 1, round: 300, sixes: 2 });
    expect(roll(state, 6).end).toEqual({ reason: 'round-limit', winners });
    expect(roll({ ...state, round: 299 }, 6).end).toBeNull();
  });
});

describe('resigning and leaving', () => {
  const removal = { type: 'remove-seat', seat: 1 };
  const three = position([yard, [0, 0, 5, 44], yard]);

  it('19: resigning in a two-player match loses it', () => {
    const state = act(position([yard, yard]), 1, { type: 'resign' });
    expect(state.end).toEqual({ reason: 'last-player', winners: [0] });
  });

  it('20: a resigned seat loses all pawns and its turns', () => {
    let state = roll({ ...three, turn: 1 }, 5);
    state = act(state, 1, { type: 'resign' });
    expect(state.pawns[1]).toEqual([]);
    expect([state.turn, state.rolled]).toEqual([2, null]);
    state = roll(state, 1, 1, 1);
    expect([state.turn, state.round]).toEqual([0, 2]);
    expect(roll(state, 1, 1, 1).turn).toBe(2);
  });

  it('21: a removal out of turn leaves the running turn alone', () => {
    const before = roll(three, 2, 6);
    const after = act(before, 2, removal, { removed: 1 });
    expect(after).toEqual({
      ...before,
      status: ['playing', 'removed', 'playing'],
      pawns: [yard, [], yard],
    });
  });

  it('22: the last seat still playing wins', () => {
    const resigned = act(three, 2, { type: 'resign' });
    expect(resigned.end).toBeNull();
    // The resigned seat is still a member and may submit the certified removal.
    const state = act(resigned, 2, removal, { removed: 1 });
    expect(state.end).toEqual({ reason: 'last-player', winners: [0] });
  });

  it('removes a resigned seat without touching the race', () => {
    const resigned = act(position([yard, yard, yard, yard]), 1, {
      type: 'resign',
    });
    expect(act(resigned, 0, removal, { removed: 1 })).toEqual({
      ...resigned,
      status: ['playing', 'removed', 'playing', 'playing'],
    });
  });

  it('needs the certified removal and three members', () => {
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
