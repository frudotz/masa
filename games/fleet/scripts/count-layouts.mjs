// Counts all legal fleets exactly: node scripts/count-layouts.mjs
import console from 'node:console';
import { isFree, placements } from '../src/grid.ts';

const [fives, fours, threes, , twos] = placements.map((items) =>
  items.map(({ cells }) => cells),
);
/** For each place in `items`, whether it can stand next to `cells`. */
const fits = (items, cells) => {
  const taken = new Set(cells);
  return items.map((other) => isFree(other, taken));
};
const bits = (flags) => {
  const words = new Int32Array(Math.ceil(flags.length / 32));
  flags.forEach((flag, index) => {
    if (flag) words[index >> 5] |= 1 << (index & 31);
  });
  return words;
};
const ones = (word) => {
  word -= (word >>> 1) & 0x55555555;
  word = (word & 0x33333333) + ((word >>> 2) & 0x33333333);
  return Math.imul((word + (word >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
};

const threeByThree = threes.map((cells) => fits(threes, cells));
const twoByThree = threes.map((cells) => bits(fits(twos, cells)));
let fleets = 0;
for (const five of fives) {
  const fourFits = fits(fours, five);
  const threeFits = fits(threes, five);
  const twoFits = bits(fits(twos, five));
  fours.forEach((four, index) => {
    if (!fourFits[index]) return;
    const also = fits(threes, four);
    const left = threes.flatMap((_, at) =>
      threeFits[at] && also[at] ? at : [],
    );
    const pairs = bits(fits(twos, four)).map((word, at) => word & twoFits[at]);
    for (let a = 0; a < left.length; a++) {
      const free = twoByThree[left[a]].map((word, at) => word & pairs[at]);
      for (let b = a + 1; b < left.length; b++) {
        if (!threeByThree[left[a]][left[b]]) continue;
        const other = twoByThree[left[b]];
        for (let at = 0; at < free.length; at++)
          fleets += ones(free[at] & other[at]);
      }
    }
  });
}
console.log(
  `${fleets} fleets by their cells (2^${Math.log2(fleets).toFixed(1)}); ${2 * fleets} layouts, because the two vessels of three cells can trade places`,
);
