import {
  cards,
  strength,
  suitOf,
  type Suit,
  type Table,
} from '@masa/game-batak';
import type { MessageKey } from '@masa/i18n';

const suits: readonly Suit[] = ['spades', 'hearts', 'clubs', 'diamonds'];
export const suitNames = {
  spades: 'pistiSpades',
  hearts: 'pistiHearts',
  diamonds: 'pistiDiamonds',
  clubs: 'pistiClubs',
} as const;
const ranks: Readonly<Record<number, MessageKey>> = {
  1: 'pistiAce',
  11: 'pistiJack',
  12: 'pistiQueen',
  13: 'pistiKing',
};

export function cardName(
  t: (key: MessageKey, params?: Record<string, number | string>) => string,
  card: number,
) {
  const { rank, suit } = cards[card]!;
  const word = ranks[rank];
  return t('pistiCard', {
    suit: t(suitNames[suit]),
    rank: word ? t(word) : rank,
  });
}

export function sorted(hand: readonly number[]) {
  // With three suits, put the lone colour between the other two.
  const order = suits.filter((suit) => hand.some((c) => suitOf(c) === suit));
  if (order.length === 3) {
    if (!order.includes('hearts')) order.splice(1, 2, 'diamonds', 'clubs');
    if (!order.includes('clubs')) order.splice(0, 2, 'hearts', 'spades');
  }
  return [...hand].sort(
    (a, b) =>
      order.indexOf(suitOf(a)) - order.indexOf(suitOf(b)) ||
      strength(b) - strength(a),
  );
}

/** Only called for a rejected card. The first legal alternative tells us the obligation. */
export function reason(table: Table, card: number, alternative: number) {
  const lead = table.trick[0];
  if (!lead) return 'batakUnbroken';
  if (suitOf(card) === suitOf(alternative)) return 'batakRaise';
  return suitOf(alternative) === suitOf(lead.card)
    ? 'batakFollow'
    : 'batakRuff';
}

/** Reserve a full touch target for every exposed index, including the upper row.
 * Integer widths keep adjacent hit areas from rounding onto the same pixel. */
export function fan(width: number, height: number, count: number) {
  const split = width < 660 && count > 7;
  const rows = split ? 2 : 1;
  const n = Math.ceil(count / rows);
  const paper = Math.floor(
    Math.max(
      48,
      Math.min(
        150,
        width - (n - 1) * 44 - (width < 360 ? 8 : 20),
        height * (split ? 0.126 : 0.18),
        width * (split ? 0.23 : 0.19),
      ),
    ),
  );
  const step = Math.floor(
    Math.max(
      44,
      Math.min(
        paper * 0.64,
        (width - paper - Math.max(20, paper * 0.26)) / Math.max(1, n - 1),
      ),
    ),
  );
  const pitch = Math.max(52, paper * 0.85);
  const bow = Math.min(22, paper * 0.14);
  const wide = (n - 1) * step + paper;
  return {
    paper,
    step,
    bow,
    pitch,
    wide,
    rows,
    n,
    height: paper * 1.4 + bow + pitch * (rows - 1) + 22,
  };
}
