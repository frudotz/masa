import { readOptions } from '@masa/game-sdk';
import type { GameModule, Outcome, Viewer } from '@masa/game-sdk';
import { isOrder, suits, suitOf, strength } from './cards';
import type { Suit } from './cards';
import { batakOptions, defaultOptions } from './options';
import type { BatakOptions } from './options';

const seats = [0, 1, 2, 3];
const next = (seat: number) => (seat + 1) % 4;
/** In pairs the one opposite. */
export const partnerOf = (seat: number) => (seat + 2) % 4;
const sideOf = (seat: number) => seat % 2;
export type BatakConfig = {
  readonly players: readonly string[];
  readonly first?: number;
  readonly options?: BatakOptions;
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
  /** Missing in a match that was saved before there was a choice. */
  readonly options?: BatakOptions;
  readonly players: readonly string[];
  readonly first: number;
  readonly hand: number;
  readonly phase: 'bidding' | 'trump' | 'playing' | 'over';
  /** Who acts. In pairs the bidder also plays the partner's cards, see `handSeat`. */
  readonly turn: number;
  /** In pairs partners always have the same score. */
  readonly scores: readonly number[];
  readonly sizes: readonly number[];
  readonly bid: number;
  readonly bidder: number | null;
  readonly passed: readonly number[];
  readonly trump: Suit | null;
  /** Only in Koz Maça: how many tricks each seat has promised. */
  readonly declared?: readonly (number | null)[];
  /** Only in pairs once trump is named: whose card comes next, and the open hand of the partner. */
  readonly from?: number;
  readonly open?: readonly number[];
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
export const optionsOf = (table: Table) => table.options ?? defaultOptions;
export const formOf = (table: Table) => optionsOf(table).form;
/** The seat whose card comes next. Its player acts, or in pairs the bidder for an open hand. */
export const handSeat = (table: Table) => table.from ?? table.turn;
/** The seat whose cards lie open on the table. */
export const openSeat = (table: Table) =>
  table.open ? partnerOf(table.bidder!) : null;
/** What the pair of this seat took, or without pairs the seat alone. */
export const tricksOf = (table: Table, seat: number) =>
  table.tricks[seat]! +
  (formOf(table) === 'pairs' ? table.tricks[partnerOf(seat)]! : 0);
/** The lowest bid, and the one that is left to the opener if everybody passes. */
export const minimumBid = (table: Table) =>
  ({ auction: 5, pairs: 8, spades: 1 })[formOf(table)];
export const forcedBid = (table: Table) => minimumBid(table) - 1;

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
  options: BatakOptions,
): Table {
  return {
    options,
    ...(options.form === 'spades' && { declared: [null, null, null, null] }),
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
    const moves: BatakAction[] = table.declared ? [] : [{ type: 'pass' }];
    const least = Math.max(minimumBid(table), table.bid + 1);
    for (let bid = least; bid <= 13; bid++) moves.push({ type: 'bid', bid });
    return moves;
  }
  if (table.phase === 'trump')
    return suits.map((suit) => ({ type: 'trump', suit }));
  const cards = table.from === openSeat(table) ? (table.open ?? hand) : hand;
  return legalCards(cards, table.trick, table.trump!, table.broken).map(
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
        bid < minimumBid(table) ||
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

/** Koz Maça: everybody promises once. The highest promise, or the first of equal ones, leads. */
function declare(table: Table, bid: number): Table {
  const declared = table.declared!.map((n, i) => (i === table.turn ? bid : n));
  const turn = next(table.turn);
  if (turn !== table.first) return { ...table, declared, turn };
  let leader = table.first;
  for (let seat = next(leader); seat !== table.first; seat = next(seat))
    if (declared[seat]! > declared[leader]!) leader = seat;
  return {
    ...table,
    declared,
    turn: leader,
    trump: 'spades',
    phase: 'playing',
  };
}
function auction(
  table: Table,
  action: Extract<BatakAction, { type: 'bid' | 'pass' }>,
): Table {
  if (table.declared && action.type === 'bid')
    return declare(table, action.bid);
  const passed =
    action.type === 'pass' ? [...table.passed, table.turn] : table.passed;
  const bid = action.type === 'bid' ? action.bid : table.bid;
  const bidder = action.type === 'bid' ? table.turn : table.bidder;
  if (passed.length === 4)
    return {
      ...table,
      passed,
      bid: forcedBid(table),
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
function pointsOf(table: Table): number[] {
  const { tricks, declared, bidder, bid } = table;
  if (declared)
    return tricks.map((won, i) =>
      won < declared[i]! ? -declared[i]! : declared[i]!,
    );
  if (formOf(table) !== 'pairs') return handPoints(tricks, bidder!, bid);
  return seats.map((i) => {
    const won = tricksOf(table, i);
    return won < (sideOf(i) === sideOf(bidder!) ? bid : 1) ? -bid : won;
  });
}
function close(table: Table): Table {
  const points = pointsOf(table);
  const scores = table.scores.map((score, i) => score + points[i]!);
  const best = Math.max(...scores);
  return {
    ...table,
    phase: 'over',
    scores,
    result: { points },
    end:
      table.hand === optionsOf(table).hands
        ? { reason: 'score', winners: seats.filter((i) => scores[i] === best) }
        : null,
  };
}

/** Whose card comes next, and who plays it: for an open hand that is the bidder. */
function turnTo(table: Table, seat: number) {
  if (!table.open) return { turn: seat };
  return { from: seat, turn: seat === openSeat(table) ? table.bidder! : seat };
}
function play(table: Table, card: number): Table {
  const seat = handSeat(table);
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
    ...(seat === openSeat(table) && {
      open: table.open!.filter((c) => c !== card),
    }),
    broken: table.broken || suitOf(card) === trump,
    sizes: table.sizes.map((n, i) => (i === seat ? n - 1 : n)),
    played: [...table.played, { seat, card }],
  };
  if (trick.length < 4)
    return { ...after, trick, ...turnTo(table, next(seat)) };
  const winner = winningPlay(trick, trump).seat;
  const tricks = table.tricks.map((n, i) => (i === winner ? n + 1 : n));
  const completed = { ...after, trick: [], ...turnTo(table, winner), tricks };
  return completed.played.length === 52 ? close(completed) : completed;
}

function decide(
  { table, hands }: BatakState,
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
      fresh(
        table.players,
        next(table.first),
        table.hand + 1,
        table.scores,
        optionsOf(table),
      ),
      deal(facts),
    );
  }
  if (facts !== null) return bad;
  switch (action.type) {
    case 'bid':
    case 'pass':
      return event(auction(table, action));
    case 'trump':
      return event({
        ...table,
        trump: action.suit,
        phase: 'playing',
        ...(formOf(table) === 'pairs' && {
          from: table.turn,
          open: hands[partnerOf(table.turn)]!,
        }),
      });
    case 'play':
      return event(play(table, action.card));
    case 'resign':
      return event({
        ...table,
        phase: 'over',
        end: {
          reason: 'resignation',
          winners: seats.filter((i) =>
            formOf(table) === 'pairs'
              ? sideOf(i) !== sideOf(actor)
              : i !== actor,
          ),
        },
      });
  }
}
function remaining(
  hand: readonly number[],
  seat: number | null,
  { action, table }: Change,
) {
  // The last card names the hand it came from, which can be the open one of the partner.
  return action.type === 'play' && table.played.at(-1)?.seat === seat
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
  manifest: {
    id: 'batak',
    version: 1,
    information: 'hidden',
    options: batakOptions,
  },
  create({ players, first = 0, options = defaultOptions }, order) {
    const chosen = readOptions(batakOptions, options) as BatakOptions | null;
    if (
      !Array.isArray(players) ||
      players.length !== 4 ||
      new Set(players).size !== 4 ||
      ![...players].every(
        (p) => typeof p === 'string' && p.length > 0 && p.length <= 128,
      ) ||
      !seats.includes(first) ||
      Object.is(first, -0) ||
      !isOrder(order) ||
      !chosen
    )
      throw new TypeError('Invalid deal');
    return {
      kind: 'full',
      table: fresh([...players], first, 1, [0, 0, 0, 0], chosen),
      hands: deal(order),
    };
  },
  hasPlayer: ({ table }, id) => table.players.includes(id),
  validate: (state, input, { actor }) => check(state, input, actor),
  decide(state, input, { actor }, facts) {
    const checked = check(state, input, actor);
    return checked.ok
      ? decide(state, state.table.players.indexOf(actor), checked.value, facts)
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
