import { readOptions } from '@masa/game-sdk';
import type { GameModule, Outcome, Viewer } from '@masa/game-sdk';
import {
  cardCount,
  cardPoints,
  isJack,
  isOrder,
  points,
  rankOf,
} from './cards';
import { defaultOptions, pistiOptions } from './options';
import type { PistiOptions } from './options';

/** Hands after which the match ends on the current score. */
export const handLimit = 100;

export type PistiConfig = {
  /** In turn order. Two players, or four of whom seats 0 and 2 play against 1 and 3. */
  readonly players: readonly string[];
  /** The seat that plays first in the first hand. */
  readonly first?: number;
  /** The house rules. */
  readonly options?: PistiOptions;
  /** Another number than the rules offer, for short matches in tests. */
  readonly target?: number;
};
export type PistiAction =
  | { readonly type: 'play'; readonly card: number }
  | { readonly type: 'deal' }
  | { readonly type: 'resign' };
/** Everything in here is by side, see `sideOf`. */
type HandResult = {
  readonly points: readonly number[];
  readonly cardPoints: readonly number[];
  readonly majority: number | null;
  /** Captured piles, revealed when the hand is scored. */
  readonly captured: readonly (readonly number[])[];
  /** Cards left on the table with no last capturer, scored by nobody. */
  readonly leftover: readonly number[];
};
type End = {
  readonly reason: 'score' | 'hand-limit' | 'resignation';
  /** Seats, so both partners of a side. */
  readonly winners: readonly number[];
};
export type Table = {
  readonly players: readonly string[];
  /** Counts from 1. */
  readonly hand: number;
  readonly first: number;
  readonly phase: 'playing' | 'over';
  readonly turn: number;
  /** Match scores from completed hands, by side. */
  readonly scores: readonly number[];
  readonly target: number;
  readonly sizes: readonly number[];
  /** Cards left in the stock, undealt. */
  readonly stock: number;
  /** The face-up top card of the central pile, or null when it is empty. */
  readonly pileTop: number | null;
  readonly pileSize: number;
  /** By side. */
  readonly capturedCounts: readonly number[];
  /** Cards that made a pişti in this hand, by side. They lie face up in the captured heap. */
  readonly pistiCards: readonly (readonly number[])[];
  /** The side that gets what is left at the end of the hand. */
  readonly lastCaptor: number | null;
  /**
   * Cards seen face up in this hand, in order: the turned centre card first,
   * then every card played. Cards later captured stay listed.
   */
  readonly faceUp: readonly number[];
  readonly result: HandResult | null;
  readonly end: End | null;
};
export type PistiState = {
  readonly kind: 'full';
  readonly table: Table;
  readonly hands: readonly (readonly number[])[];
  /** Drawn from the front for later batches. */
  readonly stock: readonly number[];
  /** The central pile, bottom first. Bottom cards may be face down. */
  readonly pile: readonly number[];
  /** Centre cards under the turned top card, until the first capture. */
  readonly centreHidden: readonly number[];
  /** By side. */
  readonly captured: readonly (readonly number[])[];
  /** Unclaimed leftover cards at the end of a hand. */
  readonly left: readonly number[];
  /** The side that captured the first pile. Both partners may look at its centre cards. */
  readonly firstCaptor: number | null;
  /** The hidden centre cards that side saw. Never projected to the other one. */
  readonly revealedCentre: readonly number[];
};
export type PistiView = {
  readonly kind: 'view';
  readonly table: Table;
  readonly seat: number | null;
  readonly hand: readonly number[];
  /**
   * Centre cards this player saw when their side captured the first pile.
   * Empty for everyone else, always.
   */
  readonly known: readonly number[];
};
type Change = {
  readonly table: Table;
  readonly actor: number;
  readonly action: PistiAction;
};
export type PistiEvent = Change & {
  readonly kind: 'full';
  /** Cards the actor captured with this play, including the played card. */
  readonly captured: readonly number[];
  /** Pişti bonus earned by this play: 0, 10 or 20. */
  readonly pisti: number;
  /** Hidden centre cards the actor's side may now look at. */
  readonly revealed: readonly number[];
  /** Remaining pile handed to the last capturing side when the hand closes. */
  readonly leftover: {
    readonly side: number | null;
    readonly cards: readonly number[];
  } | null;
  /** A further batch of four per player within the same hand. */
  readonly batch: {
    readonly hands: readonly (readonly number[])[];
    readonly stock: readonly number[];
  } | null;
  /** A fresh hand after a `deal` action. */
  readonly opening: {
    readonly hands: readonly (readonly number[])[];
    readonly stock: readonly number[];
    readonly pile: readonly number[];
    readonly centreHidden: readonly number[];
  } | null;
};
export type PistiViewEvent = Change & {
  readonly kind: 'view';
  readonly captured: readonly number[];
  readonly pisti: number;
  readonly revealed: readonly number[];
  /** The viewer's new hand after a batch or a fresh hand. */
  readonly hand: readonly number[] | null;
};

