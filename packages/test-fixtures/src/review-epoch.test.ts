import { expect, test } from 'vitest';
import { encodeWire, signingIntents } from '@masa/protocol';
import type { Body } from '@masa/protocol';
import { match, Model } from './epoch-harness.test-helper';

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

const window = { kind: 'removal-window' } as const;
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
    for (const event of [pause(removed), window, consent])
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
defect(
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
defect(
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
defect(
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
defect(
  'a seat that committed a move can still prove it after a reload',
  async () => {
    const game = await model(3);
    await game.offer(0, 0, 'none');
    const { message } = game.proposals.at(-1)!;
    for (const seat of [0, 1, 2]) await game.deliver(seat, message);
    const certificate = game.voteCertificates().at(-1)!;
    // The host stores the final move and reloads before anyone else gets the certificate.
    await game.deliver(0, certificate, 'before-sign');
    expect(game.states[0]!.result).toEqual({ winner: 0 });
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
defect(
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

// M2
defect(
  'a return that the room service ordered before a consent lets the match resume',
  async () => {
    const game = await model(3);
    for (const event of [pause(0), window, consent])
      await game.handle(1, event);
    await game.handle(2, pause(0));
    for (const seat of [1, 2])
      await game.handle(seat, { kind: 'reconnect', seat: 0 });
    await game.offer(0, null, 'none');
    for (const seat of [0, 1, 2])
      await game.deliver(seat, game.proposals.at(-1)!.message);
    return game;
  },
  (game) => expect(game.voteCertificates()).toHaveLength(1),
);

// M3
defect(
  'a host cannot get votes for a guest move that carries no guest signature',
  async () => {
    const votes: boolean[] = [];
    for (const information of ['open', 'hidden'] as const) {
      const game = await model(3, information);
      const root = { revision: 0, hash: game.start.id };
      const body: Body<'ENTRY'> = {
        ...game.body(root, 1, 0, null),
        // Open: declared as having no input. Hidden: a made-up digest instead of a signed ACTION.
        input: information === 'open' ? null : game.start.id,
      };
      await game.publish(0, body, false);
      // The adapter found the event legal. It has no signature to look at.
      await game.deliver(1, game.proposals.at(-1)!.message);
      votes.push(game.states[1]!.localVote !== null);
    }
    return votes;
  },
  (votes) => expect(votes).toEqual([false, false]),
);

// M4
defect(
  'the durable state of a long match does not grow with every move',
  async () => {
    const game = await model(3);
    const sizes: number[] = [];
    for (let move = 1; move <= 60; move++) {
      await commitMove(game, 0, [0, 1, 2]);
      if (move === 10 || move === 60)
        sizes.push(JSON.stringify(game.states[1]).length);
    }
    return sizes;
  },
  ([early, late]) => expect(late).toBeLessThan(early! * 2),
);

// L1
defect(
  'a removed seat that timed out can still learn the proven result',
  async () => {
    const game = await model(3);
    await game.offer(0, 1, 'none');
    const { message } = game.proposals.at(-1)!;
    for (const seat of [1, 2]) await game.deliver(seat, message);
    await grantRemoval(game, 0, [1, 2]);
    for (const seat of [1, 2]) await game.handle(seat, chooseBase);
    for (const seat of [1, 2]) await game.deliver(seat, game.openings[0]!);
    expect(game.states[1]!.result).toEqual({ winner: 1 });
    await game.deliver(0, message);
    await game.handle(0, { kind: 'stop', reason: 'timeout' });
    await game.deliver(0, game.grants[0]!);
    await game.deliver(0, game.openings[0]!);
    return game.states[0]!;
  },
  (state) => expect(state.result).toEqual({ winner: 1 }),
);

test('sound: one made-up consent tip only stalls, it never moves the base', async () => {
  const game = await model(4);
  await commitMove(game, 0, [0, 1, 2, 3]);
  for (const seat of [1, 2])
    for (const event of [pause(0), window, consent])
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
