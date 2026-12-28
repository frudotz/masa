import { describe, expect, it } from 'vitest';
import { players, position, square } from './board.test-helper';
import { chess, legalActions } from './game';
import type { ChessAction, ChessState } from './game';
import { positionKey } from './position';
import type { Promotion } from './position';

function move(names: string, promotion?: Promotion) {
  const [from, to] = names.split(' ').map(square);
  return {
    type: 'move' as const,
    from: from!,
    to: to!,
    ...(promotion && { promotion }),
  };
}

function act(
  state: ChessState,
  actor: string,
  action: ChessAction,
): ChessState {
  const checked = chess.validate(state, action, { actor });
  if (!checked.ok) throw new Error(`${checked.code} ${JSON.stringify(action)}`);
  const event = chess.decide(state, checked.value, { actor }, null);
  if (!event.ok) throw new Error(event.code);
  return chess.reduce(state, event.value, 0);
}

const go = (state: ChessState, ...moves: string[]) =>
  moves.reduce((s, names) => act(s, players[s.turn], move(names)), state);

const can = (state: ChessState, names: string, promotion?: Promotion) =>
  chess.validate(state, move(names, promotion), {
    actor: players[state.turn],
  }).ok;

const claimable = (state: ChessState) =>
  legalActions(state).some((action) => action.type === 'claim-draw');

/** A state whose position has already had `quiet` moves without capture or pawn move. */
function aged(state: ChessState, quiet: number): ChessState {
  const filler = Array<string>(quiet).fill('');
  return { ...state, history: [...filler, state.history[0]!] };
}

const start = () => chess.create({ players }, null);

describe('movement', () => {
  it('castles both ways and moves the rook', () => {
    const state = position('r3k2r/8/8/8/8/8/8/R3K2R w KQkq -');
    expect(go(state, 'e1 g1').board.slice(0, 8)).toBe('R....RK.');
    expect(go(state, 'e1 c1').board.slice(0, 8)).toBe('..KR...R');
    expect(go(state, 'e1 g1', 'e8 c8').board.slice(56)).toBe('..kr...r');
  });

  it('does not castle out of, through or into check, or past a piece', () => {
    expect(can(position('4r1k1/8/8/8/8/8/8/R3K2R w KQ -'), 'e1 g1')).toBe(
      false,
    );
    const through = position('5rk1/8/8/8/8/8/8/R3K2R w KQ -');
    expect(can(through, 'e1 g1')).toBe(false);
    expect(can(through, 'e1 c1')).toBe(true);
    expect(can(position('6rk/8/8/8/8/8/8/R3K2R w KQ -'), 'e1 g1')).toBe(false);
    // An attacked b1 does not matter, an occupied one does.
    expect(can(position('1r4k1/8/8/8/8/8/8/R3K2R w KQ -'), 'e1 c1')).toBe(true);
    expect(can(position('6k1/8/8/8/8/8/8/RN2K2R w KQ -'), 'e1 c1')).toBe(false);
  });

  it('loses the right when the king or rook moves or the rook is taken', () => {
    const state = position('r3k2r/8/8/8/8/8/8/R3K2R w KQkq -');
    const back = go(state, 'h1 h2', 'a8 b8', 'h2 h1', 'b8 a8');
    expect(back.castling).toBe(2 | 4);
    expect(go(state, 'e1 e2').castling).toBe(12);
    expect(go(state, 'a1 a8').castling).toBe(1 | 4);
  });

  it('takes en passant only right after the double step', () => {
    const state = position('4k3/3p4/8/4P3/8/8/8/4K3 b - -');
    const passed = go(state, 'd7 d5');
    expect(passed.ep).toBe(square('d6'));
    const taken = go(passed, 'e5 d6');
    expect(taken.board[square('d5')]).toBe('.');
    expect(can(go(passed, 'e1 e2', 'e8 e7'), 'e5 d6')).toBe(false);
  });

  it('keeps no en passant square when the capture would expose the king', () => {
    const state = position('8/3p4/8/K3P2r/8/8/8/7k b - -');
    expect(go(state, 'd7 d5').ep).toBe(-1);
  });

  it('requires a promotion piece, on the last rank only', () => {
    const state = position('8/P6k/8/8/8/8/7p/K7 w - -');
    expect(can(state, 'a7 a8')).toBe(false);
    for (const piece of ['q', 'r', 'b', 'n'] as const)
      expect(can(state, 'a7 a8', piece)).toBe(true);
    const next = act(state, 'white', move('a7 a8', 'n'));
    expect(next.board[square('a8')]).toBe('N');
    expect(act(next, 'black', move('h2 h1', 'r')).board[7]).toBe('r');
    expect(can(start(), 'e2 e4', 'q')).toBe(false);
  });
});

