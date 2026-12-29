import { round } from './draw';

/* Okey tiles and racks. A tile is 100 by 146 units with the origin in its middle: ivory with a
   coloured number and, below it, the shape that goes with the colour. */

export type TileColour = 'red' | 'yellow' | 'blue' | 'black';
export type TileFace =
  { readonly colour: TileColour; readonly number: number } | 'joker';

export const tileHeight = 1.46;
export const tileColours: Readonly<Record<TileColour, string>> = {
  red: '#c1231a',
  yellow: '#b46a00',
  blue: '#14509f',
  black: '#1c1c1e',
};
/** Circle, triangle, diamond and square, about 26 units across. */
export const tileShapes: Readonly<Record<TileColour, string>> = {
  red: 'M0-12A12 12 0 0 1 0 12A12 12 0 0 1 0-12Z',
  yellow: 'M0-13L14 11H-14Z',
  blue: 'M0-15L13 0L0 15L-13 0Z',
  black: 'M-11-11H11V11H-11Z',
};
const ivory = { face: '#f6eeda', edge: '#c3b086', line: '#8a7850' };

/** The eight-pointed star that is cut into a false joker. */
const star = (radius: number) =>
  `M${Array.from({ length: 16 }, (_, i) => {
    const angle = (i / 16) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 ? radius * 0.765 : radius;
    return `${round(Math.cos(angle) * r)} ${round(Math.sin(angle) * r)}`;
  }).join('L')}Z`;
const joker = `<path d="${star(35)}" fill="none" stroke="#1d6b45" stroke-width="7" stroke-linejoin="round"/><path d="${star(13)}" fill="#1d6b45"/>`;

/** The block itself: a blank side, and the lower edge that shows how thick it is. */
export const tileBack = `<rect x="-48.5" y="-72" width="97" height="144" rx="11" fill="${ivory.edge}" stroke="${ivory.line}" stroke-width="1.5"/><rect x="-48" y="-71.5" width="96" height="135" rx="10.5" fill="${ivory.face}"/>`;

export function tileArt(face: TileFace, wild = false): string {
  if (face === 'joker')
    return `${tileBack}<g transform="translate(0 -5)">${joker}</g>`;
  const colour = tileColours[face.colour];
  // The okey itself has a line cut round its face, so that nobody throws it by mistake.
  const cut = wild
    ? `<rect x="-41" y="-64.500" width="82" height="121" rx="7" fill="none" stroke="${colour}" stroke-width="3.500"/>`
    : '';
  return `${tileBack}${cut}<text y="11" text-anchor="middle" fill="${colour}" font-family="Asap,sans-serif" font-weight="800" font-size="78" font-stretch="80%" letter-spacing="-1.6">${face.number}</text><path transform="translate(0 38)" d="${tileShapes[face.colour]}" fill="${colour}"/>`;
}

/**
 * A tile that lies on the cloth, seen from above: 100 by 126 units from its upper left corner. The
 * number is larger than on the rack, because these tiles are small on a phone.
 */
export function laidArt(face: TileFace, wild = false): string {
  const block = `<rect x="1.5" y="1.5" width="97" height="123" rx="11" fill="${ivory.edge}" stroke="${ivory.line}" stroke-width="3"/><rect x="3" y="3" width="94" height="115" rx="10" fill="${ivory.face}"/>`;
  if (face === 'joker')
    return `${block}<g transform="translate(50 61)">${joker}</g>`;
  const colour = tileColours[face.colour];
  const cut = wild
    ? `<rect x="8" y="8" width="84" height="105" rx="7" fill="none" stroke="${colour}" stroke-width="5"/>`
    : '';
  return `${block}${cut}<text x="50" y="77" text-anchor="middle" fill="${colour}" font-family="Asap,sans-serif" font-weight="800" font-size="${wild ? 72 : 84}" font-stretch="80%" letter-spacing="-3">${face.number}</text><path transform="translate(50 99) scale(.92)" d="${tileShapes[face.colour]}" fill="${colour}"/>`;
}

/**
 * The tiles in the middle, stacked in fives as they are after the deal. The first stack is the one
 * people draw from. A stack takes 104 by 176 units, `perRow` of them side by side.
 * After the deal there are `stacks` of them.
 */
export function pileArt(
  count: number,
  perRow: number,
  stacks = 10,
): { readonly art: string; readonly width: number; readonly height: number } {
  const layer = 9;
  const full = Math.ceil(count / 5);
  const rows = Math.ceil(stacks / perRow);
  let art = '';
  for (let stack = 0; stack < full; stack++) {
    const high = stack === 0 ? count - (full - 1) * 5 : 5;
    // Drawn from the left; what is left stays where it was dealt.
    const slot = perRow * rows - full + stack;
    const x = 52 + (slot % perRow) * 104;
    const y = 118 + Math.floor(slot / perRow) * 176;
    for (let i = 0; i < high; i++)
      art += `<g transform="translate(${x} ${y - i * layer})">${tileBack}</g>`;
  }
  return { art, width: perRow * 104, height: rows * 176 + 18 };
}

/* ---- the rack, in tile widths ---- */

/** From one shelf to the next, and the parts of a shelf. */
export const shelf = { pitch: 1.68, above: 0.1, lip: 0.12 };
export const rackTall = (shelves: number) => shelves * shelf.pitch + 0.06;
export const rackHeight = rackTall(2);
/** A phone held upright has no room for the ends of the rack. */
export const rackSide = (units: number) => (units < 40 ? 0.02 : 0.3);
export const rackWidth = (units: number) => units / 4 + 2 * rackSide(units);
