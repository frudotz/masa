import type { GameModule, Outcome, Viewer } from '@masa/game-sdk';
import { isOrder, suits, suitOf, strength } from './cards';
import type { Suit } from './cards';

export const handLimit = 11;
const seats = [0, 1, 2, 3];
const next = (seat: number) => (seat + 1) % 4;
export type BatakConfig = {
  readonly players: readonly string[];
  readonly first?: number;
};
export type BatakAction =
  | { readonly type: 'bid'; readonly bid: number }
  | { readonly type: 'pass' }
  | { readonly type: 'trump'; readonly suit: Suit }
  | { readonly type: 'play'; readonly card: number }
  | { readonly type: 'deal' }
  | { readonly type: 'resign' };

type Play = { readonly seat: number; readonly card: number };
export type Table = {
  readonly players: readonly string[];
  readonly first: number;
  readonly hand: number;
  readonly phase: 'bidding' | 'trump' | 'playing' | 'over';
  readonly turn: number;
  readonly scores: readonly number[];
  readonly sizes: readonly number[];
  readonly bid: number;
  readonly bidder: number | null;
  readonly passed: readonly number[];
  readonly trump: Suit | null;
  readonly broken: boolean;
  readonly tricks: readonly number[];
  /** All face-up cards this hand, including the current trick. */
  readonly played: readonly Play[];
  readonly trick: readonly Play[];
  readonly voids: readonly (readonly Suit[])[];
  readonly result: { readonly points: readonly number[] } | null;
  readonly end: {
    readonly reason: 'score' | 'resignation';
    readonly winners: readonly number[];
  } | null;
};
type Hands = readonly (readonly number[])[];
export type BatakState = {
  readonly kind: 'full';
  readonly table: Table;
  readonly hands: Hands;
};
export type BatakView = {
  readonly kind: 'view';
  readonly table: Table;
  readonly seat: number | null;
  readonly hand: readonly number[];
};
type Change = {
  readonly table: Table;
  readonly actor: number;
  readonly action: BatakAction;
};
export type BatakEvent = Change & {
  readonly kind: 'full';
  readonly opening: Hands | null;
};
export type BatakViewEvent = Change & {
  readonly kind: 'view';
  readonly hand: readonly number[] | null;
};

function fresh(
  players: readonly string[],
  first: number,
  hand: number,
  scores: readonly number[],
): Table {
  return {
    players,
    first,
    hand,
    scores,
    phase: 'bidding',
    turn: first,
    sizes: [13, 13, 13, 13],
    bid: 0,
    bidder: null,
    passed: [],
    trump: null,
    broken: false,
    tricks: [0, 0, 0, 0],
    played: [],
    trick: [],
    voids: [[], [], [], []],
    result: null,
    end: null,
  };
}
const deal = (order: readonly number[]) =>
  seats.map((i) => order.slice(i * 13, i * 13 + 13));
export const needsShuffle = (action: BatakAction) => action.type === 'deal';

/** Compare against the current winner, which is always a trump or of the led suit. */
export function beats(card: number, winner: number, trump: Suit) {
  return suitOf(card) === suitOf(winner)
    ? strength(card) > strength(winner)
    : suitOf(card) === trump;
}
export function winningPlay(trick: readonly Play[], trump: Suit) {
  return trick.reduce((best, p) =>
    beats(p.card, best.card, trump) ? p : best,
  );
}
export function legalCards(
  hand: readonly number[],
  trick: readonly Play[],
  trump: Suit,
  broken: boolean,
): readonly number[] {
  const lead = trick[0];
  if (!lead) {
    const plain = hand.filter((c) => suitOf(c) !== trump);
    return broken || !plain.length ? hand : plain;
  }
  const follow = hand.filter((c) => suitOf(c) === suitOf(lead.card));
  const required = follow.length
    ? follow
    : hand.filter((c) => suitOf(c) === trump);
  if (!required.length) return hand;
  const winner = winningPlay(trick, trump);
  const higher = required.filter((c) => beats(c, winner.card, trump));
  return higher.length ? higher : required;
}