describe('ending', () => {
  it('ends in checkmate', () => {
    const mated = go(start(), 'f2 f3', 'e7 e5', 'g2 g4', 'd8 h4');
    expect(mated.end).toEqual({ reason: 'checkmate', winner: 1 });
    expect(chess.result(mated)).toEqual({ winners: ['black'] });
    expect(legalActions(mated)).toEqual([]);
  });

  it('ends in stalemate', () => {
    const stale = go(position('7k/8/8/6Q1/8/8/8/K7 w - -'), 'g5 g6');
    expect(stale.end).toEqual({ reason: 'stalemate', winner: null });
    expect(chess.result(stale)).toEqual({ winners: [...players] });
  });

  it.each([
    ['K v K', '4k3/8/8/8/8/8/3q4/4K3 w - -', true],
    ['K v K+B', '4kb2/8/8/8/8/8/3q4/4K3 w - -', true],
    ['K+B v K', '4k3/8/8/8/8/8/3q4/2B1K3 w - -', true],
    ['K+N v K', '4k3/8/8/8/8/8/3q4/1N2K3 w - -', true],
    ['K v K+N', '1n2k3/8/8/8/8/8/3q4/4K3 w - -', true],
    ['bishops on one colour', '4kb2/8/8/8/8/8/3q4/2B1K3 w - -', true],
    ['bishops on two colours', '2b1k3/8/8/8/8/8/3q4/2B1K3 w - -', false],
    ['K+N v K+N', '1n2k3/8/8/8/8/8/3q4/1N2K3 w - -', false],
    ['two knights', '4k3/8/8/8/8/8/3q4/1N2K1N1 w - -', false],
    ['two bishops', '4k3/8/8/8/8/8/3q4/2B1KB2 w - -', false],
    ['a pawn left', '4k3/8/8/8/8/8/3q3P/4K3 w - -', false],
  ])('after Kxd2, %s', (_, fen, dead) => {
    const next = go(position(fen), 'e1 d2');
    expect(next.end?.reason ?? null).toBe(
      dead ? 'insufficient-material' : null,
    );
  });

  const shuffle = ['g1 f3', 'g8 f6', 'f3 g1', 'f6 g8'];

  it('lets the player to move claim the third occurrence', () => {
    let state = go(start(), ...shuffle, ...shuffle.slice(0, 3));
    expect(claimable(state)).toBe(false);
    state = go(state, shuffle[3]!);
    expect(state.end).toBeNull();
    expect(claimable(state)).toBe(true);
    expect(
      chess.validate(state, { type: 'claim-draw' }, { actor: 'black' }),
    ).toEqual({ ok: false, code: 'not-your-turn' });
    expect(act(state, 'white', { type: 'claim-draw' }).end).toEqual({
      reason: 'threefold-claim',
      winner: null,
    });
  });

  it('lets a claim declare the move that repeats', () => {
    const state = go(start(), ...shuffle, ...shuffle.slice(0, 3));
    const { from, to } = move('f6 g8');
    const claimed = act(state, 'black', {
      type: 'claim-draw',
      move: { from, to },
    });
    expect(claimed.end?.reason).toBe('threefold-claim');
    expect(claimed.board).toBe(state.board);
    expect(
      chess.validate(
        state,
        { type: 'claim-draw', move: { from: square('e7'), to: square('e5') } },
        { actor: 'black' },
      ).ok,
    ).toBe(false);
  });

  it('draws by itself on the fifth occurrence', () => {
    let state = start();
    for (let round = 0; round < 3; round++) state = go(state, ...shuffle);
    state = go(state, ...shuffle.slice(0, 3));
    expect(state.end).toBeNull();
    expect(go(state, shuffle[3]!).end).toEqual({
      reason: 'fivefold-repetition',
      winner: null,
    });
  });

  it('counts castling rights as part of a position', () => {
    const state = position('r3k2r/8/8/8/8/8/8/R3K2R w KQkq -');
    const around = ['h1 h2', 'h8 h7', 'h2 h1', 'h7 h8'];
    expect(claimable(go(state, ...around, ...around))).toBe(false);
    expect(claimable(go(state, ...around, ...around, ...around))).toBe(true);
  });

  const endgame = () => position('4k3/8/8/8/8/8/4P3/R3K3 w - -');

  it('opens the fifty-move claim at 100 plies without progress', () => {
    expect(claimable(aged(endgame(), 99))).toBe(false);
    expect(claimable(aged(endgame(), 100))).toBe(true);
    const next = go(aged(endgame(), 99), 'a1 a2');
    expect(act(next, 'black', { type: 'claim-draw' }).end?.reason).toBe(
      'fifty-move-claim',
    );
    expect(go(aged(endgame(), 99), 'e2 e3').history).toHaveLength(1);
  });

  it('draws by itself at 150 plies, unless that move mates', () => {
    expect(go(aged(endgame(), 148), 'a1 a2').end).toBeNull();
    expect(go(aged(endgame(), 149), 'a1 a2').end?.reason).toBe(
      'seventy-five-moves',
    );
    const mate = position('6k1/5ppp/8/8/8/8/8/R3K3 w - -');
    expect(go(aged(mate, 149), 'a1 a8').end).toEqual({
      reason: 'checkmate',
      winner: 0,
    });
  });

  it('resigns out of turn, and draws when the opponent has a bare king', () => {
    expect(act(start(), 'black', { type: 'resign' }).end).toEqual({
      reason: 'resignation',
      winner: 0,
    });
    const bare = position('4k3/8/8/8/8/8/4P3/4K3 w - -');
    expect(act(bare, 'white', { type: 'resign' }).end?.winner).toBeNull();
    expect(act(bare, 'black', { type: 'resign' }).end?.winner).toBe(0);
  });

  it('offers and accepts a draw; a move by the other side declines', () => {
    const offered = act(start(), 'white', { type: 'offer-draw' });
    expect(
      chess.validate(offered, { type: 'accept-draw' }, { actor: 'white' }).ok,
    ).toBe(false);
    const agreed = act(offered, 'black', { type: 'accept-draw' });
    expect(chess.result(agreed)).toEqual({ winners: [...players] });
    const mine = go(offered, 'e2 e4');
    expect(mine.offer).toBe(0);
    expect(go(mine, 'e7 e5').offer).toBe(-1);
  });

  it('keys tell positions apart', () => {
    const keys = [
      '4k3/8/8/8/8/8/8/R3K3 w - -',
      '4k3/8/8/8/8/8/8/R3K3 b - -',
      '4k3/8/8/8/8/8/8/R3K3 w Q -',
      '4k3/8/8/8/8/8/8/1R2K3 w - -',
    ].map((fen) => positionKey(position(fen)));
    expect(new Set(keys).size).toBe(keys.length);
  });
});
