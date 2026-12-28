import { expect, test } from 'vitest';
import {
  authenticate,
  bodyHash,
  encodeWire,
  prepareAuthorityEntry,
  signBody,
  signingIntents,
  transitionEpoch,
} from '@masa/protocol';
import type { WireMessage } from '@masa/protocol';
import { sha256 } from './test-support.test-helper';
import {
  match,
  Model,
  seatPort,
  verifiedFrom,
} from './epoch-harness.test-helper';

/** Regression for a finding of the P-02 review (`docs/research/P-02-review.md`). */
function fixed<T>(
  name: string,
  arrange: () => Promise<T>,
  desired: (facts: T) => void,
): void {
  test(name, async () => desired(await arrange()));
}

const window = (seat: number) => ({ kind: 'removal-window', seat }) as const;
const consent = { kind: 'consent' } as const;
const pause = (absent: number) => ({ kind: 'pause', absent }) as const;
const chooseBase = { kind: 'choose-base' } as const;

async function model(size: number, information: 'open' | 'hidden' = 'open') {
  const { trust, start } = await match(size, information);
  return new Model(trust, start, size, null, 'none');
}

/** The current host plays one move and the given seats see it through. */
async function commitMove(
  game: Model,
  host: number,
  seats: number[],
  winner: number | null = null,
) {
  await game.offer(host, winner, 'none');
  const { message } = game.proposals.at(-1)!;
  for (const seat of seats) await game.deliver(seat, message);
  const certificate = game.voteCertificates().at(-1)!;
  for (const seat of seats) await game.deliver(seat, certificate);
  return { message, certificate };
}

async function grantRemoval(game: Model, removed: number, seats: number[]) {
  for (const seat of seats)
    for (const event of [pause(removed), window(removed), consent])
      await game.handle(seat, event);
  await game.grant();
  for (const seat of seats) await game.deliver(seat, game.grants.at(-1)!);
}

async function changeMembers(game: Model, removed: number, seats: number[]) {
  await grantRemoval(game, removed, seats);
  for (const seat of seats) await game.handle(seat, chooseBase);
  for (const seat of seats) await game.deliver(seat, game.openings.at(-1)!);
}

// H1
fixed(
  'two players who blink during an ordinary pause do not end the match',
  async () => {
    const game = await model(3, 'hidden');
    // The dealer loses its own network for a moment, so both guests look absent, then both return.
    await game.handle(0, pause(1));
    await game.handle(0, pause(2));
    await game.handle(0, { kind: 'reconnect', seat: 1 });
    await game.handle(0, { kind: 'reconnect', seat: 2 });
    return game.states[0]!;
  },
  (state) => expect(state).toMatchObject({ phase: 'playing', endReason: null }),
);

// H2
fixed(
  'the seat being removed cannot end the recovery by dropping again',
  async () => {
    const game = await model(4);
    await grantRemoval(game, 3, [0, 1, 2]);
    expect(game.states[1]!.phase).toBe('recovering');
    await game.handle(1, pause(3));
    return game.states[1]!;
  },
  (state) =>
    expect(state).toMatchObject({ phase: 'recovering', endReason: null }),
);

// H3
fixed(
  'a host draft stored but not yet signed does not block recovery from a lost guest',
  async () => {
    const game = await model(4);
    // Everybody is honest. The host reloads between store and signature, then guest 3 leaves.
    await game.offer(0, null, 'before-sign');
    await grantRemoval(game, 3, [0, 1, 2]);
    for (let round = 0; round < 3; round++)
      for (const seat of [0, 1, 2]) {
        await game.flush(seat);
        for (const { message } of game.entries.values())
          await game.deliver(seat, message);
        await game.handle(seat, chooseBase);
      }
    return game;
  },
  (game) => {
    // The host consented to a tip whose ENTRY it never releases, so nobody can check that tip.
    expect(game.entries.size, 'ENTRY behind the consented tip').toBe(1);
    expect(game.openings).toHaveLength(1);
  },
);

