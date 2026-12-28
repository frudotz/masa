import { describe, expect, it } from 'vitest';
import { board, path, players, position, square } from './board.test-helper';
import { checkers, legalActions, quietLimit } from './game';
import type { CheckersAction, CheckersState } from './game';
import type { Path } from './moves';

const paths = (state: CheckersState) =>
  legalActions(state).flatMap((action) =>
    action.type === 'move' ? [action.path] : [],
  );

const sorted = (items: readonly Path[]) => items.map(String).sort();

/** The squares whose piece disappears, in the order the path passes them. */
function taken(state: CheckersState, route: Path): number[] {
  const squares = [...state.board];
  squares[route[0]!] = '.';
  const found: number[] = [];
  for (let index = 1; index < route.length; index++) {
    const start = route[index - 1]!;
    const stop = route[index]!;
    const gap = stop - start;
    const unit = (Math.abs(gap) < 8 ? 1 : 8) * Math.sign(gap);
    for (let at = start + unit; at !== stop; at += unit) {
      if (squares[at] === '.') continue;
      found.push(at);
      squares[at] = '.';
    }
  }
  return found;
}

function act(
  state: CheckersState,
  actor: string,
  action: CheckersAction | object,
): CheckersState {
  const checked = checkers.validate(state, action, { actor });
  if (!checked.ok) throw new Error(`${checked.code} ${JSON.stringify(action)}`);
  const event = checkers.decide(state, checked.value, { actor }, null);
  if (!event.ok) throw new Error(event.code);
  return checkers.reduce(state, event.value, 0);
}

const move = (state: CheckersState, names: string) =>
  act(state, players[state.turn], { type: 'move', path: path(names) });

