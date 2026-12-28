export const colours = ['red', 'yellow', 'green', 'blue'] as const;
export type Colour = (typeof colours)[number];
export const symbols = {
  red: 'circle',
  yellow: 'triangle',
  green: 'square',
  blue: 'diamond',
} as const;

export type Card = {
  readonly id: number;
  readonly colour: Colour | null;
  readonly rank:
    number | 'skip' | 'reverse' | 'draw-two' | 'wild' | 'draw-four';
};

function makeDeck(): readonly Card[] {
  const cards: Card[] = [];
  function add(colour: Colour | null, rank: Card['rank'], copies: number) {
    for (let i = 0; i < copies; i++)
      cards.push(Object.freeze({ id: cards.length, colour, rank }));
  }
  for (const colour of colours) {
    add(colour, 0, 1);
    for (let rank = 1; rank <= 9; rank++) add(colour, rank, 2);
    for (const rank of ['skip', 'reverse', 'draw-two'] as const)
      add(colour, rank, 2);
  }
  add(null, 'wild', 4);
  add(null, 'draw-four', 4);
  return Object.freeze(cards);
}

export const cards = makeDeck();

export function points(hand: readonly number[]): number {
  return hand.reduce((sum, id) => {
    const { rank, colour } = cards[id]!;
    return sum + (typeof rank === 'number' ? rank : colour === null ? 50 : 20);
  }, 0);
}

export function isOrder(input: unknown): input is readonly number[] {
  return (
    Array.isArray(input) &&
    input.length === cards.length &&
    new Set(input).size === cards.length &&
    [...input].every(
      (id) =>
        Number.isInteger(id) &&
        !Object.is(id, -0) &&
        id >= 0 &&
        id < cards.length,
    )
  );
}