// H4
fixed(
  'a seat that committed a move can still prove it after a reload',
  async () => {
    const game = await model(3);
    await game.offer(0, 0, 'none');
    const { message } = game.proposals.at(-1)!;
    for (const seat of [0, 1, 2]) await game.deliver(seat, message);
    const certificate = game.voteCertificates().at(-1)!;
    // The host stores the final move and reloads before anyone else gets the certificate.
    await game.deliver(0, certificate, 'before-sign');
    expect(game.states[0]!.result).toEqual({ winners: [0] });
    expect(game.states[1]!.result).toBeNull();
    const voters = game.states.flatMap((state, seat) =>
      signingIntents(state).some(({ kind }) => kind === 'VOTE') ? [seat] : [],
    );
    return { voters, durable: JSON.stringify(game.states[0]), certificate };
  },
  ({ voters, durable, certificate }) => {
    const stored = certificate.signatures.every(({ sig }) =>
      durable.includes(sig),
    );
    expect(stored || voters.length === 3, 'votes from ' + voters.join()).toBe(
      true,
    );
  },
);

// M1
fixed(
  'a removed host cannot end the match that goes on without it',
  async () => {
    const game = await model(4);
    await commitMove(game, 0, [0, 1, 2, 3]);
    await changeMembers(game, 0, [1, 2, 3]);
    await commitMove(game, 1, [1, 2, 3]);
    expect(game.states[1]).toMatchObject({
      phase: 'playing',
      head: { revision: 2 },
    });
    const root = { revision: 0, hash: game.start.id };
    const second = game.body(root, 1, 0, null);
    await game.publish(0, second, false);
    await game.deliver(1, [...game.entries.values()].at(-1)!.message);
    return game.states[1]!;
  },
  (state) => expect(state).toMatchObject({ phase: 'playing', endReason: null }),
);

// M2 is an ordering rule for the room service: see P-03 in docs/backlog/phase-1.md.

// M3
fixed(
  'a host cannot get votes for a guest move that carries no guest signature',
  async () => {
    const votes: boolean[] = [];
    for (const information of ['open', 'hidden'] as const) {
      const game = await model(3, information);
      const root = { revision: 0, hash: game.start.id };
      for (const claim of [
        { actor: 1, input: game.start.id },
        { actor: 1, input: null },
        { actor: null, input: game.start.id },
      ]) {
        const entry = await signBody(seatPort(0), {
          ...game.body(root, 1, 0, null),
          ...claim,
        });
        // A proposal without the player's ACTION does not even authenticate.
        const proposed = await authenticate(
          encodeWire({ kind: 'PROPOSAL', entry, action: null }),
          seatPort(1),
          game.trust,
        );
        if (proposed) votes.push(true);
      }
      // In recovery a bare ENTRY that names a player is no evidence for the move.
      const packet = await verifiedFrom(game.trust, 0, {
        ...game.body(root, 1, 0, null),
        actor: 1,
        input: game.start.id,
      });
      await game.handle(2, { kind: 'receive', packet, gameChecked: true });
      if (game.states[2]!.seen.some(({ checked }) => checked)) votes.push(true);
    }
    return votes;
  },
  (votes) => expect(votes).toEqual([]),
);

// M4
fixed(
  'the record that is rewritten on every step does not grow with the match',
  async () => {
    const game = await model(3);
    const sizes: number[] = [];
    for (let move = 1; move <= 60; move++) {
      await commitMove(game, 0, [0, 1, 2]);
      if (move === 10 || move === 60)
        sizes.push(JSON.stringify({ ...game.states[1], history: [] }).length);
    }
    return sizes;
  },
  ([early, late]) => expect(late).toBeLessThan(early! + 50),
);

// L1
fixed(
  'a removed seat that timed out can still learn the proven result',
  async () => {
    const game = await model(3);
    await game.offer(0, 1, 'none');
    const { message } = game.proposals.at(-1)!;
    for (const seat of [1, 2]) await game.deliver(seat, message);
    await grantRemoval(game, 0, [1, 2]);
    for (const seat of [1, 2]) await game.handle(seat, chooseBase);
    for (const seat of [1, 2]) await game.deliver(seat, game.openings[0]!);
    expect(game.states[1]!.result).toEqual({ winners: [1] });
    await game.deliver(0, message);
    await game.handle(0, { kind: 'stop', reason: 'timeout' });
    await game.deliver(0, game.grants[0]!);
    await game.deliver(0, game.openings[0]!);
    return game.states[0]!;
  },
  (state) => expect(state.result).toEqual({ winners: [1] }),
);

