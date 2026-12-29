import { readOptions } from '@masa/game-sdk';
import type {
  Context,
  FullState,
  GameModule,
  Outcome,
  ViewState,
} from '@masa/game-sdk';
import {
  cornerOf,
  lastHome,
  pawnCount,
  trackIndex,
  trackLength,
} from './board';
import { defaultOptions, raceOptions } from './options';
import type { RaceOptions } from './options';

/** This many sixes in one turn end it; the last one is not played. */
export const sixLimit = 3;
/** After this many rounds the match ends and progress decides. */
export const roundLimit = 300;

/** Moves the pawn with this progress by the rolled die, or out of the yard. */
export type Move = { readonly type: 'move'; readonly from: number };
export type RaceAction =
  | { readonly type: 'roll' }
  | Move
  | { readonly type: 'resign' }
  | { readonly type: 'remove-seat'; readonly seat: number };

/** A die for `roll`, the certified removal for `remove-seat`, null for everything else. */
export type RaceFacts = number | { readonly removed: number } | null;
/** A previously signed table may still contain only the first two options. */
type SavedOptions = Pick<RaceOptions, 'tries' | 'hit'> &
  Partial<Pick<RaceOptions, 'block'>>;
export type RaceConfig = {
  readonly players: readonly string[];
  readonly options?: SavedOptions;
};
export type RaceEvent = {
  readonly seat: number;
  readonly action: RaceAction;
  /** The rolled value, null unless the action is a roll. */
  readonly rolled: number | null;
};

export type SeatStatus = 'playing' | 'resigned' | 'removed';
export type EndReason = 'finished' | 'round-limit' | 'last-player';

type Match = {
  /** The house rules. Missing in a match from before there was a choice. */
  readonly options?: SavedOptions;
  /** Seats in turn order, clockwise. */
  readonly players: readonly string[];
  readonly status: readonly SeatStatus[];
  /**
   * Progress of each seat's pawns, ascending: 0 in the yard, 1 on the own start cell, 40 on the
   * last track cell, 41 to 44 at home. Empty once a seat is out of the match.
   */
  readonly pawns: readonly (readonly number[])[];
  /** The die to play now, null before a roll. */
  readonly rolled: number | null;
  readonly turn: number;
  /** Rolls without a legal move in this turn. */
  readonly misses: number;
  /** Sixes played in this turn. */
  readonly sixes: number;
  /** Starts at 1. */
  readonly round: number;
  readonly end: {
    readonly reason: EndReason;
    readonly winners: readonly number[];
  } | null;
};
export type RaceState = Match & FullState;
export type RaceView = Match & ViewState;

export const optionsOf = (match: Match): RaceOptions => ({
  ...defaultOptions,
  ...match.options,
});

/** Progress after moving a pawn, or null if it cannot move by this die. */
export function destination(
  own: readonly number[],
  from: number,
  die: number,
  block = false,
): number | null {
  if (from === 0 && die !== 6) return null;
  const to = from === 0 ? 1 : from + die;
  if (to > lastHome) return null;
  const occupants = own.filter((at) => at === to).length;
  if (occupants >= (block && to <= trackLength ? 2 : 1)) return null;
  // Pawns may be passed on the track, but not at home.
  const jumped = own.some((at) => at > trackLength && at > from && at < to);
  return jumped ? null : to;
}

/** Rival blocks apply to each track cell visited, including a yard entry. */
export function moveTo(match: Match, from: number, die: number): number | null {
  const { pawns, turn } = match;
  const block = optionsOf(match).block === 'yes';
  const to = destination(pawns[turn]!, from, die, block);
  if (!block || to === null) return to;
  const corner = cornerOf(turn, pawns.length);
  for (let at = from + 1; at <= Math.min(to, trackLength); at++) {
    const cell = trackIndex(corner, at);
    const closed = pawns.some(
      (group, seat) =>
        seat !== turn &&
        group.filter(
          (progress) =>
            trackIndex(cornerOf(seat, pawns.length), progress) === cell,
        ).length === 2,
    );
    if (closed) return null;
  }
  return to;
}

