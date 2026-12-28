import { expect, test } from 'vitest';
import {
  bodyHash,
  prepareAuthorityEntry,
  signBody,
  signingIntents,
} from '@masa/protocol';
import type { Body, Message, Signed, WireMessage } from '@masa/protocol';
import { match, Model, seatPort } from './epoch-harness.test-helper';
import { sha256 } from './test-support.test-helper';

/**
 * Safety tests alone would also pass if everybody simply stopped. Here all seats are honest, lose
 * events, blink and restart at random, and lose members until two are left. A seat sends only what
 * its own durable state holds, and builds certificates only from signatures it stored. The room
 * service opens each removal window once and learns new epochs only from the seats' stored proof.
 * Written after the campaign of the second P-02 review.
 */
const matches = await Promise.all([3, 4, 5].map((size) => match(size)));
type Crash = 'none' | 'before-store' | 'before-sign';

function generator(seed: number): () => number {
  let state = (seed * 0x9e3779b1) >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 2 ** 32;
  };
}

/** The authority offers a move, signed by `actor` if there is one. */
async function act(game: Model, seat: number, actor: number, crash: Crash) {
  const state = game.states[seat]!;
  const plain = game.body(state.head, state.epochs.at(-1)!.number, seat, null);
  const { room, start, epoch, revision, previous, at } = plain;
  const action = await signBody(seatPort(actor), {
    kind: 'ACTION',
    room,
    start,
    epoch,
    revision,
    previous,
    seat: actor,
    actionId: revision,
    payload: { at },
  });
  const input = await bodyHash(sha256, action.body);
  // Some entries, such as a skipped turn, belong to no player.
  const draft =
    at % 4 === 0
      ? await prepareAuthorityEntry(sha256, plain)
      : await prepareAuthorityEntry(sha256, { ...plain, actor, input }, action);
  await game.handle(seat, { kind: 'offer', draft }, crash);
}

async function resendable(game: Model, seat: number): Promise<WireMessage[]> {
  const state = game.states[seat]!;
  const messages: WireMessage[] = [...state.votes];
  if (state.headProof) messages.push(state.headProof);
  if (state.recovery) messages.push(state.recovery.message);
  for (const { signed, action } of state.seen)
    messages.push({ kind: 'PROPOSAL', entry: signed, action });
  for (const body of signingIntents(state)) {
    const signed = await signBody(seatPort(seat), body);
    if (body.kind === 'ENTRY')
      messages.push({
        kind: 'PROPOSAL',
        entry: signed as Signed<Body<'ENTRY'>>,
        action: state.localVote!.action,
      });
    else if (body.kind === 'VOTE') messages.push(signed as WireMessage);
  }
  return messages;
}

function voteCertificate(
  game: Model,
  seat: number,
): Message<'VOTE_CERTIFICATE'> | null {
  const { room, start, epochs, seen, votes } = game.states[seat]!;
  const { members, number } = epochs.at(-1)!;
  for (const { tip } of seen) {
    const signatures = members.flatMap((member) => {
      const vote = votes.find(
        ({ body }) => body.seat === member && body.tip.hash === tip.hash,
      );
      return vote ? [{ seat: member, sig: vote.sig }] : [];
    });
    if (signatures.length === members.length)
      return {
        kind: 'VOTE_CERTIFICATE',
        room,
        start,
        epoch: number,
        tip,
        signatures,
      };
  }
  return null;
}

async function baseCertificate(
  game: Model,
  members: readonly number[],
): Promise<Message<'BASE_CERTIFICATE'> | null> {
  const bodies = members.flatMap((seat) => game.states[seat]!.localBase ?? []);
  const first = bodies[0];
  if (
    !first ||
    bodies.length < members.length ||
    bodies.some(({ tip }) => tip.hash !== first.tip.hash)
  )
    return null;
  const { room, start, epoch, grant, tip } = first;
  const signatures = await Promise.all(
    bodies.map(async (body) => ({
      seat: body.seat,
      sig: (await signBody(seatPort(body.seat), body)).sig,
    })),
  );
  return {
    kind: 'BASE_CERTIFICATE',
    room,
    start,
    epoch,
    grant,
    tip,
    signatures,
  };
}