test('sound: one made-up consent tip only stalls, it never moves the base', async () => {
  const game = await model(4);
  await commitMove(game, 0, [0, 1, 2, 3]);
  for (const seat of [1, 2])
    for (const event of [pause(0), window(0), consent])
      await game.handle(seat, event);
  const body = game.states[1]!.consent!;
  await game.publish(
    3,
    { ...body, seat: 3, tip: { revision: 2, hash: game.start.id } },
    false,
  );
  await game.grant();
  for (const seat of [1, 2]) {
    await game.deliver(seat, game.grants[0]!);
    await game.handle(seat, chooseBase);
    expect(game.states[seat]).toMatchObject({
      phase: 'recovering',
      localBase: null,
      endReason: null,
    });
  }
  expect(encodeWire(game.grants[0]!).length).toBeGreaterThan(0);
});

// Findings of the second review, on the fixes for the first.
test('a copied draft with another body is refused', async () => {
  const game = await model(3);
  const root = { revision: 0, hash: game.start.id };
  const draft = await prepareAuthorityEntry(
    sha256,
    game.body(root, 1, 0, null),
  );
  const forged = { ...draft, body: game.body(root, 1, 0, 0) };
  const offer = (item: typeof draft) =>
    transitionEpoch(game.states[0]!, { kind: 'offer', draft: item }).kind;
  expect([offer(forged), offer(draft)]).toEqual(['none', 'store']);
});

test('an entry with an input but no player never becomes the base', async () => {
  const game = await model(3);
  const root = { revision: 0, hash: game.start.id };
  const body = { ...game.body(root, 1, 0, 0), input: game.start.id };
  await game.publish(0, body, false);
  for (const event of [pause(2), window(2), consent])
    await game.handle(1, event);
  const tip = { revision: 1, hash: await bodyHash(sha256, body) };
  await game.publish(0, { ...game.states[1]!.consent!, seat: 0, tip }, false);
  await game.grant();
  await game.deliver(1, game.grants[0]!);
  await game.deliver(1, game.proposals[0]!.message.entry);
  await game.handle(1, chooseBase);
  expect(game.states[1]).toMatchObject({ localBase: null, history: [] });
});

test('a removed seat catches up from what the others store', async () => {
  const game = await model(3);
  // Seat 2 votes for the first move but never sees its certificate. The second one wins.
  await game.offer(0, null, 'none');
  for (const seat of [0, 1, 2])
    await game.deliver(seat, game.proposals[0]!.message);
  for (const seat of [0, 1])
    await game.deliver(seat, game.voteCertificates()[0]!);
  await game.offer(0, 0, 'none');
  for (const seat of [0, 1])
    await game.deliver(seat, game.proposals[1]!.message);
  await changeMembers(game, 2, [0, 1]);
  const rows: WireMessage[] = game.states[1]!.history.flatMap(
    ({ signed, action, proof }) => [
      { kind: 'PROPOSAL' as const, entry: signed, action },
      proof,
    ],
  );
  for (const message of [game.grants[0]!, ...rows])
    await game.deliver(2, message);
  expect(game.states[2]).toMatchObject({
    phase: 'removed',
    result: { winners: [0] },
  });
});

test('a removed host cannot stop a seat that already signed the base', async () => {
  const game = await model(4);
  await grantRemoval(game, 0, [1, 2, 3]);
  for (const seat of [1, 2, 3]) await game.handle(seat, chooseBase);
  const root = { revision: 0, hash: game.start.id };
  for (let entry = 0; entry < 2; entry++)
    await game.publish(0, game.body(root, 1, 0, null), false);
  for (const { message } of game.entries.values())
    await game.deliver(2, message);
  await game.deliver(2, game.openings[0]!);
  expect(game.states[2]).toMatchObject({ phase: 'playing', endReason: null });
  expect(game.states[2]!.clash).toHaveLength(2);
});

test('the proof of the open epoch survives later moves', async () => {
  const game = await model(4);
  await changeMembers(game, 3, [0, 1, 2]);
  await commitMove(game, 0, [0, 1, 2]);
  expect(game.states[1]!.head.revision).toBe(1);
  expect(game.states[1]!.openingProof).toEqual(game.openings[0]);
});
