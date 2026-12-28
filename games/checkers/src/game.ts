import type {
  Context,
  FullState,
  GameModule,
  Json,
  Outcome,
  ViewState,
} from '@masa/game-sdk';
import { legalPaths, owner, play, startBoard } from './moves';
import type { Path, Seat } from './moves';

export type CheckersAction =
  | { readonly type: 'move'; readonly path: Path }
  | { readonly type: 'resign' }
  | { readonly type: 'offer-draw' }
  | { readonly type: 'accept-draw' };

export type EndReason =
  | 'no-moves'
  | 'resignation'
  | 'one-piece-each'
  | 'threefold-repetition'
  | 'no-progress'
  | 'agreement';

export type CheckersConfig = { readonly players: readonly string[] };
export type CheckersEvent = {
  readonly seat: Seat;
  readonly action: CheckersAction;
};

type Match = {
  /** Seat 0 is White and moves first. */
  readonly players: readonly string[];
  readonly board: string;
  readonly turn: Seat;
  /** Position keys since the last capture or forward step of a man, current one last. */
  readonly history: readonly string[];
  /** Seat with an open draw offer, or -1. It lapses when the other player moves. */
  readonly offer: number;
  /** `winner` null is a draw. */
  readonly end: {
    readonly reason: EndReason;
    readonly winner: Seat | null;
  } | null;
};
export type CheckersState = Match & FullState;
export type CheckersView = Match & ViewState;

/** Moves without progress that end the match: 16 by each side. */
export const quietLimit = 32;

const other = (seat: Seat): Seat => (seat === 0 ? 1 : 0);

export function positionKey(board: string, turn: Seat): string {
  return `${board.replace(/\.+/g, (run) => String(run.length))} ${turn}`;
}

/** The moves of the side to move. Resigning and draw offers are not listed. */
export function legalActions(
  match: CheckersState | CheckersView,
): CheckersAction[] {
  if (match.end) return [];
  return legalPaths(match.board, match.turn).map((path) => ({
    type: 'move',
    path,
  }));
}

function check(
  match: Match,
  input: unknown,
  seat: number,
): Outcome<CheckersAction> {
  const invalid = { ok: false, code: 'invalid-action' } as const;
  const illegal = { ok: false, code: 'illegal-action' } as const;
  if (match.end) return { ok: false, code: 'match-ended' };
  if (
    typeof input !== 'object' ||
    input === null ||
    Object.getPrototypeOf(input) !== Object.prototype ||
    seat < 0
  )
    return invalid;
  const action = input as Readonly<Record<string, unknown>>;
  const fields = Object.keys(action).length;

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
      if (seat !== match.turn) return { ok: false, code: 'not-your-turn' };
      const given = action.path;
      if (fields !== 2 || !Array.isArray(given)) return invalid;
      const path = legalPaths(match.board, match.turn).find(
        (item) =>
          item.length === given.length &&
          item.every((square, index) => square === given[index]),
      );
      return path ? { ok: true, value: { type: 'move', path } } : illegal;
    }
    default:
      return invalid;
  }
}

function outcome(
  board: string,
  turn: Seat,
  history: readonly string[],
): Match['end'] {
  if (legalPaths(board, turn).length === 0)
    return { reason: 'no-moves', winner: other(turn) };
  const draw = (reason: EndReason) => ({ reason, winner: null });
  const pieces = [...board].filter((piece) => piece !== '.');
  if (pieces.length === 2 && owner(pieces[0]!) !== owner(pieces[1]!))
    return draw('one-piece-each');
  const key = history[history.length - 1];
  if (history.filter((item) => item === key).length >= 3)
    return draw('threefold-repetition');
  return history.length > quietLimit ? draw('no-progress') : null;
}

function apply<M extends Match>(match: M, event: CheckersEvent): M {
  const checked = check(match, event.action, event.seat);
  if (!checked.ok) throw new Error('Invalid checkers event');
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
    case 'resign':
      return {
        ...match,
        offer: -1,
        end: { reason: 'resignation', winner: other(seat) },
      };
    case 'move': {
      const { board, captured, forwardStep } = play(match.board, action.path);
      const turn = other(match.turn);
      const key = positionKey(board, turn);
      const history =
        captured > 0 || forwardStep ? [key] : [...match.history, key];
      return {
        ...match,
        board,
        turn,
        history,
        offer: match.offer === seat ? seat : -1,
        end: outcome(board, turn, history),
      };
    }
  }
}

function seatOf(match: Match, { actor }: Context): number {
  return match.players.indexOf(actor);
}

export const checkers: GameModule<
  CheckersState,
  CheckersAction,
  CheckersEvent,
  CheckersView,
  CheckersEvent,
  CheckersConfig,
  Json
> = {
  manifest: { id: 'checkers', version: 1, information: 'open' },

  create({ players }, facts) {
    if (
      players.length !== 2 ||
      players[0] === players[1] ||
      ![...players].every(
        (id) => typeof id === 'string' && id.length > 0 && id.length <= 128,
      )
    )
      throw new Error('Invalid player roster');
    if (facts !== null) throw new Error('Checkers takes no initial facts');
    return {
      kind: 'full',
      players: [...players],
      board: startBoard,
      turn: 0,
      history: [positionKey(startBoard, 0)],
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
