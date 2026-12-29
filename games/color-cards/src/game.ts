import { readOptions } from '@masa/game-sdk';
import type { GameModule, Outcome, Viewer } from '@masa/game-sdk';
import { cards, colours, isOrder, points } from './cards';
import type { Colour } from './cards';

import { colorCardsOptions } from './options';
import type { ColorCardsOptions } from './options';

export const turnLimit = 1000;
export type CardConfig = {
  readonly players: readonly string[];
  /** Rematches rotate the first turn without moving the dealer from seat zero. */
  readonly first?: number;
  readonly options?: ColorCardsOptions;
};
export type CardAction =
  | {
      readonly type: 'play';
      readonly card: number;
      readonly colour?: Colour;
      readonly announce?: boolean;
    }
  | { readonly type: 'draw' | 'pass' | 'catch' | 'resign' }
  | { readonly type: 'remove-seat'; readonly seat: number };
export type CardFacts = readonly number[] | { readonly removed: number } | null;
type End = {
  readonly reason: 'empty' | 'limit' | 'last-player';
  readonly winners: readonly number[];
  readonly score: number | null;
};
type Table = Pick<CardConfig, 'players' | 'options'> & {
  readonly status: readonly ('playing' | 'resigned' | 'removed')[];
  readonly sizes: readonly number[];
  readonly top: number;
  readonly colour: Colour;
  readonly direction: number;
  readonly turn: number;
  readonly turns: number;
  readonly afterDraw: boolean;
  /** Cards owed by the current player. The top card gives the required rank. */
  readonly pendingDraw?: number;
  readonly catchable: number | null;
  readonly end: End | null;
};
type Piles = {
  readonly stock: readonly number[];
  readonly discard: readonly number[];
};
export type CardState = Piles & {
  readonly kind: 'full';
  readonly table: Table;
  readonly hands: readonly (readonly number[])[];
};
export type CardView = {
  readonly kind: 'view';
  readonly table: Table;
  readonly seat: number | null;
  readonly hand: readonly number[];
};
type Change = {
  readonly table: Table;
  readonly actor: number;
  readonly action: CardAction;
  readonly recipient: number | null;
  readonly drawn: readonly number[];
};
export type CardEvent = Change & {
  readonly kind: 'full';
  readonly recycled: readonly number[];
};
export type CardViewEvent = Change & { readonly kind: 'view' };

function audience(table: Table, viewer: Viewer): number | null {
  if (viewer.kind === 'spectator') return null;
  const seat = table.players.indexOf(viewer.playerId);
  return seat < 0 ? null : seat;
}

function project(state: CardState, viewer: Viewer): CardView {
  const seat = audience(state.table, viewer);
  return {
    kind: 'view',
    table: state.table,
    seat,
    hand: seat === null ? [] : state.hands[seat]!,
  };
}

function playable({ table, hand }: CardView, id: number) {
  const { colour, rank } = cards[id]!;
  if (table.pendingDraw && rank !== cards[table.top]!.rank) return false;
  if (rank === 'draw-four')
    return !hand.some((other) => cards[other]!.colour === table.colour);
  return (
    colour === null ||
    colour === table.colour ||
    rank === cards[table.top]!.rank
  );
}

// Normal decisions only. Always offer the announcement when down to one.
export function legalActions(view: CardView): CardAction[] {
  const { seat, table, hand } = view;
  if (seat === null || table.end || table.status[seat] !== 'playing') return [];
  const actions: CardAction[] = [];
  if (table.catchable !== null && table.catchable !== seat)
    actions.push({ type: 'catch' });
  if (seat !== table.turn) return actions;
  for (const card of table.afterDraw ? hand.slice(-1) : hand) {
    if (!playable(view, card)) continue;
    const play = {
      type: 'play',
      card,
      ...(hand.length === 2 ? { announce: true } : {}),
    } as const;
    if (cards[card]!.colour === null)
      for (const colour of colours) actions.push({ ...play, colour });
    else actions.push(play);
  }
  actions.push({ type: table.afterDraw ? 'pass' : 'draw' });
  return actions;
}