// TÜDAF "Turkish Draughts Rules V4.0", worked examples (see docs/rules/checkers.md).
describe('federation examples', () => {
  const home = 'a3 b3 c3 d3 e3 f3 g3 h3 a2 c2 d2 f2';
  const first = position(
    board({
      w: `a4 h4 ${home}`,
      b: 'c7 h7 a6 b6 c6 d6 e6 g6 h6 a5 b5 c5 e5 g5 f4',
    }),
  );

  it('example 1: takes four rather than two', () => {
    expect(paths(first)).toEqual([path('f3 f5 d5 d7 b7')]);
  });

  it('example 2: takes six rather than five or four', () => {
    const state = position(
      board({
        w: `a4 h4 ${home}`,
        b: 'c7 e7 g7 a6 b6 c6 d6 e6 g6 h6 a5 b5 c5 e5 g5 f4',
      }),
    );
    const found = paths(state);
    expect(found.map((route) => taken(state, route))).toEqual([
      path('f4 g5 h6 g7 e7 c7'),
    ]);
    expect(found[0]!.at(-1)).toBe(square('b7'));
  });

  const men = 'a7 d7 e7 f7 g7 e6 f6 g6';

  it('example 3: a king takes eight by either of two routes', () => {
    const state = position(
      board({
        B: 'c8',
        b: `${men} e5`,
        w: 'c5 a4 g4 a3 b3 c3 f3 h3 b2 e2 g2',
      }),
      1,
    );
    const routes = new Set(
      paths(state).map((route) => String(taken(state, route))),
    );
    expect([...routes].sort()).toEqual(
      sorted([
        path('c5 c3 e2 g2 h3 g4 f3 b2'),
        path('c5 c3 e2 f3 g4 h3 g2 b2'),
      ]),
    );
  });

  it('example 4: a king cannot reverse between two captures', () => {
    const state = position(
      board({
        B: 'c8',
        b: `${men} f5`,
        w: 'c5 a4 f4 g4 h4 a3 b3 c3 f3 h3 b2 e2 g2',
      }),
      1,
    );
    expect(paths(state)).toEqual([path('c8 c4 c2 f2 h2')]);
  });

  it('example 5: a man stops on the far row and is a king afterwards', () => {
    const state = position(
      board({
        B: 'c8',
        b: 'a7 d7 e7 f7 g7 f6 g6 e5',
        w: 'e4 a3 b3 e3 f3 h3 d2 e2 g2',
      }),
    );
    expect(paths(state)).toEqual([path('e4 e6 e8')]);
    expect(move(state, 'e4 e6 e8').board[square('e8')]).toBe('W');
  });

  const rows = 'a7 b7 c7 d7 a6 b6 c6 d6 h6 a5 c5';
  const back = 'a4 c4 a3 b3 c3 d3 g3 a2 b2 d2 f2 g2';

  it('example 6: promotion by a plain step ends the turn', () => {
    const state = position(board({ B: 'e8', b: rows, w: `f7 e3 ${back}` }));
    const next = move(state, 'f7 f8');
    expect(next.board[square('f8')]).toBe('W');
    expect(next.turn).toBe(1);
    const replies = paths(next);
    expect(replies.length).toBeGreaterThan(0);
    for (const route of replies) {
      expect(taken(next, route)).toHaveLength(2);
      expect(taken(next, route)).not.toContain(square('f8'));
    }
  });

  it('example 7: a man captures on across the far row', () => {
    const state = position(
      board({ B: 'e8', b: `f7 ${rows}`, w: `f6 ${back}` }),
    );
    expect(paths(state)).toEqual([path('f6 f8 d8')]);
    expect(move(state, 'f6 f8 d8').board[square('d8')]).toBe('W');
  });

  const lines = 'a2 b2 c2 d2 e2 f2 a3 b3 c3 d3 e3 g3 a4 c4';
  const wall = 'a7 b7 c7 d7 a6 b6 c6 d6 a5 c5 f5';

  it('example 8: equal captures by a man or a king are both open', () => {
    const state = position(
      board({ W: 'h1', w: `e5 ${lines}`, b: `${wall} h6` }),
    );
    expect(sorted(paths(state))).toEqual(
      sorted([path('e5 g5'), path('h1 h7'), path('h1 h8')]),
    );
  });

  it('example 9: a man that takes more goes before the king', () => {
    const state = position(
      board({ W: 'h1', w: `e5 ${lines}`, b: `${wall} f6 g6 h6` }),
    );
    expect(paths(state)).toEqual([path('e5 g5 g7')]);
  });

  it('example 10: a king that takes more goes before the man', () => {
    const state = position(
      board({ W: 'h1', w: `e5 ${lines}`, b: `${wall} e7 g7 f6 h6` }),
    );
    expect(paths(state)).toEqual([path('h1 h7 f7')]);
  });
});

describe('movement', () => {
  it('men step forward or sideways, never back or diagonally', () => {
    expect(sorted(paths(position(board({ w: 'd4', b: 'h8' }))))).toEqual(
      sorted([path('d4 d5'), path('d4 c4'), path('d4 e4')]),
    );
    expect(sorted(paths(position(board({ b: 'd4', w: 'a1' }), 1)))).toEqual(
      sorted([path('d4 d3'), path('d4 c4'), path('d4 e4')]),
    );
  });

  it('rows do not wrap around the board edge', () => {
    expect(sorted(paths(position(board({ w: 'h4', b: 'a5' }))))).toEqual(
      sorted([path('h4 h5'), path('h4 g4')]),
    );
  });

  it('a man cannot capture backwards', () => {
    const state = position(board({ w: 'd4', b: 'd3' }));
    expect(paths(state)).toContainEqual(path('d4 d5'));
  });

  it('a king flies and lands anywhere behind its victim', () => {
    expect(sorted(paths(position(board({ W: 'a1', b: 'a4' }))))).toEqual(
      sorted(['a5', 'a6', 'a7', 'a8'].map((to) => path(`a1 ${to}`))),
    );
  });

  it('cannot jump two pieces in a row', () => {
    const state = position(board({ W: 'a1', b: 'a4 a5' }));
    expect(paths(state).every((route) => route.at(-1)! < square('a4'))).toBe(
      true,
    );
  });

  it('removes each captured piece at once', () => {
    // The king ends on a square beyond one it could only cross because b1 is gone.
    const state = position(board({ W: 'a1', b: 'b1 c2 b3' }));
    const next = move(state, paths(state)[0]!.map(name).join(' '));
    expect(next.board.replaceAll('.', '')).toBe('W');
  });
});

