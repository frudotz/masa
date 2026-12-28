import { cards, type Colour } from '@masa/game-color-cards';
import type { MessageKey } from '@masa/i18n';
import { colourOrder } from '../../art/cards';

export const colourNames = {
  red: 'cardsRed',
  blue: 'cardsBlue',
  green: 'cardsGreen',
  yellow: 'cardsYellow',
} as const satisfies Record<Colour, MessageKey>;

const rankNames = {
  skip: 'cardsSkip',
  reverse: 'cardsReverse',
  'draw-two': 'cardsDrawTwo',
  wild: 'cardsWild',
  'draw-four': 'cardsDrawFour',
} as const satisfies Record<string, MessageKey>;

type Translate = (
  key: MessageKey,
  params?: Readonly<Record<string, string | number>>,
) => string;

export function rankName(t: Translate, id: number): string {
  const { rank } = cards[id]!;
  return typeof rank === 'number' ? String(rank) : t(rankNames[rank]);
}

export function cardName(t: Translate, id: number): string {
  const { colour } = cards[id]!;
  return colour === null
    ? rankName(t, id)
    : t('cardsFace', { colour: t(colourNames[colour]), rank: rankName(t, id) });
}

const ranks = ['skip', 'reverse', 'draw-two', 'wild', 'draw-four'];
const place = (id: number): number => {
  const { colour, rank } = cards[id]!;
  const group = colour === null ? 4 : colourOrder.indexOf(colour);
  return (
    group * 100 + (typeof rank === 'number' ? rank : 10 + ranks.indexOf(rank))
  );
};

/** By colour and then by number, jokers last. */
export const sorted = (hand: readonly number[]): number[] =>
  [...hand].sort((a, b) => place(a) - place(b) || a - b);

export interface Placed {
  readonly x: number;
  readonly y: number;
  readonly turn: number;
}

/**
 * Rows of overlapping cards, `card` wide, in a strip `width` wide. Every card keeps its corner
 * with number and shape free: that is 0.3 of its width and 0.6 of it down.
 */
export function layOut(
  count: number,
  width: number,
  wish: number,
): {
  readonly card: number;
  readonly height: number;
  readonly at: Placed[];
  readonly width: number;
} {
  let rows = 1;
  let card = wish;
  const perRow = () => Math.ceil(count / rows);
  const strip = () =>
    perRow() < 2
      ? card
      : Math.min(0.62 * card, (width - card) / (perRow() - 1));
  while (strip() < 0.33 * card && rows < 4) {
    rows++;
    card = wish * (rows > 2 ? 0.84 : 1);
  }
  const step = strip();
  const drop = 0.62 * card;
  const at = Array.from({ length: count }, (_, i): Placed => {
    const row = Math.floor(i / perRow());
    const inRow = Math.min(perRow(), count - row * perRow());
    const off = (i % perRow()) - (inRow - 1) / 2;
    // A single row lies in a slight arc, like cards held in a hand.
    const turn = rows === 1 ? off * Math.min(2, 12 / count) : 0;
    const arc = (step * ((Math.abs(turn) * Math.PI) / 180) * Math.abs(off)) / 2;
    return { x: off * step, y: row * drop + arc, turn };
  });
  return {
    card,
    width: card + (perRow() - 1) * step,
    height: 1.5 * card + (rows - 1) * drop,
    at,
  };
}