export function legalActions({ seat, table, hand }: BatakView): BatakAction[] {
  if (seat === null || table.end) return [];
  if (table.phase === 'over') return [{ type: 'deal' }];
  if (seat !== table.turn) return [];
  if (table.phase === 'bidding') {
    const moves: BatakAction[] = [{ type: 'pass' }];
    for (let bid = Math.max(5, table.bid + 1); bid <= 13; bid++)
      moves.push({ type: 'bid', bid });
    return moves;
  }
  if (table.phase === 'trump')
    return suits.map((suit) => ({ type: 'trump', suit }));
  return legalCards(hand, table.trick, table.trump!, table.broken).map(
    (card) => ({ type: 'play', card }),
  );
}

function audience(table: Table, viewer: Viewer) {
  const seat =
    viewer.kind === 'player' ? table.players.indexOf(viewer.playerId) : -1;
  return seat < 0 ? null : seat;
}
function project(state: BatakState, viewer: Viewer): BatakView {
  const seat = audience(state.table, viewer);
  return {
    kind: 'view',
    table: state.table,
    seat,
    hand: seat === null ? [] : state.hands[seat]!,
  };
}

function check(
  state: BatakState,
  input: unknown,
  actor: string,
): Outcome<BatakAction> {
  const invalid = { ok: false, code: 'invalid-action' } as const;
  const { table } = state;
  if (table.end) return { ok: false, code: 'match-ended' };
  const view = project(state, { kind: 'player', playerId: actor });
  if (
    view.seat === null ||
    typeof input !== 'object' ||
    input === null ||
    Object.getPrototypeOf(input) !== Object.prototype
  )
    return invalid;
  const data = input as Record<string, unknown>;
  const keys = Reflect.ownKeys(input);
  if (
    !keys.includes('type') ||
    keys.some(
      (k) =>
        !Object.hasOwn(Object.getOwnPropertyDescriptor(input, k)!, 'value'),
    )
  )
    return invalid;
  const { type, card, bid, suit } = data;
  switch (type) {
    case 'resign':
      return keys.length === 1 ? { ok: true, value: { type } } : invalid;
    case 'pass':
    case 'deal':
      if (keys.length !== 1) return invalid;
      break;
    case 'play':
      if (
        keys.length !== 2 ||
        typeof card !== 'number' ||
        !Number.isInteger(card) ||
        Object.is(card, -0) ||
        card < 0 ||
        card >= 52
      )
        return invalid;
      break;
    case 'bid':
      if (
        keys.length !== 2 ||
        typeof bid !== 'number' ||
        !Number.isInteger(bid) ||
        bid < 5 ||
        bid > 13
      )
        return invalid;
      break;
    case 'trump':
      if (keys.length !== 2 || !suits.some((s) => s === suit)) return invalid;
      break;
    default:
      return invalid;
  }
  if (type !== 'deal' && table.phase !== 'over' && view.seat !== table.turn)
    return { ok: false, code: 'not-your-turn' };
  const action = legalActions(view).find(
    (move) =>
      move.type === type &&
      (move.type !== 'play' || move.card === card) &&
      (move.type !== 'trump' || move.suit === suit) &&
      (move.type !== 'bid' || move.bid === bid),
  );
  return action
    ? { ok: true, value: action }
    : { ok: false, code: 'illegal-action' };
}

function auction(
  table: Table,
  action: Extract<BatakAction, { type: 'bid' | 'pass' }>,
): Table {
  const passed =
    action.type === 'pass' ? [...table.passed, table.turn] : table.passed;
  const bid = action.type === 'bid' ? action.bid : table.bid;
  const bidder = action.type === 'bid' ? table.turn : table.bidder;
  if (passed.length === 4)
    return {
      ...table,
      passed,
      bid: 4,
      bidder: table.first,
      turn: table.first,
      phase: 'trump',
    };
  if (bidder !== null && (bid === 13 || passed.length === 3))
    return { ...table, passed, bid, bidder, turn: bidder, phase: 'trump' };
  let turn = next(table.turn);
  while (passed.includes(turn)) turn = next(turn);
  return { ...table, passed, bid, bidder, turn };
}

export function handPoints(
  tricks: readonly number[],
  bidder: number,
  bid: number,
) {
  return tricks.map((won, i) => (won < (i === bidder ? bid : 1) ? -bid : won));
}
function close(table: Table): Table {
  const points = handPoints(table.tricks, table.bidder!, table.bid);
  const scores = table.scores.map((score, i) => score + points[i]!);
  const best = Math.max(...scores);
  return {
    ...table,
    phase: 'over',
    scores,
    result: { points },
    end:
      table.hand === handLimit
        ? { reason: 'score', winners: seats.filter((i) => scores[i] === best) }
        : null,
  };
}

