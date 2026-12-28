import { expect, test } from 'vitest';
import {
  applyDice,
  authenticate,
  diceCommitment,
  diceRound,
  encodeWire,
  isSignedBody,
  relayPayloadLimit,
  retryDice,
  signBody,
  signingIntents,
} from '@masa/protocol';
import type {
  Body,
  DiceRound,
  Message,
  Verified,
  WireMessage,
} from '@masa/protocol';
import { match, Model, roomPort, seatPort } from './epoch-harness.test-helper';
import { wireExamples } from './index';
import { sha256 } from './test-support.test-helper';

/**
 * A finding of the P-02 review. `arrange` must succeed. `desired` states the behaviour the review asks
 * for and must fail today, so the suite stays green and turns red once the defect is fixed; then
 * replace `defect` by a plain test. Set REVIEW_RAW=1 to see every proof fail with its own message.
 */
function defect<T>(
  name: string,
  arrange: () => Promise<T>,
  desired: (facts: T) => void,
): void {
  test(name, async () => {
    const facts = await arrange();
    if (process.env.REVIEW_RAW) desired(facts);
    else
      expect(() => desired(facts), 'the defect no longer reproduces').toThrow();
  });
}

// M5
defect(
  'the authority cannot swap an answered commitment because a guest left',
  async () => {
    const start = 'masa-json-i1-sha256-v1:' + '1'.repeat(64);
    let round: DiceRound = diceRound({
      room: 'r',
      start,
      epoch: 1,
      roll: 1,
      authority: 0,
      roller: 1,
      members: [0, 1, 2],
    });
    const apply = async (body: Body) => {
      const packet = { message: { body, sig: '' }, id: '' };
      const next = await applyDice(
        sha256,
        round,
        packet as unknown as Verified,
        true,
        6,
      );
      if (!next) return false;
      round = next;
      return true;
    };
    const commit = async (secret: string, epoch: number) => {
      const commitment = await diceCommitment(sha256, start, 1, secret);
      const scope = { room: 'r', start, epoch, roll: 1, attempt: epoch };
      return { ...scope, commitment };
    };
    const first = await commit('1'.repeat(64), 1);
    await apply({ kind: 'DICE_COMMIT', ...first, seat: 0 });
    await apply({
      kind: 'DICE_NONCE',
      ...first,
      seat: 1,
      nonce: '3'.repeat(64),
    });
    if (round.nonce === null) throw new Error('Expected an answered roll');
    // Seat 0 can compute this roll now. It stays, seat 1 stays, seat 2 leaves, and it did not open.
    round = retryDice(round, { epoch: 2, authority: 0, members: [0, 1] });
    const second = await commit('2'.repeat(64), 2);
    return apply({ kind: 'DICE_COMMIT', ...second, seat: 0 });
  },
  (swapped) => expect(swapped).toBe(false),
);

// M6
defect(
  'a full proposal in a four-seat match fits one relay broadcast',
  async () => {
    const examples = await wireExamples(sha256);
    const proposal = examples.PROPOSAL as Message<'PROPOSAL'>;
    const prior = examples.VOTE_CERTIFICATE as Message<'VOTE_CERTIFICATE'>;
    const signatures = [0, 1, 2, 3].map((seat) => ({
      seat,
      sig: 'ab'.repeat(64),
    }));
    return encodeWire({ ...proposal, prior: { ...prior, signatures } }).length;
  },
  (bytes) => expect(bytes).toBeLessThanOrEqual(relayPayloadLimit(3)),
);

// M7
defect(
  'a drawn chess or checkers match has a signed result',
  async () => {
    const examples = await wireExamples(sha256);
    const entry = (examples.ENTRY as { body: Body<'ENTRY'> }).body;
    return [{ winner: null }, { draw: true }, { winners: [0, 1] }].some(
      (result) => isSignedBody({ ...entry, result }),
    );
  },
  (accepted) => expect(accepted).toBe(true),
);

// M8
defect(
  'the START of an earlier match in the room is refused after a reload',
  async () => {
    const { trust, start } = await match(3);
    // A client that reloads during the rematch knows the room and its key, but has no START yet.
    const fresh = { room: trust.room, roomKey: trust.roomKey };
    return authenticate(encodeWire(start.message), roomPort, fresh);
  },
  (accepted) => expect(accepted).toBeNull(),
);

// L2
defect(
  'the Verified type cannot be put on another message',
  async () => {
    const { start } = await match(3);
    const forged = { kind: 'SYNC', room: 'x' } as unknown as WireMessage;
    // Compiles without a cast on the brand: a spread copies it.
    const packet: Verified = { ...start, message: forged };
    return packet;
  },
  (packet) => expect(packet.message).not.toMatchObject({ room: 'x' }),
);

test('sound: incomplete certificates, bad proofs and rival grants change nothing', async () => {
  const { trust, start } = await match(4);
  const game = new Model(trust, start, 4, null, 'none');
  await game.offer(0, null, 'none');
  const { message } = game.proposals[0]!;
  const check = async (seat: number, packet: WireMessage, checked = true) => {
    const verified = await authenticate(encodeWire(packet), roomPort, trust);
    if (!verified) throw new Error('Expected authentic input');
    await game.handle(seat, {
      kind: 'receive',
      packet: verified,
      gameChecked: checked,
    });
  };
  await check(1, message, false);
  expect(signingIntents(game.states[1]!)).toEqual([]);
  for (const seat of [0, 1, 2, 3]) await check(seat, message);
  const full = game.voteCertificates()[0]!;
  await check(1, { ...full, signatures: full.signatures.slice(0, 3) });
  expect(game.states[1]!.history).toHaveLength(0);
  await check(1, full);
  expect(game.states[1]!.history).toHaveLength(1);

  // A proposal whose prior proof is still START, although revision 1 is committed.
  const next = game.body(full.tip, 1, 0, null);
  const entry = await signBody(seatPort(0), next);
  await check(1, { ...message, entry });
  expect(signingIntents(game.states[1]!)).toEqual([]);

  for (const seat of [1, 2, 3]) {
    await check(seat, full);
    await game.handle(seat, { kind: 'pause', absent: 0 });
    await game.handle(seat, { kind: 'removal-window' });
    await game.handle(seat, { kind: 'consent' });
  }
  await game.grant();
  const grant = game.grants[0]!;
  for (const seat of [1, 2, 3]) {
    await check(seat, grant);
    await game.handle(seat, { kind: 'choose-base' });
  }
  const opening = game.openings[0]!;
  await check(1, { ...opening, signatures: opening.signatures.slice(0, 2) });
  expect(game.states[1]!.phase).toBe('recovering');
  await check(1, opening);
  expect(game.states[1]!.phase).toBe('playing');
  const rival = await signBody(roomPort, {
    ...grant.grant.body,
    authority: 2,
  });
  await check(1, { ...grant, grant: rival });
  expect(game.states[1]!.epochs).toHaveLength(2);
  expect(game.states[1]!.endReason).toBe('conflicting-grant');
});