function record(input: unknown): input is Record<string, unknown> {
  return (
    typeof input === 'object' &&
    input !== null &&
    Object.getPrototypeOf(input) === Object.prototype
  );
}
function check(
  state: CardState,
  input: unknown,
  actor: string,
): Outcome<CardAction> {
  const invalid = { ok: false, code: 'invalid-action' } as const;
  const illegal = { ok: false, code: 'illegal-action' } as const;
  const view = project(state, {
    kind: 'player',
    playerId: actor,
  });
  const { table, hand, seat } = view;
  if (table.end) return { ok: false, code: 'match-ended' };
  if (seat === null || table.status[seat] === 'removed' || !record(input))
    return invalid;
  const keys = Object.keys(input);
  const { type } = input;
  if (type === 'remove-seat') {
    const target = input.seat;
    if (
      keys.length !== 2 ||
      typeof target !== 'number' ||
      !Number.isInteger(target)
    )
      return invalid;
    // Seat zero is the fixed dealer. Only it submits a certified guest departure.
    if (
      seat !== 0 ||
      target <= 0 ||
      target >= table.players.length ||
      table.status[target] === 'removed' ||
      table.status.filter((s) => s !== 'removed').length <= 2
    )
      return illegal;
    return { ok: true, value: { type, seat: target } };
  }
  if (table.status[seat] !== 'playing') return illegal;
  if (type !== 'play' && keys.length !== 1) return invalid;
  if (type === 'resign') return { ok: true, value: { type } };
  if (type === 'catch')
    return table.catchable !== null && table.catchable !== seat
      ? { ok: true, value: { type } }
      : illegal;
  if (seat !== table.turn) return { ok: false, code: 'not-your-turn' };
  if (type === 'draw' || type === 'pass')
    return (type === 'pass') === table.afterDraw
      ? { ok: true, value: { type } }
      : illegal;
  if (
    type !== 'play' ||
    keys.some((key) => !['type', 'card', 'announce', 'colour'].includes(key))
  )
    return invalid;
  const { card, announce, colour } = input;
  if (
    typeof card !== 'number' ||
    !Number.isInteger(card) ||
    Object.is(card, -0) ||
    !cards[card] ||
    ('announce' in input && typeof announce !== 'boolean')
  )
    return invalid;
  if (
    !hand.includes(card) ||
    (table.afterDraw && card !== hand.at(-1)) ||
    !playable(view, card) ||
    (announce === true && hand.length !== 2)
  )
    return illegal;
  const named = colours.find((c) => c === colour);
  if (cards[card]!.colour === null ? !named : 'colour' in input) return invalid;
  return {
    ok: true,
    value: {
      type,
      card,
      ...(named ? { colour: named } : {}),
      ...(announce ? { announce: true } : {}),
    },
  };
}

function departure(actor: number, action: CardAction) {
  return action.type === 'resign'
    ? actor
    : action.type === 'remove-seat'
      ? action.seat
      : null;
}

function updateHand(
  hand: readonly number[],
  seat: number,
  change: Change,
): readonly number[] {
  const { actor, action, recipient, drawn } = change;
  if (departure(actor, action) === seat) return [];
  if (actor === seat && action.type === 'play')
    return hand.filter((id) => id !== action.card);
  return recipient === seat ? [...hand, ...drawn] : hand;
}

export function drawCount(table: Table, action: CardAction): number {
  if (action.type === 'draw') return table.pendingDraw ?? 1;
  if (action.type === 'catch') return 2;
  if (action.type !== 'play') return 0;
  const rank = cards[action.card]!.rank;
  const count = rank === 'draw-four' ? 4 : rank === 'draw-two' ? 2 : 0;
  if (!count || table.options?.stack !== 'yes') return count;
  // A finishing draw card settles the debt before opponents' cards are scored.
  return table.sizes[table.turn] === 1 ? count + (table.pendingDraw ?? 0) : 0;
}