function play(table: Table, card: number): Table {
  const seat = table.turn;
  const trump = table.trump!;
  const trick = [...table.trick, { seat, card }];
  const led = suitOf(trick[0]!.card);
  const voids = [...table.voids];
  // A discard proves the player lacked both the led suit and trump.
  if (suitOf(card) !== led) {
    const known = new Set(voids[seat]);
    known.add(led);
    if (suitOf(card) !== trump) known.add(trump);
    voids[seat] = [...known];
  }
  const after = {
    ...table,
    voids,
    broken: table.broken || suitOf(card) === trump,
    sizes: table.sizes.map((n, i) => (i === seat ? n - 1 : n)),
    played: [...table.played, { seat, card }],
  };
  if (trick.length < 4) return { ...after, trick, turn: next(seat) };
  const turn = winningPlay(trick, trump).seat;
  const tricks = table.tricks.map((n, i) => (i === turn ? n + 1 : n));
  const completed = { ...after, trick: [], turn, tricks };
  return completed.played.length === 52 ? close(completed) : completed;
}

function decide(
  table: Table,
  actor: number,
  action: BatakAction,
  facts: unknown,
): Outcome<BatakEvent> {
  const bad = { ok: false, code: 'invalid-facts' } as const;
  const event = (
    updated: Table,
    opening: Hands | null = null,
  ): Outcome<BatakEvent> => ({
    ok: true,
    value: { kind: 'full', action, actor, table: updated, opening },
  });
  if (action.type === 'deal') {
    if (!isOrder(facts)) return bad;
    return event(
      fresh(table.players, next(table.first), table.hand + 1, table.scores),
      deal(facts),
    );
  }
  if (facts !== null) return bad;
  switch (action.type) {
    case 'bid':
    case 'pass':
      return event(auction(table, action));
    case 'trump':
      return event({ ...table, trump: action.suit, phase: 'playing' });
    case 'play':
      return event(play(table, action.card));
    case 'resign':
      return event({
        ...table,
        phase: 'over',
        end: {
          reason: 'resignation',
          winners: seats.filter((i) => i !== actor),
        },
      });
  }
}
function remaining(
  hand: readonly number[],
  seat: number | null,
  { actor, action }: Change,
) {
  return action.type === 'play' && seat === actor
    ? hand.filter((c) => c !== action.card)
    : hand;
}

export const batak: GameModule<
  BatakState,
  BatakAction,
  BatakEvent,
  BatakView,
  BatakViewEvent,
  BatakConfig,
  readonly number[]
> = {
  manifest: { id: 'batak', version: 1, information: 'hidden' },
  create({ players, first = 0 }, order) {
    if (
      !Array.isArray(players) ||
      players.length !== 4 ||
      new Set(players).size !== 4 ||
      ![...players].every(
        (p) => typeof p === 'string' && p.length > 0 && p.length <= 128,
      ) ||
      !seats.includes(first) ||
      Object.is(first, -0) ||
      !isOrder(order)
    )
      throw new TypeError('Invalid deal');
    return {
      kind: 'full',
      table: fresh([...players], first, 1, [0, 0, 0, 0]),
      hands: deal(order),
    };
  },
  hasPlayer: ({ table }, id) => table.players.includes(id),
  validate: (state, input, { actor }) => check(state, input, actor),
  decide(state, input, { actor }, facts) {
    const checked = check(state, input, actor);
    return checked.ok
      ? decide(
          state.table,
          state.table.players.indexOf(actor),
          checked.value,
          facts,
        )
      : checked;
  },
  reduce(state, event) {
    return {
      kind: 'full',
      table: event.table,
      hands:
        event.opening ??
        state.hands.map((hand, i) => remaining(hand, i, event)),
    };
  },
  project,
  projectEvent({ table, actor, action, opening }, viewer) {
    const seat = audience(table, viewer);
    return {
      kind: 'view',
      table,
      actor,
      action,
      hand: opening ? (seat === null ? [] : opening[seat]!) : null,
    };
  },
  reduceView({ seat, hand }, event) {
    return {
      kind: 'view',
      table: event.table,
      seat,
      hand: event.hand ?? remaining(hand, seat, event),
    };
  },
  result: ({ table }) =>
    table.end && { winners: table.end.winners.map((i) => table.players[i]!) },
};