const nextSeat = (seat: number, count: number) => (seat + 1) % count;
/** Partners sit opposite each other. With two players every side is one player. */
export const sideOf = (seat: number) => seat % 2;
/** What the card that captured a lone matching card is worth on top. */
export const pistiBonus = (card: number) => (isJack(card) ? 20 : 10);
const bonuses = (cards: readonly number[]) =>
  cards.reduce((sum, card) => sum + pistiBonus(card), 0);

const seatsOf = (players: readonly string[], sides: readonly number[]) =>
  players.map((_, seat) => seat).filter((seat) => sides.includes(sideOf(seat)));
const captures = (card: number, top: number | null) =>
  top !== null && (isJack(card) || rankOf(card) === rankOf(top));

/**
 * Where the cards lie that everybody has seen face up, worked out from the order in which they
 * were played. The three cards under the turned one are left out: `centre` is the side that has
 * them, or null while they are still in the middle.
 */
export function faceUpPiles({ first, faceUp, phase }: Table): {
  readonly pile: readonly number[];
  readonly captured: readonly (readonly number[])[];
  readonly centre: number | null;
} {
  let pile = faceUp.slice(0, 1);
  const captured: number[][] = [[], []];
  let centre: number | null = null;
  let last: number | null = null;
  faceUp.slice(1).forEach((card, i) => {
    const side = sideOf(first + i);
    const taken = captures(card, pile.at(-1) ?? null);
    pile.push(card);
    if (!taken) return;
    captured[side]!.push(...pile);
    pile = [];
    centre ??= side;
    last = side;
  });
  if (phase === 'over' && last !== null && faceUp.length === cardCount - 3) {
    captured[last]!.push(...pile);
    pile = [];
  }
  return { pile, captured, centre };
}

/** Opens a hand from a permutation. Four centre cards, top one turned. */
function opening(order: readonly number[], count: number) {
  const hands = Array.from({ length: count }, (_, seat) =>
    order.slice(seat * 4, seat * 4 + 4),
  );
  const rest = [...order.slice(count * 4)];
  const pile = rest.slice(0, 4);
  const stock = rest.slice(4);
  // A turned jack is covered again and the card under it is turned instead.
  // If all four centre cards are jacks (a redeal in the usual game), the top
  // jack swaps with the first non-jack in the stock so play can start.
  while (isJack(pile.at(-1)!)) {
    if (pile.some((card) => !isJack(card))) {
      pile.unshift(pile.pop()!);
    } else {
      const at = stock.findIndex((card) => !isJack(card));
      const jack = pile.pop()!;
      pile.push(stock[at]!);
      stock[at] = jack;
    }
  }
  return {
    hands,
    stock,
    pile,
    centreHidden: pile.slice(0, -1),
    faceUp: [pile.at(-1)!],
  };
}

function freshTable(
  players: readonly string[],
  target: number,
  hand: number,
  first: number,
  scores: readonly number[],
  opened: ReturnType<typeof opening>,
): Table {
  return {
    players: [...players],
    hand,
    first,
    phase: 'playing',
    turn: first,
    scores: [...scores],
    target,
    sizes: opened.hands.map((handCards) => handCards.length),
    stock: opened.stock.length,
    pileTop: opened.pile.at(-1)!,
    pileSize: opened.pile.length,
    capturedCounts: [0, 0],
    pistiCards: [[], []],
    lastCaptor: null,
    faceUp: opened.faceUp,
    result: null,
    end: null,
  };
}

