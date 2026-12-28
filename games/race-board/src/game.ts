import type {
  Context,
  FullState,
  GameModule,
  Outcome,
  ViewState,
} from '@masa/game-sdk';
import { cells, distance, finish, reach, start } from './board';

export const pawnCount = 3;
/** Value of the shared die before the first roll. */
export const firstTableDie = 3;
/** After this many rounds the match ends and progress decides. */
export const roundLimit = 60;

/** `die` is the value used; the other die stays on the table. */
export type Move = {
  readonly type: 'move';
  readonly from: number;
  readonly to: number;
  readonly die: number;
};
export type RaceAction =
  | { readonly type: 'roll' }
  | Move
  | { readonly type: 'resign' }
  | { readonly type: 'remove-seat'; readonly seat: number };

/** A die for `roll`, the certified removal for `remove-seat`, null for everything else. */
export type RaceFacts = number | { readonly removed: number } | null;
export type RaceConfig = { readonly players: readonly string[] };
export type RaceEvent = {
  readonly seat: number;
  readonly action: RaceAction;
  /** The rolled value, null unless the action is a roll. */
  readonly rolled: number | null;
};

export type SeatStatus = 'playing' | 'resigned' | 'removed';
export type EndReason = 'finished' | 'round-limit' | 'last-player';

type Match = {
  /** Seats in turn order. */
  readonly players: readonly string[];
  readonly status: readonly SeatStatus[];
  /** Cell ids per seat, ascending. Empty once a seat is out of the match. */
  readonly pawns: readonly (readonly number[])[];
  /** Pawns each seat has sent back; breaks a tie between seats that finish in the same round. */
  readonly hits: readonly number[];
  /** The die anyone may use on their turn. */
  readonly table: number;
  /** The die rolled this turn, null before the roll. */
  readonly rolled: number | null;
  readonly turn: number;
  /** Starts at 1. */
  readonly round: number;
  readonly end: {
    readonly reason: EndReason;
    readonly winners: readonly number[];
  } | null;
};
export type RaceState = Match & FullState;
export type RaceView = Match & ViewState;

function movesOf(match: Match): Move[] {
  const { rolled, table, turn } = match;
  if (match.end || rolled === null) return [];
  const own = match.pawns[turn]!;
  const dice = rolled === table ? [rolled] : [rolled, table];
  return [...new Set(own)].flatMap((from) =>
    dice.flatMap((die) =>
      reach(from, die)
        .filter((to) => {
          const { kind } = cells[to]!;
          if (kind === 'junction') return true;
          return kind === 'pocket'
            ? !match.pawns.some((pawns) => pawns.includes(to))
            : !own.includes(to);
        })
        .map((to): Move => ({ type: 'move', from, to, die })),
    ),
  );
}

/** What the seat to move can do. Resigning and seat removal are not listed. */
export function legalActions(match: RaceState | RaceView): RaceAction[] {
  if (match.end) return [];
  return match.rolled === null ? [{ type: 'roll' }] : movesOf(match);
}

function check(
  match: Match,
  input: unknown,
  seat: number,
): Outcome<RaceAction> {
  const invalid = { ok: false, code: 'invalid-action' } as const;
  const illegal = { ok: false, code: 'illegal-action' } as const;
  if (match.end) return { ok: false, code: 'match-ended' };
  if (
    typeof input !== 'object' ||
    input === null ||
    Object.getPrototypeOf(input) !== Object.prototype ||
    !match.players[seat]
  )
    return invalid;
  if (match.status[seat] === 'removed') return illegal;
  const action = input as Readonly<Record<string, unknown>>;
  const fields = Object.keys(action).length;

  switch (action.type) {
    case 'roll':
      if (fields !== 1) return invalid;
      if (seat !== match.turn) return { ok: false, code: 'not-your-turn' };
      return match.rolled === null
        ? { ok: true, value: { type: 'roll' } }
        : illegal;
    case 'move': {
      if (fields !== 4) return invalid;
      if (seat !== match.turn) return { ok: false, code: 'not-your-turn' };
      const move = movesOf(match).find(
        ({ from, to, die }) =>
          from === action.from && to === action.to && die === action.die,
      );
      return move ? { ok: true, value: move } : illegal;
    }
    case 'resign':
      if (fields !== 1) return invalid;
      return match.status[seat] === 'playing'
        ? { ok: true, value: { type: 'resign' } }
        : illegal;
    case 'remove-seat': {
      const leaver = action.seat;
      if (
        fields !== 2 ||
        typeof leaver !== 'number' ||
        match.players[leaver] === undefined
      )
        return invalid;
      const members = match.status.filter((item) => item !== 'removed').length;
      return members >= 3 &&
        leaver !== seat &&
        match.status[leaver] !== 'removed'
        ? { ok: true, value: { type: 'remove-seat', seat: leaver } }
        : illegal;
    }
    default:
      return invalid;
  }
}

function isDie(value: unknown): value is number {
  return Number.isInteger(value) && Number(value) >= 1 && Number(value) <= 6;
}

const ascending = (pawns: readonly number[]) =>
  [...pawns].sort((a, b) => a - b);
const isHome = (pawns: readonly number[]) => pawns.every((at) => at === finish);

function playing(match: Match): number[] {
  return match.status.flatMap((item, seat) => (item === 'playing' ? seat : []));
}

