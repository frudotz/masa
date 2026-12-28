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
import {
  match,
  Model,
  roomPort,
  verifiedFrom,
} from './epoch-harness.test-helper';
import { wireExamples } from './index';
import { sha256 } from './test-support.test-helper';

/** Regression for a finding of the P-02 review (`docs/research/P-02-review.md`). */
function fixed<T>(
  name: string,
  arrange: () => Promise<T>,
  desired: (facts: T) => void,
): void {
  test(name, async () => desired(await arrange()));
}

// M5
fixed(
  'the authority cannot swap an answered commitment because a guest left',
  async () => {
    const { trust, start: opened } = await match(3);
    const start = opened.id;
    let round: DiceRound = diceRound({
      room: 'room',
      start,
      epoch: 1,
      roll: 1,
      authority: 0,
      roller: 1,
      members: [0, 1, 2],
    });
    const apply = async (
      body: Body<'DICE_COMMIT' | 'DICE_NONCE' | 'DICE_REVEAL'>,
    ) => {
      const packet = await verifiedFrom(trust, body.seat, body);
      const next = await applyDice(sha256, round, packet, true, 6);
      if (!next) return false;
      round = next;
      return true;
    };
    const commit = async (secret: string, epoch: number) => {
      const commitment = await diceCommitment(sha256, start, 1, secret);
      const scope = { room: 'room', start, epoch, roll: 1, attempt: epoch };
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
    const swapped = await apply({ kind: 'DICE_COMMIT', ...second, seat: 0 });
    // The first secret still opens the same roll in the new epoch.
    const opened2 = await apply({
      kind: 'DICE_REVEAL',
      ...first,
      epoch: 2,
      seat: 0,
      secret: '1'.repeat(64),
    });
    return { swapped, opened: opened2 };
  },
  (facts) => expect(facts).toEqual({ swapped: false, opened: true }),
);

// M6
fixed(
  'a full proposal in a four-seat match fits one relay broadcast',
  async () => {
    const examples = await wireExamples(sha256);
    const proposal = examples.PROPOSAL as Message<'PROPOSAL'>;
    const votes = examples.VOTE_CERTIFICATE as Message<'VOTE_CERTIFICATE'>;
    const signatures = [0, 1, 2, 3].map((seat) => ({
      seat,
      sig: 'ab'.repeat(64),
    }));
    const sizes = [proposal, { ...votes, signatures }].map(
      (message) => encodeWire(message).length,
    );
    console.log('proposal and certificate bytes', sizes);
    return Math.max(...sizes);
  },
  (bytes) => expect(bytes).toBeLessThanOrEqual(relayPayloadLimit(3)),
);

// M7
fixed(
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
fixed(
  'the START of an earlier match in the room is refused after a reload',
  async () => {
    const { trust, start } = await match(3);
    // A client that reloads during the rematch knows the room and its key, but has no START yet.
    const { room, roomKey } = trust;
    const fresh = { room, roomKey, match: 'rematch' };
    return authenticate(encodeWire(start.message), roomPort, fresh);
  },
  (accepted) => expect(accepted).toBeNull(),
);

// L2
fixed(
  'a copied Verified type opens nothing',
  async () => {
    const { trust, start } = await match(3);
    const game = new Model(trust, start, 3, null, 'none');
    await game.offer(0, null, 'none');
    const forged = game.proposals[0]!.message;
    // Compiles without a cast on the brand: a spread copies it.
    const packet: Verified = { ...start, message: forged };
    await game.handle(1, { kind: 'receive', packet, gameChecked: true });
    return game.states[1]!;
  },
  (state) => expect(state).toMatchObject({ localVote: null, seen: [] }),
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

  for (const seat of [1, 2, 3]) {
    await check(seat, full);
    await game.handle(seat, { kind: 'pause', absent: 0 });
    await game.handle(seat, { kind: 'removal-window', seat: 0 });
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