function audience(table: Table, viewer: Viewer): number | null {
  if (viewer.kind === 'spectator') return null;
  const seat = table.players.indexOf(viewer.playerId);
  return seat < 0 ? null : seat;
}

function project(state: PistiState, viewer: Viewer): PistiView {
  const seat = audience(state.table, viewer);
  return {
    kind: 'view',
    table: state.table,
    seat,
    hand: seat === null ? [] : state.hands[seat]!,
    // Only the side that captured the first pile may look at its centre cards.
    known:
      seat !== null && state.firstCaptor === sideOf(seat)
        ? state.revealedCentre
        : [],
  };
}

/** Every card the player to move may play, without resigning. */
export function legalActions(view: PistiView): PistiAction[] {
  const { seat, table, hand } = view;
  if (seat === null || table.end) return [];
  if (table.phase === 'over') return [{ type: 'deal' }];
  if (seat !== table.turn) return [];
  return hand.map((card) => ({ type: 'play', card }) as const);
}

function record(input: unknown): input is Record<string, unknown> {
  return (
    typeof input === 'object' &&
    input !== null &&
    Object.getPrototypeOf(input) === Object.prototype
  );
}

const isCard = (input: unknown): input is number =>
  typeof input === 'number' &&
  Number.isInteger(input) &&
  !Object.is(input, -0) &&
  input >= 0 &&
  input < cardCount;

function check(
  state: PistiState,
  input: unknown,
  actor: string,
): Outcome<PistiAction> {
  const invalid = { ok: false, code: 'invalid-action' } as const;
  const illegal = { ok: false, code: 'illegal-action' } as const;
  const { table } = state;
  if (table.end) return { ok: false, code: 'match-ended' };
  const seat = audience(table, { kind: 'player', playerId: actor });
  if (seat === null || !record(input)) return invalid;
  const keys = Object.keys(input).length;
  const { type } = input;
  if (type === 'resign')
    return keys === 1 ? { ok: true, value: { type } } : invalid;
  if (type === 'deal') {
    if (keys !== 1) return invalid;
    return table.phase === 'over' ? { ok: true, value: { type } } : illegal;
  }
  if (type !== 'play') return invalid;
  const { card } = input;
  if (keys !== 2 || !isCard(card)) return invalid;
  if (table.phase === 'over') return illegal;
  if (seat !== table.turn) return { ok: false, code: 'not-your-turn' };
  if (!state.hands[seat]!.includes(card)) return illegal;
  return { ok: true, value: { type, card } };
}

/** Closes a hand: card points, majority, pişti bonuses, then the match. */
function closeHand(
  table: Table,
  captured: readonly (readonly number[])[],
  leftover: readonly number[],
): Table {
  const cardScores = captured.map((pile) => points(pile));
  const counts = captured.map((pile) => pile.length);
  const most = Math.max(...counts);
  const majority =
    counts.filter((count) => count === most).length === 1
      ? counts.indexOf(most)
      : null;
  const handPoints = cardScores.map(
    (score, side) =>
      score + bonuses(table.pistiCards[side]!) + (side === majority ? 3 : 0),
  );
  const scores = table.scores.map((score, side) => score + handPoints[side]!);
  const top = Math.max(...scores);
  const winners = seatsOf(
    table.players,
    [0, 1].filter((side) => scores[side] === top),
  );
  const end =
    top >= table.target
      ? { reason: 'score' as const, winners }
      : table.hand >= handLimit
        ? { reason: 'hand-limit' as const, winners }
        : null;
  return {
    ...table,
    phase: 'over',
    scores,
    pileTop: null,
    pileSize: 0,
    capturedCounts: counts,
    result: {
      points: handPoints,
      cardPoints: cardScores,
      majority,
      captured: captured.map((pile) => [...pile]),
      leftover: [...leftover],
    },
    end,
  };
}

/** Dealer only, after validation: supply a fresh permutation when true. */
export function needsShuffle(action: PistiAction): boolean {
  return action.type === 'deal';
}

