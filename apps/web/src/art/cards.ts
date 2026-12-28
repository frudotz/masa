import { round } from './draw';

/* Colour cards, our own faces: each colour owns a shape and the number sits inside it.
   A card is 200 by 300 units with the origin in the middle. */

export type CardColour = 'red' | 'yellow' | 'green' | 'blue';
export type CardFace = {
  readonly colour: CardColour | null;
  readonly rank:
    number | 'skip' | 'reverse' | 'draw-two' | 'wild' | 'draw-four';
};

const ink = '#211b18';
const paper = '#fffdf7';
export const cardColours: Readonly<
  Record<CardColour, { readonly fill: string; readonly print: string }>
> = {
  red: { fill: '#cf2f23', print: '#fff' },
  blue: { fill: '#1f5cab', print: '#fff' },
  green: { fill: '#1c7a45', print: '#fff' },
  yellow: { fill: '#f2b61c', print: ink },
};
/** Order of the four fields on a card without colour, and of the choice of a colour. */
export const colourOrder: readonly CardColour[] = [
  'red',
  'blue',
  'green',
  'yellow',
];

const sun = Array.from({ length: 28 }, (_, i) => {
  const angle = (i / 28) * Math.PI * 2 - Math.PI / 2;
  const radius = i % 2 ? 43 : 54;
  return `${round(Math.cos(angle) * radius)} ${round(Math.sin(angle) * radius)}`;
}).join('L');

/** Tulip, drop, leaf and sun, about 108 units across. */
export const cardShapes: Readonly<Record<CardColour, string>> = {
  red: 'M-41-50C-36-40-29-33-22-30C-16-42-8-52 0-59C8-52 16-42 22-30C29-33 36-40 41-50C57-10 47 46 0 52C-47 46-57-10-41-50Z',
  blue: 'M0-60C10-38 45-16 45 13A45 43 0 0 1-45 13C-45-16-10-38 0-60Z',
  green:
    'M-50 54C-47 46-43 40-38 34C-58-8-26-54 50-52C58 18 16 60-29 42C-34 46-39 51-42 58Z',
  yellow: `M${sun}Z`,
};

const arrow = 'M-34 6V-6H8V-20L36 0L8 20V6Z';
/* Hop over one player; the direction turns. */
const signs = {
  skip: (colour: string) =>
    `<circle cy="17" r="9"/><path d="M-33 20C-31-24 24-27 28 2" fill="none" stroke="${colour}" stroke-width="10"/><path d="M12 1H44L28 23Z"/>`,
  reverse: () =>
    `<g transform="translate(0 -14) scale(.86)"><path d="${arrow}"/></g><g transform="translate(0 18) scale(-.86 .86)"><path d="${arrow}"/></g>`,
};

const base = (fill: string) =>
  `<rect x="-100" y="-150" width="200" height="300" rx="17" fill="${paper}" stroke="#4c423a" stroke-width="1.6"/><rect x="-90" y="-140" width="180" height="280" rx="9" fill="${fill}"/>`;

const quarters = [
  (r: number) =>
    `M${-90 + r} -140H0V0H-90V${-140 + r}a${r} ${r} 0 0 1 ${r}-${r}z`,
  (r: number) => `M0-140H${90 - r}a${r} ${r} 0 0 1 ${r} ${r}V0H0z`,
  (r: number) => `M-90 0H0V140H${-90 + r}a${r} ${r} 0 0 1-${r}-${r}z`,
  (r: number) => `M0 0H90V${140 - r}a${r} ${r} 0 0 1-${r} ${r}H0z`,
];

const number = (text: string, y: number, size: number, fill: string, x = 0) =>
  `<text font-family="Asap" font-weight="800" x="${x}" y="${y}" font-size="${size}" text-anchor="middle" fill="${fill}">${text}</text>`;

function wildArt(four: boolean, chosen: CardColour | null): string {
  const fields = colourOrder
    .map((colour, i) => {
      const x = i % 2 ? 45 : -45;
      const y = i > 1 ? 86 : -86;
      const dim = chosen !== null && chosen !== colour;
      return `<path d="${quarters[i]!(9)}" fill="${dim ? '#756a66' : cardColours[colour].fill}"/><path d="${cardShapes[colour]}" transform="translate(${x} ${y}) scale(${chosen === null ? 0.52 : dim ? 0.3 : 0.62})" fill="${dim ? '#9d9490' : paper}"/>`;
    })
    .join('');
  const [w, h] = four ? [94, 68] : [50, 50];
  return (
    base(ink) +
    fields +
    `<g transform="rotate(${four ? 0 : 45})"><rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="7" fill="${paper}" stroke="${ink}" stroke-width="4"/></g>` +
    (four ? number('+4', 19, 56, ink) : `<circle r="9" fill="${ink}"/>`)
  );
}

/** The printed side of a card. Once a colour is `chosen`, a joker shows that one alone. */
export function cardArt(
  { colour, rank }: CardFace,
  chosen: CardColour | null = null,
): string {
  if (colour === null) return wildArt(rank === 'draw-four', chosen);
  const { fill, print } = cardColours[colour];
  const dy = { red: 9, blue: 13, green: -1, yellow: 0 }[colour];
  const sign = rank === 'skip' || rank === 'reverse' ? signs[rank] : null;
  const text = rank === 'draw-two' ? '+2' : String(rank);
  const wide = text.length > 1;
  const corner =
    (sign
      ? `<g transform="translate(-65 -110) scale(.42)" fill="${print}">${sign(print)}</g>`
      : number(text, -95, wide ? 40 : 50, print, -66)) +
    `<path d="${cardShapes[colour]}" transform="translate(-66 -68) scale(.23)" fill="${print}"/>`;
  const underline =
    rank === 6 || rank === 9
      ? `<path d="M-22 ${dy + 60}h44" stroke="${ink}" stroke-width="6" stroke-linecap="round" transform="scale(.86)"/>`
      : '';
  return (
    base(fill) +
    `<path d="${cardShapes[colour]}" transform="scale(1.44)" fill="${paper}"/>` +
    (sign
      ? `<g transform="translate(0 ${dy}) scale(1.12)" fill="${ink}">${sign(ink)}</g>`
      : number(text, dy + (wide ? 29 : 39), wide ? 82 : 112, ink) + underline) +
    corner +
    `<g transform="rotate(180)">${corner}</g>`
  );
}

/** The back: the four shapes woven in one tone. */
export const cardBack: string = (() => {
  let woven = '';
  for (let row = 0; row < 7; row++)
    for (let column = 0; column < 5 - (row % 2); column++)
      woven += `<path d="${cardShapes[colourOrder[(column + row) % 4]!]}" transform="translate(${-72 + column * 36 + (row % 2) * 18} ${-114 + row * 38}) scale(.2)"/>`;
  return (
    base('#27506b') +
    `<rect x="-83" y="-133" width="166" height="266" rx="5" fill="none" stroke="#dfe9ea" stroke-width="2"/><g fill="#dfe9ea">${woven}</g>`
  );
})();
