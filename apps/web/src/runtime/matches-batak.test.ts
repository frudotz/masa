import { pairs, spades } from './browser.test-helper';
import { wholeMatches } from './whole-matches.test-helper';

wholeMatches([
  ['batak', 2],
  ['batak', 3],
  ['batak', 4],
  ['batak', 2, pairs],
  ['batak', 3, pairs],
  ['batak', 4, pairs],
  ['batak', 2, spades],
  ['batak', 4, { ...spades, hands: 11 }],
]);