function decide(
  state: PistiState,
  action: PistiAction,
  actor: number,
  facts: unknown,
): Outcome<PistiEvent> {
  const bad = { ok: false, code: 'invalid-facts' } as const;
  const { table } = state;
  const count = table.players.length;
  if (action.type === 'resign') {
    if (facts !== null) return bad;
    return {
      ok: true,
      value: {
        kind: 'full',
        table: {
          ...table,
          phase: 'over',
          end: {
            reason: 'resignation',
            winners: seatsOf(table.players, [1 - sideOf(actor)]),
          },
        },
        actor,
        action,
        captured: [],
        pisti: 0,
        revealed: [],
        leftover: null,
        batch: null,
        opening: null,
      },
    };
  }
  if (action.type === 'deal') {
    if (!isOrder(facts)) return bad;
    const first = nextSeat(table.first, count);
    const opened = opening(facts, count);
    return {
      ok: true,
      value: {
        kind: 'full',
        table: freshTable(
          table.players,
          table.target,
          table.hand + 1,
          first,
          table.scores,
          opened,
        ),
        actor,
        action,
        captured: [],
        pisti: 0,
        revealed: [],
        leftover: null,
        batch: null,
        opening: {
          hands: opened.hands,
          stock: opened.stock,
          pile: opened.pile,
          centreHidden: opened.centreHidden,
        },
      },
    };
  }
  if (facts !== null) return bad;
  const card = action.card;
  const own = sideOf(actor);
  const pileBefore = state.pile;
  const top = pileBefore.at(-1) ?? null;
  const taken = captures(card, top);
  // A jack takes a lone card of another rank without a bonus.
  const isPisti =
    top !== null && pileBefore.length === 1 && rankOf(card) === rankOf(top);
  const capturedCards = taken ? [...pileBefore, card] : [];
  const revealed = taken ? state.centreHidden : [];
  const lastCaptor = taken ? own : table.lastCaptor;
  const capturedAfter = state.captured.map((pile, side) =>
    side === own ? [...pile, ...capturedCards] : [...pile],
  );
  const sizes = table.sizes.map((size, seat) =>
    seat === actor ? size - 1 : size,
  );
  let nextTable: Table = {
    ...table,
    turn: nextSeat(actor, count),
    sizes,
    stock: state.stock.length,
    pileTop: taken ? null : card,
    pileSize: taken ? 0 : pileBefore.length + 1,
    capturedCounts: capturedAfter.map((pile) => pile.length),
    pistiCards: table.pistiCards.map((cards, side) =>
      isPisti && side === own ? [...cards, card] : cards,
    ),
    lastCaptor,
    faceUp: [...table.faceUp, card],
  };
  let leftover: PistiEvent['leftover'] = null;
  let batch: PistiEvent['batch'] = null;
  if (sizes.every((size) => size === 0)) {
    if (state.stock.length > 0) {
      const hands = Array.from({ length: count }, (_, seat) =>
        state.stock.slice(seat * 4, seat * 4 + 4),
      );
      const stock = state.stock.slice(count * 4);
      batch = { hands, stock };
      nextTable = {
        ...nextTable,
        sizes: hands.map((hand) => hand.length),
        stock: stock.length,
      };
    } else {
      const remaining = taken ? [] : [...pileBefore, card];
      leftover =
        remaining.length > 0 ? { side: lastCaptor, cards: remaining } : null;
      const finalCaptured =
        leftover && leftover.side !== null
          ? capturedAfter.map((pile, side) =>
              side === leftover!.side ? [...pile, ...leftover!.cards] : pile,
            )
          : capturedAfter;
      nextTable = closeHand(
        nextTable,
        finalCaptured,
        leftover && leftover.side === null ? leftover.cards : [],
      );
    }
  }
  return {
    ok: true,
    value: {
      kind: 'full',
      table: nextTable,
      actor,
      action,
      captured: capturedCards,
      pisti: isPisti ? pistiBonus(card) : 0,
      revealed: [...revealed],
      leftover,
      batch,
      opening: null,
    },
  };
}

export const pisti: GameModule<
  PistiState,
  PistiAction,
  PistiEvent,
  PistiView,
  PistiViewEvent,
  PistiConfig,
  readonly number[]
