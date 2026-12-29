import { canonical } from '@masa/game-engine';
import {
  cards,
  colorCards,
  drawCount,
  needsShuffle,
} from '@masa/game-color-cards';
import type {
  CardAction,
  ColorCardsOptions,
  CardFacts,
  CardState,
  CardView,
  CardViewEvent,
} from '@masa/game-color-cards';
import type { Position } from '@masa/network';
import { Dealer } from './dealer';

const deck = cards.map(({ id }) => id);

/**
 * How many points the winner gets, and who wins at the turn limit, depend on hidden hands. The
 * dealer still has to name people who have not left, in order, and a number.
 */
function isPossibleEnd(
  { end: known, status }: CardView['table'],
  { reason, winners, score }: NonNullable<CardView['table']['end']>,
): boolean {
  const isScore =
    reason === 'empty'
      ? Number.isInteger(score) && score! >= 0
      : score === null;
  if (reason !== 'limit')
    return isScore && canonical(winners) === canonical(known!.winners);
  const named = status.flatMap((state, i) =>
    state === 'playing' && winners.includes(i) ? i : [],
  );
  return isScore && named.length > 0 && canonical(named) === canonical(winners);
}

/**
 * The part of the rules that a guest can check: what everybody sees has to follow from the move.
 * Hidden cards are replaced by cards that allow it, so the dealer is trusted for those only.
 */
function follows(
  view: CardView,
  event: CardViewEvent,
  removed: number | null,
): boolean {
  const { table, seat } = view;
  const { action, actor, recipient } = event;
  const player = table.players[actor];
  if (player === undefined || seat === null) return false;
  const drawn =
    recipient === null
      ? 0
      : event.table.sizes[recipient]! - table.sizes[recipient]!;
  if (!Number.isInteger(drawn) || drawn < 0 || drawn > deck.length)
    return false;
  if (
    table.options?.stack === 'yes' &&
    ((action.type === 'draw' && table.pendingDraw) ||
      (action.type === 'play' && table.sizes[actor] === 1))
  ) {
    const available =
      deck.length -
      table.sizes.reduce((sum, size) => sum + size, 0) -
      (action.type === 'draw' ? 1 : 0);
    if (drawn !== Math.min(drawCount(table, action), available)) return false;
  }
  const other = cards.find(
    ({ colour }) => colour !== null && colour !== table.colour,
  )!.id;
  const hands = table.sizes.map((size, i) => {
    if (i === seat) return view.hand;
    const hand = Array<number>(size).fill(other);
    if (i === actor && action.type === 'play' && size > 0)
      hand[size - 1] = action.card;
    return hand;
  });
  let state: CardState = {
    kind: 'full',
    table,
    hands,
    stock: Array<number>(drawn).fill(other),
    discard: [table.top],
  };
  let facts: CardFacts = removed === null ? null : { removed };
  if (needsShuffle(state, action)) {
    // The stock ran out during this move. The old top card is in the new one.
    if (drawn === 0) return false;
    state = { ...state, stock: state.stock.slice(1) };
    facts = deck;
  }
  const next = colorCards.decide(state, action, { actor: player }, facts);
  if (!next.ok) return false;
  const expected = next.value.table;
  const { end } = event.table;
  const isSameEnd =
    expected.end && end
      ? canonical({ ...expected.end, winners: [], score: null }) ===
          canonical({ ...end, winners: [], score: null }) &&
        isPossibleEnd(expected, end)
      : expected.end === end;
  return (
    isSameEnd &&
    next.value.recipient === recipient &&
    canonical({ ...expected, end: null }) ===
      canonical({ ...event.table, end: null })
  );
}

/** Several people can leave, and the others play on with what the dealer holds. */
export class Cards extends Dealer<CardView, CardViewEvent> {
  protected readonly names = {
    view: 'card-view',
    openings: 'card-openings:',
  };

  /** Only Match's verified, opened epochs can supply this fact. Drain them in grant order. */
  protected override departure(at: Position): number | null {
    if (!this.view || at.epoch === 1) return null;
    const { order, start } = this.table;
    for (const epoch of at.epochs) {
      if (!epoch.grant || epoch.authority !== start.authority) continue;
      const removed = order.findIndex(
        (seat, i) =>
          !epoch.members.includes(seat) &&
          this.view!.table.status[i] !== 'removed',
      );
      if (removed > 0 && !at.members.includes(order[removed]!)) return removed;
    }
    return null;
  }

  protected override tidy(action: CardAction) {
    if (action.type !== 'play' || action.announce !== false) return action;
    // The rules leave it out of the event.
    const { announce, ...rest } = action;
    void announce;
    return rest;
  }

  protected isSound({ table, hand }: CardView) {
    return (
      hand.every((id) => Number.isInteger(id) && id >= 0 && id < 108) &&
      !hand.includes(table.top)
    );
  }
  protected isDeal({ table, hand }: CardView) {
    return (
      hand.length === 7 &&
      cards[table.top]?.colour === table.colour &&
      canonical(table) ===
        canonical({
          ...colorCards.create(
            {
              players: table.players,
              first: this.table.first,
              options: this.table.options as ColorCardsOptions,
            },
            deck,
          ).table,
          top: table.top,
          colour: table.colour,
        })
    );
  }
  protected after(view: CardView, event: CardViewEvent) {
    return colorCards.reduceView(view, event, 0);
  }
  protected follows(
    view: CardView,
    event: CardViewEvent,
    removed: number | null,
  ) {
    const options = this.table.options as ColorCardsOptions;
    return (
      (event.recipient === this.seat || event.drawn.length === 0) &&
      follows({ ...view, table: { ...view.table, options } }, event, removed)
    );
  }
}