/** Dealer only, after validation. Supply a fresh permutation when true. */
export function needsShuffle(
  { table, stock, discard }: CardState,
  action: CardAction,
): boolean {
  return (
    drawCount(table, action) > stock.length &&
    (discard.length > 1 || action.type === 'play')
  );
}

function decide(
  state: CardState,
  action: CardAction,
  actor: number,
  facts: unknown,
): Outcome<CardEvent> {
  const bad = { ok: false, code: 'invalid-facts' } as const;
  const { table, stock, discard, hands } = state;
  let { turn, turns, top, colour, direction, afterDraw, catchable } = table;
  const status = [...table.status];
  const sizes = [...table.sizes];
  const active = () => status.flatMap((s, i) => (s === 'playing' ? [i] : []));
  function next(seat: number) {
    do {
      seat = (seat + direction + status.length) % status.length;
    } while (status[seat] !== 'playing');
    return seat;
  }
  let recipient: number | null = null;
  const count = drawCount(table, action);
  let pendingDraw = table.pendingDraw;
  let finish = false;
  const leaving = departure(actor, action);
  if (leaving !== null) {
    status[leaving] = action.type === 'resign' ? 'resigned' : 'removed';
    sizes[leaving] = 0;
    if (catchable === leaving || turn === leaving) catchable = null;
    finish = leaving === turn;
  } else if (action.type === 'catch') {
    recipient = catchable;
    catchable = null;
  } else {
    catchable = null;
    finish = true;
    if (action.type === 'play') {
      top = action.card;
      const card = cards[top]!;
      colour = card.colour ?? action.colour!;
      sizes[actor] = sizes[actor]! - 1;
      if (sizes[actor] === 1 && !action.announce) catchable = actor;
      if (card.rank === 'reverse') direction = -direction;
      if (
        card.rank === 'skip' ||
        (card.rank === 'reverse' && active().length === 2)
      )
        turn = next(turn);
      if (card.rank === 'draw-two' || card.rank === 'draw-four') {
        if (table.options?.stack === 'yes') {
          const added = card.rank === 'draw-four' ? 4 : 2;
          pendingDraw = (pendingDraw ?? 0) + added;
        }
        if (count) {
          turn = next(turn);
          recipient = turn;
          pendingDraw = undefined;
        }
      }
    } else if (action.type === 'draw') {
      recipient = actor;
    }
  }
  // A fresh random ordering restricted to the old discards is a uniform shuffle.
  let recycled: number[] = [];
  if (action.type === 'remove-seat') {
    if (
      !record(facts) ||
      Object.keys(facts).length !== 1 ||
      facts.removed !== action.seat
    )
      return bad;
  } else if (needsShuffle(state, action)) {
    if (!isOrder(facts)) return bad;
    const pool = new Set(
      action.type === 'play' ? discard : discard.slice(0, -1),
    );
    recycled = facts.filter((id) => pool.has(id));
  } else if (facts !== null) return bad;
  const drawn = [
    ...stock.slice(0, count),
    ...recycled.slice(0, Math.max(0, count - stock.length)),
  ];
  if (recipient !== null) sizes[recipient] = sizes[recipient]! + drawn.length;
  if (action.type === 'draw') {
    if (pendingDraw) pendingDraw = undefined;
    else if (drawn.length) {
      finish = false;
      afterDraw = true;
    }
  }
  if (finish) {
    turn = next(turn);
    turns++;
    afterDraw = false;
  }
  const remaining = active();
  let end: End | null = null;
  if (action.type === 'play' && sizes[actor] === 0) {
    end = {
      reason: 'empty',
      winners: [actor],
      score:
        points(drawn) +
        remaining.reduce(
          (sum, i) => sum + (i === actor ? 0 : points(hands[i]!)),
          0,
        ),
    };
  } else if (remaining.length === 1)
    end = { reason: 'last-player', winners: remaining, score: null };
  else if (turns >= turnLimit) {
    const scores = hands.map((hand, i) =>
      points(updateHand(hand, i, { table, action, actor, recipient, drawn })),
    );
    const min = Math.min(...remaining.map((i) => scores[i]!));
    end = {
      reason: 'limit',
      winners: remaining.filter((i) => scores[i] === min),
      score: null,
    };
  }
  const { pendingDraw: previousDebt, ...rest } = table;
  void previousDebt;
  const updated = {
    ...rest,
    ...(!end && pendingDraw ? { pendingDraw } : {}),
    status,
    sizes,
    turn,
    turns,
    direction,
    colour,
    top,
    afterDraw: !end && afterDraw,
    catchable: end ? null : catchable,
    end,
  };
  return {
    ok: true,
    value: {
      kind: 'full',
      table: updated,
      actor,
      action,
      recipient,
      drawn,
      recycled,
    },
  };
}