const name = (at: number) => `${'abcdefgh'[at % 8]}${Math.floor(at / 8) + 1}`;

describe('ending', () => {
  it('wins by taking the last piece, even with one piece left', () => {
    const next = move(position(board({ w: 'a2', b: 'a3' })), 'a2 a4');
    expect(next.end).toEqual({ reason: 'no-moves', winner: 0 });
    expect(checkers.result(next)).toEqual({ winners: ['white'] });
  });

  it('wins when the opponent is blocked', () => {
    const state = position(board({ w: 'c8 a6 a5 b5 h1', b: 'a8 a7' }));
    expect(move(state, 'h1 h2').end).toBeNull();
    const blocked = position(board({ w: 'b8 c8 a6 a5 b7 c7 h1', b: 'a8 a7' }));
    expect(move(blocked, 'h1 h2').end).toEqual({
      reason: 'no-moves',
      winner: 0,
    });
  });

  it('draws at one piece each, not at one against two', () => {
    const two = move(position(board({ W: 'a1', b: 'a4 h7 g7' })), 'a1 a5');
    expect(two.end).toBeNull();
    const drawn = move(position(board({ w: 'a2', b: 'a3 h7' })), 'a2 a4');
    expect(drawn.end).toEqual({ reason: 'one-piece-each', winner: null });
    expect(checkers.result(drawn)).toEqual({ winners: [...players] });
  });

  it('draws on the third occurrence of a position', () => {
    let state = position(board({ W: 'a1 a2', B: 'h8 h7' }));
    const cycle = ['a1 b1', 'h8 g8', 'b1 a1', 'g8 h8'];
    for (let step = 0; step < 7; step++) state = move(state, cycle[step % 4]!);
    expect(state.end).toBeNull();
    state = move(state, cycle[3]!);
    expect(state.end).toEqual({
      reason: 'threefold-repetition',
      winner: null,
    });
  });

  it(`draws after ${quietLimit} moves without progress`, () => {
    const quiet = position(board({ W: 'a1 a2', B: 'h8 h7' }));
    const long = {
      ...quiet,
      history: [...Array<string>(quietLimit - 2).fill(''), quiet.history[0]!],
    };
    const before = move(long, 'a1 b1');
    expect(before.end).toBeNull();
    expect(move(before, 'h8 g8').end).toEqual({
      reason: 'no-progress',
      winner: null,
    });
  });

  it('a man step forward or a capture restarts the count', () => {
    const state = position(board({ w: 'a2 e4', W: 'h1', b: 'e6 c6 b7' }));
    const long = { ...state, history: Array<string>(quietLimit).fill('') };
    expect(move(long, 'a2 a3').history).toHaveLength(1);
    expect(move(long, 'a2 b2').end?.reason).toBe('no-progress');
  });

  it('resigns and agrees a draw out of turn', () => {
    const start = checkers.create({ players }, null);
    expect(act(start, 'black', { type: 'resign' }).end).toEqual({
      reason: 'resignation',
      winner: 0,
    });
    const offered = act(start, 'black', { type: 'offer-draw' });
    for (const actor of players)
      expect(
        checkers.validate(offered, { type: 'offer-draw' }, { actor }).ok,
      ).toBe(false);
    expect(
      checkers.validate(offered, { type: 'accept-draw' }, { actor: 'black' })
        .ok,
    ).toBe(false);
    const drawn = act(offered, 'white', { type: 'accept-draw' });
    expect(checkers.result(drawn)).toEqual({ winners: [...players] });
    expect(
      checkers.validate(drawn, { type: 'resign' }, { actor: 'white' }),
    ).toEqual({ ok: false, code: 'match-ended' });
  });

  it('an offer lapses when the other player moves, not the offerer', () => {
    const start = checkers.create({ players }, null);
    const offered = act(start, 'white', { type: 'offer-draw' });
    const mine = move(offered, 'a3 a4');
    expect(mine.offer).toBe(0);
    expect(move(mine, 'a6 a5').offer).toBe(-1);
  });
});
