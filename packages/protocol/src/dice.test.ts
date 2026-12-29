import { createHash } from 'node:crypto';
import { expect, test } from 'vitest';
import type { DiceRound } from './index';
import { diceCommitment, diceRound, openCommittedRoll } from './index';

const sha256 = async (bytes: Uint8Array) =>
  Uint8Array.from(createHash('sha256').update(bytes).digest());
const hex = (text: string) => createHash('sha256').update(text).digest('hex');

/** R-04: counting inputs instead of random ones, so every run has the same rolls. */
test('60,000 opened rolls show no bias in the faces or from one roll to the next', async () => {
  const rolls = 60_000;
  const faces = Array<number>(6).fill(0);
  const pairs = Array<number>(36).fill(0);
  const scope = {
    room: 'room',
    start: hex('start'),
    epoch: 1,
    authority: 0,
    roller: 1,
    members: [0, 1],
  };
  let last = 0;
  for (let roll = 1; roll <= rolls; roll++) {
    const secret = hex(`secret ${roll}`);
    const round: DiceRound = {
      ...diceRound({ ...scope, roll }),
      commitment: await diceCommitment(sha256, scope.start, roll, secret),
    };
    const nonce = hex(`nonce ${roll}`);
    const die = await openCommittedRoll(sha256, round, 1, nonce, secret);
    faces[die! - 1]!++;
    if (roll > 1) pairs[(last - 1) * 6 + die! - 1]!++;
    last = die!;
  }
  const chiSquare = (counts: readonly number[]) => {
    const total = counts.reduce((sum, count) => sum + count, 0);
    const mean = total / counts.length;
    return counts.reduce((sum, count) => sum + (count - mean) ** 2 / mean, 0);
  };
  expect(faces.reduce((sum, count) => sum + count, 0)).toBe(rolls);
  // The values that chance passes once in 1,000 times, for 5 and for 35 degrees of freedom.
  expect(chiSquare(faces)).toBeLessThan(20.515);
  expect(chiSquare(pairs)).toBeLessThan(66.62);
}, 60_000);