> = {
  manifest: {
    id: 'pisti',
    version: 1,
    information: 'hidden',
    options: pistiOptions,
  },
  create(
    { players, first = 0, options = defaultOptions, target = options.target },
    order,
  ) {
    if (
      !readOptions(pistiOptions, options) ||
      (players.length !== 2 && players.length !== 4) ||
      new Set(players).size !== players.length ||
      ![...players].every(
        (p) => typeof p === 'string' && p.length > 0 && p.length <= 128,
      ) ||
      !Number.isInteger(first) ||
      first < 0 ||
      first >= players.length ||
      !Number.isInteger(target) ||
      target < 1 ||
      target > 1000 ||
      !isOrder(order)
    )
      throw new TypeError('Invalid deal');
    const opened = opening(order, players.length);
    return {
      kind: 'full',
      table: freshTable(players, target, 1, first, [0, 0], opened),
      hands: opened.hands,
      stock: opened.stock,
      pile: opened.pile,
      centreHidden: opened.centreHidden,
      captured: [[], []],
      left: [],
      firstCaptor: null,
      revealedCentre: [],
    };
  },
  hasPlayer: ({ table }, id) => table.players.includes(id),
  validate: (state, input, { actor }) => check(state, input, actor),
  decide(state, input, { actor }, facts) {
    const checked = check(state, input, actor);
    return checked.ok
      ? decide(state, checked.value, state.table.players.indexOf(actor), facts)
      : checked;
  },
  reduce(state, event) {
    if (event.opening)
      return {
        kind: 'full',
        table: event.table,
        hands: event.opening.hands,
        stock: event.opening.stock,
        pile: event.opening.pile,
        centreHidden: event.opening.centreHidden,
        captured: [[], []],
        left: [],
        firstCaptor: null,
        revealedCentre: [],
      };
    const { action, actor } = event;
    let hands =
      action.type === 'play'
        ? state.hands.map((hand, seat) =>
            seat === actor ? hand.filter((card) => card !== action.card) : hand,
          )
        : state.hands;
    let stock = state.stock;
    if (event.batch) {
      hands = event.batch.hands;
      stock = event.batch.stock;
    }
    let pile = state.pile;
    if (action.type === 'play')
      pile =
        event.captured.length > 0 || event.leftover
          ? []
          : [...state.pile, action.card];
    const captured = state.captured.map((pileCards, side) =>
      side === sideOf(actor)
        ? [...pileCards, ...event.captured]
        : [...pileCards],
    );
    let left = state.left;
    if (event.leftover) {
      if (event.leftover.side === null) left = [...event.leftover.cards];
      else
        captured[event.leftover.side] = [
          ...captured[event.leftover.side]!,
          ...event.leftover.cards,
        ];
      pile = [];
    }
    return {
      kind: 'full',
      table: event.table,
      hands,
      stock,
      pile,
      centreHidden: event.revealed.length ? [] : state.centreHidden,
      captured,
      left,
      firstCaptor: event.revealed.length ? sideOf(actor) : state.firstCaptor,
      revealedCentre: event.revealed.length
        ? event.revealed
        : state.revealedCentre,
    };
  },
  project,
  projectEvent(
    { table, actor, action, captured, pisti: bonus, revealed, batch, opening },
    viewer,
  ) {
    const seat = audience(table, viewer);
    const own = seat !== null && sideOf(seat) === sideOf(actor);
    return {
      kind: 'view',
      table,
      actor,
      action,
      captured: own ? captured : [],
      pisti: bonus,
      revealed: own ? revealed : [],
      hand: opening
        ? seat === null
          ? []
          : opening.hands[seat]!
        : batch
          ? seat === null
            ? []
            : batch.hands[seat]!
          : null,
    };
  },
  reduceView(view, event) {
    const { seat, hand, known } = view;
    const played =
      seat !== null && seat === event.actor && event.action.type === 'play';
    return {
      kind: 'view',
      table: event.table,
      seat,
      hand:
        event.hand ??
        (played
          ? hand.filter(
              (card) => card !== (event.action as { card: number }).card,
            )
          : hand),
      known:
        event.action.type === 'deal'
          ? []
          : event.revealed.length
            ? event.revealed
            : known,
    };
  },
  result: ({ table }) =>
    table.end && { winners: table.end.winners.map((i) => table.players[i]!) },
};

// Re-exported for the bot and tests; keeps the scoring helpers in one place.
export { cardPoints, points };
