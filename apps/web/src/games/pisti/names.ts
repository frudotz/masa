import { cardPoints, rankOf, sideOf, suitOf } from '@masa/game-pisti';
import type { MessageKey } from '@masa/i18n';
import { shortName, wobble } from '../../art/draw';
import type { PackFace, PackSuit } from '../../art/pack';

export type Translate = (
  key: MessageKey,
  params?: Readonly<Record<string, string | number>>,
) => string;

const suitNames = {
  spades: 'pistiSpades',
  hearts: 'pistiHearts',
  diamonds: 'pistiDiamonds',
  clubs: 'pistiClubs',
} as const satisfies Record<PackSuit, MessageKey>;
const rankNames: Readonly<Record<number, MessageKey>> = {
  1: 'pistiAce',
  11: 'pistiJack',
  12: 'pistiQueen',
  13: 'pistiKing',
};

export const faceOf = (card: number): PackFace => ({
  suit: suitOf(card),
  rank: rankOf(card),
});

/** "kupa 7", "sinek ası", "7 of hearts". */
export function cardName(t: Translate, card: number): string {
  const rank = rankOf(card);
  const word = rankNames[rank];
  return t('pistiCard', {
    suit: t(suitNames[suitOf(card)]),
    rank: word ? t(word) : rank,
  });
}

/**
 * What stands over the two columns of the score sheet: us and them. People who share a device sit
 * on both sides of it, so there the names say who is meant.
 */
export function sideNames(
  t: Translate,
  names: readonly string[],
  seat: number | null,
  shared = false,
): readonly [string, string] {
  const pair = names.length === 4;
  if (seat === null || shared) {
    const of = (side: number) =>
      names
        .filter((_, i) => sideOf(i) === side)
        .map((name) => shortName(name, pair ? 6 : 10))
        .join(', ');
    return [of(0), of(1)];
  }
  const own = t(pair ? 'pistiUs' : 'pistiYou');
  const other = t(pair ? 'pistiThem' : 'pistiRival');
  return sideOf(seat) === 0 ? [own, other] : [other, own];
}

/** Own side first, as everybody writes their own column on the left. */
export const sidesFor = (seat: number | null): readonly [number, number] =>
  sideOf(seat ?? 0) === 0 ? [0, 1] : [1, 0];

/**
 * A captured heap turned over and counted: the cards that made a pişti lie crosswise, then come
 * the ones worth something. The others stay face down. The width is in cards.
 */
export function openHeap(
  cards: readonly number[],
  pistis: readonly number[],
): {
  readonly items: readonly { readonly card: number; readonly cross: boolean }[];
  readonly others: number;
  readonly wide: number;
} {
  const worth = cards
    .filter((card) => cardPoints(card) > 0 && !pistis.includes(card))
    .sort((a, b) => cardPoints(b) - cardPoints(a) || rankOf(a) - rankOf(b));
  const others = cards.length - pistis.length - worth.length;
  return {
    items: [
      ...pistis.map((card) => ({ card, cross: true })),
      ...worth.map((card) => ({ card, cross: false })),
    ],
    others,
    wide: pistis.length * 0.8 + worth.length * 0.52 + (others ? 1.72 : 0.6),
  };
}

/** How a thrown card comes to lie: a little off the middle, in parts of its width, and turned. */
export function scatter(card: number): { x: number; y: number; turn: number } {
  const random = wobble(card * 31 + 7);
  const off = (far: number) => (random() - 0.5) * 2 * far;
  return { x: off(0.24), y: off(0.17), turn: off(17) };
}
