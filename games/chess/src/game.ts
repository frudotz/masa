import type {
  Context,
  FullState,
  GameModule,
  Json,
  Outcome,
  ViewState,
} from '@masa/game-sdk';
import {
  inCheck,
  insufficientMaterial,
  legalMoves,
  owner,
  play,
  positionKey,
  startPosition,
} from './position';
import type { Move, Position, Seat } from './position';

export type ChessAction =
  | ({ readonly type: 'move' } & Move)
  /** With `move`: the declared next move would create the drawn position (FIDE 9.2.1, 9.3.1). */
  | { readonly type: 'claim-draw'; readonly move?: Move }
  | { readonly type: 'resign' }
  | { readonly type: 'offer-draw' }
  | { readonly type: 'accept-draw' };

export type EndReason =
  | 'checkmate'
  | 'resignation'
  | 'stalemate'
  | 'insufficient-material'
  | 'fivefold-repetition'
  | 'seventy-five-moves'
  | 'threefold-claim'
  | 'fifty-move-claim'
  | 'agreement';

export type ChessConfig = { readonly players: readonly string[] };
export type ChessEvent = {
  readonly seat: Seat;
  readonly action: ChessAction;
};

type Match = Position & {
  /** Seat 0 is White. */
  readonly players: readonly string[];
  /** Position keys since the last capture or pawn move, current one last. */
  readonly history: readonly string[];
  /** Seat with an open draw offer, or -1. It lapses when the other player moves. */
  readonly offer: number;
  /** `winner` null is a draw. */
  readonly end: {
    readonly reason: EndReason;
    readonly winner: Seat | null;
  } | null;
};
export type ChessState = Match & FullState;
export type ChessView = Match & ViewState;

const other = (seat: Seat): Seat => (seat === 0 ? 1 : 0);

function claim(position: Position, history: readonly string[]) {
  const key = positionKey(position);
  if (history.filter((item) => item === key).length >= 3)
    return 'threefold-claim';
  return history.length > 100 ? 'fifty-move-claim' : null;
}

function advance(match: Match, move: Move) {
  const position = play(match, move);
  const irreversible =
    match.board[move.from]!.toLowerCase() === 'p' ||
    match.board[move.to] !== '.';
  const key = positionKey(position);
  const history = irreversible ? [key] : [...match.history, key];
  return { position, history };
}

/** The moves of the side to move, plus a draw claim on the current position when one is open. */
export function legalActions(match: ChessState | ChessView): ChessAction[] {
  if (match.end) return [];
  const actions: ChessAction[] = legalMoves(match).map((move) => ({
    type: 'move',
    ...move,
  }));
  if (claim(match, match.history)) actions.push({ type: 'claim-draw' });
  return actions;
}

function plain(input: unknown): Readonly<Record<string, unknown>> | null {
  return typeof input === 'object' &&
    input !== null &&
    Object.getPrototypeOf(input) === Object.prototype
    ? (input as Readonly<Record<string, unknown>>)
    : null;
}

/** The legal move that `input` names with exactly the expected fields, plus `extra` more. */
function findMove(
  match: Match,
  input: Readonly<Record<string, unknown>>,
  extra: number,
): Move | undefined {
  const move = legalMoves(match).find(
    (item) =>
      item.from === input.from &&
      item.to === input.to &&
      item.promotion === input.promotion,
  );
  const fields = (move?.promotion ? 3 : 2) + extra;
  return Object.keys(input).length === fields ? move : undefined;
}

