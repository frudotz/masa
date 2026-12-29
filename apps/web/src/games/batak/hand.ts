import {
  cards,
  formOf,
  tricksOf,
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

/** The columns of the score sheet: everybody, or in pairs the two sides with the own one first. */
export function columns(
  table: Table,
  names: readonly string[],
  own: number | null,
  us: readonly [string, string],
): readonly { readonly seat: number; readonly name: string }[] {
  if (formOf(table) !== 'pairs')
    return names.map((name, seat) => ({ seat, name }));
  const first = (own ?? 0) % 2;
  return [first, 1 - first].map((seat, i) => ({
    seat,
    name: own === null ? `${names[seat]}, ${names[seat + 2]}` : us[i]!,
  }));
}
/** What the seat, or its pair, set out to take. A dash for whoever did not have to. */
export function goalOf(table: Table, seat: number): number | '–' {
  if (table.declared) return table.declared[seat] ?? '–';
  const { bidder, bid } = table;
  const isTheirs =
    bidder === seat ||
    (formOf(table) === 'pairs' && bidder !== null && bidder % 2 === seat % 2);
  return isTheirs && bid ? bid : '–';
}
export { tricksOf };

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

/** An open hand by suit, in the order of the fan. */
export function suitsOf(held: readonly number[]) {
  const cards = sorted(held);
  return [...new Set(cards.map(suitOf))].map((suit) => ({
    suit,
    held: cards.filter((card) => suitOf(card) === suit),
  }));
}
/** How an open hand is laid out: two suits beside each other where height is short. */
export function openLayout(
  width: number,
  height: number,
  far: boolean,
  held: readonly number[],
): { readonly columns: 1 | 2; readonly size: number } {
  const upright = height > width || (width < 660 && height > 500);
  const low = height <= 500;
  const columns = !upright && (far || low) ? 2 : 1;
  const widest = [0, 0];
  suitsOf(held).forEach(({ held }, i) => {
    widest[i % columns] = Math.max(widest[i % columns]!, held.length);
  });
  const room = upright
    ? width * (far ? 0.3 : 0.42)
    : width * (low ? 0.23 : 0.25);
  const usual = low ? 16 : upright ? (height <= 675 ? 15 : 19) : 24;
  const most = Math.max(1, widest[0]! + widest[1]!);
  return {
    columns,
    size: Math.min(usual, Math.floor((room - 10) / (1.08 * most))),
  };
}
