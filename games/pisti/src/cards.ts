/**
 * Cards are physical ids 0 through 51. The suit is `(id / 13) | 0` and the
 * rank is `id % 13 + 1`: 1 is the ace, 11 the jack, 12 the queen, 13 the king.
 */
export const suits = ['spades', 'hearts', 'diamonds', 'clubs'] as const;
export type Suit = (typeof suits)[number];

export const symbols = {
  spades: 'spade',
  hearts: 'heart',
  diamonds: 'diamond',
  clubs: 'club',
} as const;

export type Card = {
  readonly id: number;
  readonly suit: Suit;
  /** 1 is the ace, 11 the jack, 12 the queen and 13 the king. */
  readonly rank: number;
};

export const cards: readonly Card[] = Object.freeze(
  Array.from({ length: 52 }, (_, id) =>
    Object.freeze({
      id,
      suit: suits[(id / 13) | 0]!,
      rank: (id % 13) + 1,
    }),
  ),
);

export const cardCount = 52;
export const jackRank = 11;

export const suitOf = (card: number): Suit => cards[card]!.suit;
export const rankOf = (card: number): number => cards[card]!.rank;
export const isJack = (card: number): boolean => rankOf(card) === jackRank;
export const faceOf = (suit: Suit, rank: number) =>
  suits.indexOf(suit) * 13 + rank - 1;

/** Points a captured card is worth at the end of a hand. */
export function cardPoints(card: number): number {
  const { suit, rank } = cards[card]!;
  if (rank === 1 || rank === jackRank) return 1;
  if (suit === 'clubs' && rank === 2) return 2;
  if (suit === 'diamonds' && rank === 10) return 3;
  return 0;
}

export function points(captured: readonly number[]): number {
  return captured.reduce((sum, card) => sum + cardPoints(card), 0);
}

export function isOrder(input: unknown): input is readonly number[] {
  return (
    Array.isArray(input) &&
    input.length === cardCount &&
    new Set(input).size === cardCount &&
    [...input].every(
      (id) =>
        Number.isInteger(id) && !Object.is(id, -0) && id >= 0 && id < cardCount,
    )
  );
}