function check(
  match: Match,
  input: unknown,
  seat: number,
): Outcome<ChessAction> {
  const invalid = { ok: false, code: 'invalid-action' } as const;
  const illegal = { ok: false, code: 'illegal-action' } as const;
  if (match.end) return { ok: false, code: 'match-ended' };
  const action = plain(input);
  if (!action || seat < 0) return invalid;
  const fields = Object.keys(action).length;
  const waiting = { ok: false, code: 'not-your-turn' } as const;

  switch (action.type) {
    case 'resign':
      return fields === 1 ? { ok: true, value: { type: 'resign' } } : invalid;
    case 'offer-draw':
      if (fields !== 1) return invalid;
      return match.offer === -1
        ? { ok: true, value: { type: 'offer-draw' } }
        : illegal;
    case 'accept-draw':
      if (fields !== 1) return invalid;
      return match.offer !== -1 && match.offer !== seat
        ? { ok: true, value: { type: 'accept-draw' } }
        : illegal;
    case 'move': {
      if (seat !== match.turn) return waiting;
      const move = findMove(match, action, 1);
      return move ? { ok: true, value: { type: 'move', ...move } } : illegal;
    }
    case 'claim-draw': {
      if (seat !== match.turn) return waiting;
      if (fields === 1)
        return claim(match, match.history)
          ? { ok: true, value: { type: 'claim-draw' } }
          : illegal;
      const declared = plain(action.move);
      if (fields !== 2 || !declared) return invalid;
      const move = findMove(match, declared, 0);
      if (!move) return illegal;
      const next = advance(match, move);
      return claim(next.position, next.history)
        ? { ok: true, value: { type: 'claim-draw', move } }
        : illegal;
    }
    default:
      return invalid;
  }
}

function outcome(position: Position, history: readonly string[]): Match['end'] {
  if (legalMoves(position).length === 0)
    return inCheck(position)
      ? { reason: 'checkmate', winner: other(position.turn) }
      : { reason: 'stalemate', winner: null };
  const draw = (reason: EndReason) => ({ reason, winner: null });
  if (insufficientMaterial(position.board))
    return draw('insufficient-material');
  const key = history[history.length - 1];
  if (history.filter((item) => item === key).length >= 5)
    return draw('fivefold-repetition');
  return history.length > 150 ? draw('seventy-five-moves') : null;
}

function apply<M extends Match>(match: M, event: ChessEvent): M {
  const checked = check(match, event.action, event.seat);
  if (!checked.ok) throw new Error('Invalid chess event');
  const action = checked.value;
  const { seat } = event;
  switch (action.type) {
    case 'offer-draw':
      return { ...match, offer: seat };
    case 'accept-draw':
      return {
        ...match,
        offer: -1,
        end: { reason: 'agreement', winner: null },
      };
    case 'resign': {
      // FIDE 5.1.2: resigning against a bare king is a draw, as that king can never mate.
      const winner = other(seat);
      const bare =
        [...match.board].filter((piece) => owner(piece) === winner).length ===
        1;
      return {
        ...match,
        offer: -1,
        end: { reason: 'resignation', winner: bare ? null : winner },
      };
    }
    case 'claim-draw': {
      const next = action.move
        ? advance(match, action.move)
        : { position: match, history: match.history };
      const reason = claim(next.position, next.history)!;
      return { ...match, offer: -1, end: { reason, winner: null } };
    }
    case 'move': {
      const { position, history } = advance(match, action);
      return {
        ...match,
        ...position,
        history,
        offer: match.offer === seat ? seat : -1,
        end: outcome(position, history),
      };
    }
  }
}

function seatOf(match: Match, { actor }: Context): number {
  return match.players.indexOf(actor);
}

export const chess: GameModule<
  ChessState,
  ChessAction,
  ChessEvent,
  ChessView,
  ChessEvent,
  ChessConfig,
  Json
> = {
  manifest: { id: 'chess', version: 1, information: 'open' },

  create({ players }, facts) {
    if (
      players.length !== 2 ||
      players[0] === players[1] ||
      ![...players].every(
        (id) => typeof id === 'string' && id.length > 0 && id.length <= 128,
      )
    )
      throw new Error('Invalid player roster');
    if (facts !== null) throw new Error('Chess takes no initial facts');
    return {
      kind: 'full',
      players: [...players],
      ...startPosition,
      history: [positionKey(startPosition)],
      offer: -1,
      end: null,
    };
  },

  hasPlayer: (state, playerId) => state.players.includes(playerId),

  validate: (state, input, context) =>
    check(state, input, seatOf(state, context)),

  decide(state, action, context, facts) {
    if (facts !== null) return { ok: false, code: 'invalid-facts' };
    const seat = seatOf(state, context) as Seat;
    return { ok: true, value: { seat, action } };
  },

  reduce: (state, event) => apply(state, event),
  project: (state) => ({ ...state, kind: 'view' }),
  projectEvent: (event) => event,
  reduceView: (view, event) => apply(view, event),

  result({ end, players }) {
    if (!end) return null;
    return {
      winners: end.winner === null ? [...players] : [players[end.winner]!],
    };
  },
};