function movesOf(match: Match): Move[] {
  const { rolled, turn } = match;
  if (match.end || rolled === null) return [];
  return [...new Set(match.pawns[turn]!)]
    .filter((from) => moveTo(match, from, rolled) !== null)
    .map((from) => ({ type: 'move', from }));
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
      if (fields !== 2) return invalid;
      if (seat !== match.turn) return { ok: false, code: 'not-your-turn' };
      const move = movesOf(match).find(({ from }) => from === action.from);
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
const atYard = (pawns: readonly number[]) =>
  pawns.filter((at) => at === 0).length;
const atHome = (pawns: readonly number[]) =>
  pawns.filter((at) => at > trackLength).length;

function playing(match: Match): number[] {
  return match.status.flatMap((item, seat) => (item === 'playing' ? seat : []));
}

/** Most pawns at home, then most steps made. Seats equal in both share the win. */
function leaders(match: Match): number[] {
  const score = (seat: number) => {
    const pawns = match.pawns[seat]!;
    return atHome(pawns) * 1000 + pawns.reduce((sum, at) => sum + at, 0);
  };
  const seats = playing(match);
  const best = Math.max(...seats.map(score));
  return seats.filter((seat) => score(seat) === best);
}

/** Starts the next turn, or ends the match when the last round is over. */
function endTurn<M extends Match>(match: M): M {
  const seats = playing(match);
  const next = seats.find((seat) => seat > match.turn);
  const fresh = { ...match, rolled: null, misses: 0, sixes: 0 };
  if (next !== undefined) return { ...fresh, turn: next };
  if (match.round < roundLimit)
    return { ...fresh, turn: seats[0]!, round: match.round + 1 };
  return { ...fresh, end: { reason: 'round-limit', winners: leaders(match) } };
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

function roll<M extends Match>(match: M, die: number): M {
  const next = { ...match, rolled: die };
  if (die === 6 && match.sixes === sixLimit - 1) return endTurn(match);
  if (movesOf(next).length > 0) return next;
  const own = match.pawns[match.turn]!;
  const mayTryAgain =
    match.sixes === 0 &&
    match.misses < optionsOf(match).tries - 1 &&
    own.includes(0) &&
    own.every((at) => at === 0 || at > trackLength);
  return mayTryAgain ? { ...match, misses: match.misses + 1 } : endTurn(match);
}

/** The pawns after the seat to move plays `from`, with a rival it hits back in the yard. */
export function pawnsAfter(match: Match, { from }: Move): number[][] {
  const { pawns, players, turn } = match;
  const to = moveTo(match, from, match.rolled!)!;
  const cell = trackIndex(cornerOf(turn, players.length), to);
  return pawns.map((group, seat) => {
    if (seat === turn) {
      const index = group.indexOf(from);
      return ascending(group.map((at, item) => (item === index ? to : at)));
    }
    const corner = cornerOf(seat, players.length);
    return ascending(
      group.map((at) =>
        cell !== null && trackIndex(corner, at) === cell ? 0 : at,
      ),
    );
  });
}

function play<M extends Match>(match: M, move: Move): M {
  const { turn, rolled, sixes } = match;
  const next = { ...match, pawns: pawnsAfter(match, move) };
  if (atHome(next.pawns[turn]!) === pawnCount)
    return {
      ...next,
      rolled: null,
      end: { reason: 'finished', winners: [turn] },
    };
  if (rolled === 6) return { ...next, rolled: null, sixes: sixes + 1 };
  // A hit with a 6 brings no second extra roll.
  const hasHit = next.pawns.some(
    (pawns, seat) =>
      seat !== turn && atYard(pawns) > atYard(match.pawns[seat]!),
  );
  return hasHit && optionsOf(match).hit === 'again'
    ? { ...next, rolled: null }
    : endTurn(next);
}

function apply<M extends Match>(match: M, event: RaceEvent): M {
  const { seat, rolled } = event;
  const checked = check(match, event.action, seat);
  if (!checked.ok) throw new Error('Invalid race event');
  const action = checked.value;
  if (action.type === 'roll' ? !isDie(rolled) : rolled !== null)
    throw new Error('Invalid race event');

  switch (action.type) {
    case 'roll':
      return roll(match, rolled!);
    case 'move':
      return play(match, action);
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
  manifest: {
    id: 'race-board',
    version: 1,
    information: 'open',
    options: raceOptions,
  },

  create({ players, options }, facts) {
    if (
      players.length < 2 ||
      players.length > 4 ||
      new Set(players).size !== players.length ||
      ![...players].every(
        (id) => typeof id === 'string' && id.length > 0 && id.length <= 128,
      )
    )
      throw new Error('Invalid player roster');
    if (
      options !== undefined &&
      !readOptions(raceOptions, options) &&
      !readOptions(raceOptions.slice(0, 2), options)
    )
      throw new Error('Unknown options');
    if (facts !== null) throw new Error('The race takes no initial facts');
    return {
      kind: 'full',
      ...(options && { options: { ...options } }),
      players: [...players],
      status: players.map(() => 'playing'),
      pawns: players.map(() => Array<number>(pawnCount).fill(0)),
      rolled: null,
      turn: 0,
      misses: 0,
      sixes: 0,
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