async function run(
  seed: number,
): Promise<{ changes: number; returns: number }> {
  const random = generator(seed);
  const below = (limit: number) => Math.floor(random() * limit);
  const pick = <T>(items: readonly T[]) => items[below(items.length)]!;
  const size = 3 + below(3);
  const { trust, start } = matches[size - 3]!;
  const game = new Model(trust, start, size, null, 'none');
  const crash = (): Crash =>
    random() < 0.75 ? 'none' : random() < 0.5 ? 'before-store' : 'before-sign';
  const tally = { changes: 0, returns: 0 };
  let members = game.states.map((_, seat) => seat);
  const every = (test: (state: Model['states'][number]) => boolean) =>
    members.every((seat) => test(game.states[seat]!));

  /** Repeats lossy rounds until `done`. A fair network needs only a bounded number of them. */
  async function until(
    label: string,
    done: () => boolean,
    step: (seat: number) => Promise<void>,
  ) {
    for (let round = 0; round < 80; round++) {
      if (done()) return;
      for (const seat of members.toSorted(() => random() - 0.5))
        if (random() < 0.8) await step(seat);
    }
    if (done()) return;
    const phases = game.states.map(
      ({ seat, phase, endReason, epochs, head, absent }) =>
        [seat, phase, endReason, epochs.length, head.revision, absent].join(
          '/',
        ),
    );
    throw new Error('stuck: ' + label + ' ' + phases.join(' '));
  }
  async function sync(seat: number, share: number) {
    await game.flush(seat);
    for (const peer of members)
      for (const message of await resendable(game, peer))
        if (random() < share) await game.deliver(seat, message, crash());
    const certificate = voteCertificate(game, seat);
    if (certificate && random() < share)
      await game.deliver(seat, certificate, crash());
  }
  async function play(seat: number, share: number) {
    const epoch = game.states[seat]!.epochs.at(-1)!;
    if (seat === epoch.authority)
      await act(game, seat, pick(epoch.members), crash());
    await sync(seat, share);
  }
  async function advance(moves: number) {
    const revisions = members.map((seat) => game.states[seat]!.head.revision);
    const goal = Math.max(...revisions) + moves;
    await until(
      'commit',
      () => every(({ head }) => head.revision >= goal),
      (seat) => play(seat, 0.8),
    );
  }
  /** Stops at any point of a move, so that seats disagree about its state. */
  async function interrupt() {
    for (let step = below(3 * size); step > 0; step--)
      await play(pick(members), 0.5);
  }
  async function blink(seat: number, away: number) {
    if (seat === away) return;
    await game.handle(seat, { kind: 'pause', absent: away });
    await game.handle(seat, { kind: 'reconnect', seat: away });
  }

  for (;;) {
    await advance(1 + below(2));
    if (random() < 0.5) {
      await interrupt();
      const gone = members.filter(() => random() < 0.5);
      for (const seat of members)
        for (const absent of gone)
          if (absent !== seat)
            await game.handle(seat, { kind: 'pause', absent });
      await until(
        'return',
        () => every(({ phase }) => phase === 'playing'),
        async (seat) => {
          for (const back of gone)
            await game.handle(seat, { kind: 'reconnect', seat: back }, crash());
          await sync(seat, 0.5);
        },
      );
      await advance(1);
      tally.returns++;
    }
    if (members.length === 2) return tally;

    await interrupt();
    // Rare by chance, so provoked: the authority stores a move and restarts before it signs.
    const { authority } = game.states[members[0]!]!.epochs.at(-1)!;
    if (random() < 0.3)
      await act(game, authority, pick(members), 'before-sign');

    // The service catches up on the current epoch from any one seat that stayed.
    const loser = pick(members);
    members = members.filter((seat) => seat !== loser);
    const proof = game.states[pick(members)]!.openingProof;
    if (proof) await upload(proof);
    const visitor = pick(members);
    for (const seat of members) {
      if (random() < 0.7)
        await game.handle(seat, { kind: 'pause', absent: loser });
      await game.handle(seat, { kind: 'removal-window', seat: loser });
      if (random() < 0.3) await blink(seat, visitor);
    }
    await until(
      'consent',
      () => every(({ consent }) => consent !== null),
      async (seat) => {
        if (random() < 0.5) await sync(seat, 0.5);
        await game.handle(seat, { kind: 'consent' }, crash());
      },
    );
    for (const seat of members) await game.flush(seat);
    await game.grant();
    const grant = game.grants.at(-1)!;
    const { epoch } = grant.grant.body;
    await until(
      'new epoch',
      () =>
        every(
          ({ epochs, phase }) => epochs.length === epoch && phase === 'playing',
        ),
      async (seat) => {
        if (random() < 0.5) await game.deliver(seat, grant, crash());
        await sync(seat, 0.7);
        if (random() < 0.2) await blink(seat, visitor);
        await game.handle(seat, { kind: 'choose-base' }, crash());
        const opening = await baseCertificate(game, members);
        if (opening && random() < 0.5)
          await game.deliver(seat, opening, crash());
      },
    );
    tally.changes++;

    // The removed seat comes back to watch, with the whole log of one member and the service.
    await game.deliver(loser, grant);
    for (const { signed, action, proof } of game.states[visitor]!.history) {
      await game.deliver(loser, { kind: 'PROPOSAL', entry: signed, action });
      await game.deliver(loser, proof);
    }
    await game.deliver(loser, game.states[visitor]!.openingProof!);
    if (game.states[loser]!.phase !== 'removed')
      throw new Error('stuck: removed seat cannot watch');
  }

  async function upload(proof: Message<'BASE_CERTIFICATE'>) {
    const { room, start, epoch, grant, tip } = proof;
    for (const { seat } of proof.signatures)
      await game.publish(
        seat,
        { kind: 'BASE', room, start, epoch, seat, grant, tip },
        true,
      );
  }
}

test('honest seats always get through losses, blinks, restarts and lost messages', async () => {
  const runs = Number(process.env.LIVENESS_RUNS ?? 120);
  const first = Number(process.env.LIVENESS_SEED ?? 1);
  const failures: string[] = [];
  let changes = 0;
  let returns = 0;
  for (let seed = first; seed < first + runs; seed++)
    try {
      const tally = await run(seed);
      changes += tally.changes;
      returns += tally.returns;
    } catch (error) {
      failures.push('seed ' + seed + ': ' + (error as Error).message);
      if (failures.length > 4) break;
    }
  expect(failures).toEqual([]);
  expect(changes).toBeGreaterThan(runs);
  expect(returns).toBeGreaterThan(runs / 2);
}, 300_000);