export const colorCards: GameModule<
  CardState,
  CardAction,
  CardEvent,
  CardView,
  CardViewEvent,
  CardConfig,
  readonly number[]
> = {
  manifest: {
    id: 'color-cards',
    version: 1,
    information: 'hidden',
    options: colorCardsOptions,
  },
  create({ players, first = 0, options: input }, order) {
    const options =
      input === undefined
        ? undefined
        : (readOptions(colorCardsOptions, input) as ColorCardsOptions | null);
    if (
      options === null ||
      !Number.isInteger(first) ||
      first < 0 ||
      first >= players.length ||
      players.length < 2 ||
      players.length > 6 ||
      new Set(players).size !== players.length ||
      ![...players].every(
        (p) => typeof p === 'string' && p.length > 0 && p.length <= 128,
      ) ||
      !isOrder(order)
    )
      throw new TypeError('Invalid deal');
    const hands = players.map((_, seat) =>
      Array.from({ length: 7 }, (_, i) => order[i * players.length + seat]!),
    );
    const rest = order.slice(7 * players.length);
    const index = rest.findIndex((id) => typeof cards[id]!.rank === 'number');
    const top = rest[index]!;
    return {
      kind: 'full',
      hands,
      stock: rest.slice(index + 1),
      discard: rest.slice(0, index + 1),
      table: {
        players: [...players],
        ...(options ? { options } : {}),
        status: players.map(() => 'playing'),
        sizes: players.map(() => 7),
        top,
        colour: cards[top]!.colour!,
        direction: 1,
        turn: first,
        turns: 0,
        afterDraw: false,
        catchable: null,
        end: null,
      },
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
    const { table, action, actor, drawn, recycled } = event;
    const leaving = departure(actor, action);
    const stock = [...state.stock, ...recycled].slice(drawn.length);
    if (leaving !== null) stock.push(...state.hands[leaving]!);
    const discard = recycled.length
      ? [table.top]
      : action.type === 'play'
        ? [...state.discard, action.card]
        : state.discard;
    return {
      kind: 'full',
      table,
      stock,
      discard,
      hands: state.hands.map((hand, i) => updateHand(hand, i, event)),
    };
  },
  project,
  projectEvent({ table, action, actor, recipient, drawn }, viewer) {
    return {
      kind: 'view',
      table,
      action,
      actor,
      recipient,
      drawn:
        recipient !== null && recipient === audience(table, viewer)
          ? drawn
          : [],
    };
  },
  reduceView({ seat, hand }, event) {
    return {
      kind: 'view',
      table: event.table,
      seat,
      hand: seat === null ? [] : updateHand(hand, seat, event),
    };
  },
  result: ({ table }) =>
    table.end && { winners: table.end.winners.map((i) => table.players[i]!) },
};
