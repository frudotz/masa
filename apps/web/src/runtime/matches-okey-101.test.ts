import { wholeMatches } from './whole-matches.test-helper';

wholeMatches([
  ['okey-101', 2],
  ['okey-101', 3],
  ['okey-101', 4],
  ['okey-101', 4, { form: 'solo', hands: 9, rising: 'yes' }],
  // Partners: two people sit opposite each other, three leave one pair of opponents.
  ['okey-101', 2, { form: 'pairs', hands: 3, rising: 'no' }],
  ['okey-101', 3, { form: 'pairs', hands: 3, rising: 'yes' }],
  ['okey-101', 4, { form: 'pairs', hands: 9, rising: 'yes' }],
]);