/** Most pawns home, then fewest steps left, then most hits. Seats equal in all three share. */
function leaders(match: Match): number[] {
  const seats = playing(match);
  const keys = [
    (seat: number) => match.pawns[seat]!.filter((at) => at === finish).length,
    (seat: number) =>
      -match.pawns[seat]!.reduce((sum, at) => sum + distance[at]!, 0),
    (seat: number) => match.hits[seat]!,
  ];
  return keys.reduce((left, key) => {
    const best = Math.max(...left.map(key));
    return left.filter((seat) => key(seat) === best);
  }, seats);
}

/** Passes the turn on. A match ends only here, after a full round, or in `withdraw`. */
function endTurn<M extends Match>(match: M): M {
  const seats = playing(match);
  const next = seats.find((seat) => seat > match.turn);
  if (next !== undefined) return { ...match, rolled: null, turn: next };
  const finished = seats.some((seat) => isHome(match.pawns[seat]!));
  if (finished || match.round >= roundLimit)
    return {
      ...match,
      rolled: null,
      end: {
        reason: finished ? 'finished' : 'round-limit',
        winners: leaders(match),
      },
    };
  return { ...match, rolled: null, turn: seats[0]!, round: match.round + 1 };
}

function withdraw<M extends Match>(match: M, seat: number, to: SeatStatus): M {
  const next = {
    ...match,
    status: match.status.map((item, index) => (index === seat ? to : item)),
    pawns: match.pawns.map((pawns, index) => (index === seat ? [] : pawns)),
  };
  if (match.status[seat] !== 'playing') return next;
  const winners = playing(next);
  if (winners.length === 1)
    return { ...next, rolled: null, end: { reason: 'last-player', winners } };
  return seat === match.turn ? endTurn(next) : next;
}

/** The pawns after a move by the seat to move, with anyone it hit sent back. */
export function pawnsAfter(match: Match, { from, to }: Move): number[][] {
  return match.pawns.map((pawns, seat) => {
    if (seat === match.turn) {
      const index = pawns.indexOf(from);
      return ascending(pawns.map((at, item) => (item === index ? to : at)));
    }
    if (cells[to]!.kind !== 'open') return [...pawns];
    return ascending(pawns.map((at) => (at === to ? cells[to]!.base : at)));
  });
}

function apply<M extends Match>(match: M, event: RaceEvent): M {
  const { seat, rolled } = event;
  const checked = check(match, event.action, seat);
  if (!checked.ok) throw new Error('Invalid race event');
  const action = checked.value;
  if (action.type === 'roll' ? !isDie(rolled) : rolled !== null)
    throw new Error('Invalid race event');

  switch (action.type) {
    case 'roll': {
      const next = { ...match, rolled };
      // Forced pass: the new die replaces the one nobody could use.
      return movesOf(next).length > 0
        ? next
        : endTurn({ ...match, table: rolled! });
    }
    case 'move': {
      const hit =
        cells[action.to]!.kind === 'open' &&
        match.pawns.some((pawns) => pawns.includes(action.to));
      return endTurn({
        ...match,
        hits: match.hits.map((count, index) =>
          index === seat && hit ? count + 1 : count,
        ),
        pawns: pawnsAfter(match, action),
        table: action.die === match.rolled ? match.table : match.rolled!,
      });
    }
    case 'resign':
      return withdraw(match, seat, 'resigned');
    case 'remove-seat':
      return withdraw(match, action.seat, 'removed');
  }
}

function certifies(facts: unknown, seat: number): boolean {
  return (
    typeof facts === 'object' &&
    facts !== null &&
    Object.keys(facts).length === 1 &&
    'removed' in facts &&
    facts.removed === seat
  );
}

function seatOf(match: Match, { actor }: Context): number {
  return match.players.indexOf(actor);
}

export const raceBoard: GameModule<
  RaceState,
  RaceAction,
  RaceEvent,
  RaceView,
  RaceEvent,
  RaceConfig,
  null
> = {
  manifest: { id: 'race-board', version: 1, information: 'open' },

  create({ players }, facts) {
    if (
      players.length < 2 ||
      players.length > 4 ||
      new Set(players).size !== players.length ||
      ![...players].every(
        (id) => typeof id === 'string' && id.length > 0 && id.length <= 128,
      )
    )
      throw new Error('Invalid player roster');
    if (facts !== null) throw new Error('The race takes no initial facts');
    return {
      kind: 'full',
      players: [...players],
      status: players.map(() => 'playing'),
      pawns: players.map(() => Array<number>(pawnCount).fill(start)),
      hits: players.map(() => 0),
      table: firstTableDie,
      rolled: null,
      turn: 0,
      round: 1,
      end: null,
    };
  },

  hasPlayer: (state, playerId) => state.players.includes(playerId),

  validate: (state, input, context) =>
    check(state, input, seatOf(state, context)),

  decide(state, action, context, facts) {
    const seat = seatOf(state, context);
    if (action.type === 'roll')
      return isDie(facts)
        ? { ok: true, value: { seat, action, rolled: facts } }
        : { ok: false, code: 'invalid-facts' };
    const proven =
      action.type === 'remove-seat'
        ? certifies(facts, action.seat)
        : facts === null;
    return proven
      ? { ok: true, value: { seat, action, rolled: null } }
      : { ok: false, code: 'invalid-facts' };
  },

  reduce: (state, event) => apply(state, event),
  project: (state) => ({ ...state, kind: 'view' }),
  projectEvent: (event) => event,
  reduceView: (view, event) => apply(view, event),

  result: ({ end, players }) =>
    end && { winners: end.winners.map((seat) => players[seat]!) },
};
