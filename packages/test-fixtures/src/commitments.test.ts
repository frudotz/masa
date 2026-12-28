import * as fc from 'fast-check';
import { expect, test } from 'vitest';
import {
  applyDice,
  diceCommitment,
  diceRound,
  fleetCommitment,
  retryDice,
  verifyFleetOpening,
} from '@masa/protocol';
import type { Body, DiceRound, Verified } from '@masa/protocol';
import { match, verifiedFrom } from './epoch-harness.test-helper';
import { settings, sha256 } from './test-support.test-helper';

const { trust, start: opened } = await match(4);
const start = opened.id;
const secretArb = fc
  .uint8Array({ minLength: 32, maxLength: 32 })
  .map((bytes) => Buffer.from(bytes).toString('hex'));
type Values = {
  commitment: string;
  nonce?: string;
  secret?: string;
  seat: number;
};

function message(
  round: DiceRound,
  kind: 'DICE_COMMIT' | 'DICE_NONCE' | 'DICE_REVEAL',
  values: Values,
): Promise<Verified> {
  const { room, epoch, roll, attempt } = round;
  return verifiedFrom(trust, values.seat, {
    kind,
    room,
    start: round.start,
    epoch,
    roll,
    attempt,
    ...values,
  } as Body);
}

const open = (authority: number, roller: number, members: number[]) =>
  diceRound({
    room: 'room',
    start,
    epoch: 1,
    roll: 1,
    authority,
    roller,
    members,
  });

test('one commitment, one nonce and one matching secret give one roll', async () => {
  await fc.assert(
    fc.asyncProperty(
      secretArb,
      secretArb,
      secretArb,
      fc.nat(3),
      fc.integer({ min: 2, max: 256 }),
      async (secret, nonce, other, roller, sides) => {
        fc.pre(secret !== other && nonce !== other);
        let round = open(0, roller, [0, 1, 2, 3]);
        const contributor = roller === 0 ? 1 : roller;
        expect(round.contributor).toBe(contributor);
        const commitment = await diceCommitment(sha256, start, 1, secret);
        const step = async (packet: Promise<Verified>, committed = true) => {
          const next = await applyDice(
            sha256,
            round,
            await packet,
            committed,
            sides,
          );
          if (next) round = next;
          return next !== null;
        };
        const commit = message(round, 'DICE_COMMIT', { commitment, seat: 0 });
        const answer = { commitment, nonce, seat: contributor };
        const reveal = { commitment, secret, seat: 0 };
        expect(await step(message(round, 'DICE_NONCE', answer))).toBe(false);
        expect(await step(commit, false)).toBe(false);
        expect(await step(commit)).toBe(true);
        expect(await step(commit)).toBe(false);
        expect(await step(message(round, 'DICE_REVEAL', reveal))).toBe(false);
        expect(
          await step(message(round, 'DICE_NONCE', { ...answer, seat: 0 })),
        ).toBe(false);
        expect(await step(message(round, 'DICE_NONCE', answer))).toBe(true);
        expect(
          await step(message(round, 'DICE_NONCE', { ...answer, nonce: other })),
        ).toBe(false);
        expect(
          await step(
            message(round, 'DICE_REVEAL', { ...reveal, secret: other }),
          ),
        ).toBe(false);
        expect(await step(message(round, 'DICE_REVEAL', reveal))).toBe(true);
        expect(round.opened).toBeGreaterThanOrEqual(1);
        expect(round.opened).toBeLessThanOrEqual(sides);
        expect(await step(message(round, 'DICE_REVEAL', reveal))).toBe(false);
        // A result that was already opened survives a change of members.
        expect(
          retryDice(round, { epoch: 2, authority: 1, members: [1, 2, 3] }),
        ).toBe(round);
      },
    ),
    settings,
  );
});

test('a retry after a leaver refuses the old commitment and nonce', async () => {
  const [first, second, nonce, fresh] = ['1', '2', '3', '4'].map((digit) =>
    digit.repeat(64),
  ) as [string, string, string, string];
  let round = open(0, 1, [0, 1, 2]);
  const old = await diceCommitment(sha256, start, 1, first);
  const next = await diceCommitment(sha256, start, 1, second);
  const apply = async (
    kind: 'DICE_COMMIT' | 'DICE_NONCE',
    values: Values,
  ): Promise<boolean> => {
    const result = await applyDice(
      sha256,
      round,
      await message(round, kind, values),
      true,
      6,
    );
    if (result) round = result;
    return result !== null;
  };
  await apply('DICE_COMMIT', { commitment: old, seat: 0 });
  await apply('DICE_NONCE', { commitment: old, nonce, seat: 1 });
  round = retryDice(round, { epoch: 2, authority: 1, members: [1, 2] });
  expect(round).toMatchObject({ attempt: 2, contributor: 2, nonce: null });
  expect(await apply('DICE_COMMIT', { commitment: old, seat: 1 })).toBe(false);
  expect(await apply('DICE_COMMIT', { commitment: next, seat: 1 })).toBe(true);
  expect(await apply('DICE_NONCE', { commitment: next, nonce, seat: 2 })).toBe(
    false,
  );
  expect(
    await apply('DICE_NONCE', { commitment: next, nonce: fresh, seat: 2 }),
  ).toBe(true);
  expect(() =>
    retryDice(round, { epoch: 3, authority: 0, members: [0] }),
  ).toThrow('certified roster shrink');
});

test('fleet openings bind seat, match, salt and the whole layout', async () => {
  await fc.assert(
    fc.asyncProperty(
      secretArb,
      secretArb,
      fc.array(fc.nat(99), { minLength: 1, maxLength: 17 }),
      async (salt, other, layout) => {
        fc.pre(salt !== other);
        const scope = { room: 'r', start, epoch: 1, seat: 0 };
        const commitment = {
          kind: 'FLEET_COMMIT' as const,
          ...scope,
          commitment: await fleetCommitment(sha256, start, 0, layout, salt),
        };
        const reveal = {
          kind: 'FLEET_REVEAL' as const,
          ...scope,
          salt,
          layout,
        };
        const verify = (change: object) =>
          verifyFleetOpening(sha256, commitment, { ...reveal, ...change });
        expect(await verify({})).toBe(true);
        expect(await verify({ salt: other })).toBe(false);
        expect(await verify({ layout: [...layout, 1] })).toBe(false);
        expect(await verify({ seat: 1 })).toBe(false);
        expect(await verify({ room: 'x' })).toBe(false);
      },
    ),
    settings,
  );
});
