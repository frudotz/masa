import { expect, test } from 'vitest';
import type { WireMessage } from '@masa/protocol';
import { match, Model } from './epoch-harness.test-helper';

/**
 * Safety tests alone would also pass if everybody simply stopped. Here all seats are honest, lose
 * events and restart at random, and lose members until two are left. Between seats nothing is
 * resent from a message pool: each seat can only send what its own durable state still holds.
 */
const matches = await Promise.all([3, 4, 5].map((size) => match(size)));

function generator(seed: number): () => number {
  let state = (seed * 0x9e3779b1) >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 2 ** 32;
  };
}

/** Everything a restarted seat can send again, apart from what `flush` signs. */
function resendable(game: Model, seat: number): WireMessage[] {
  const state = game.states[seat]!;
  const messages: WireMessage[] = [];
  if (state.headProof) messages.push(state.headProof);
  if (state.recovery) messages.push(state.recovery.message);
  for (const { signed, action } of state.seen)
    messages.push({ kind: 'PROPOSAL', entry: signed, action });
  const vote = state.localVote;
  const own = vote?.authorityDraft && game.entries.get(vote.tip.hash);
  if (own)
    messages.push({
      kind: 'PROPOSAL',
      entry: own.message,
      action: vote.action,
    });
  return messages;
}

const flushes = 60;

async function run(seed: number): Promise<number> {
  const random = generator(seed);
  const below = (limit: number) => Math.floor(random() * limit);
  const size = 3 + below(3);
  const { trust, start } = matches[size - 3]!;
  const game = new Model(trust, start, size, null, 'none');
  const crash = () =>
    random() < 0.75 ? 'none' : random() < 0.5 ? 'before-store' : 'before-sign';
  let members = game.states.map((_, seat) => seat);

  /** Repeats lossy rounds until `done`. A fair network needs only a bounded number of them. */
  async function until(
    label: string,
    done: () => boolean,
    step: (seat: number) => Promise<void>,
  ) {
    for (let round = 0; round < flushes; round++) {
      if (done()) return;
      for (const seat of members.toSorted(() => random() - 0.5))
        if (random() < 0.8) await step(seat);
    }
    const phases = members.map((seat) => {
      const { phase, endReason, epochs, head } = game.states[seat]!;
      return [seat, phase, endReason, epochs.length, head.revision].join('/');
    });
    throw new Error('stuck: ' + label + ' ' + phases.join(' '));
  }
  async function sync(seat: number, share: number) {
    await game.flush(seat);
    for (const peer of members)
      for (const message of resendable(game, peer))
        if (random() < share) await game.deliver(seat, message, crash());
  }
  const revisions = () =>
    members.map((seat) => game.states[seat]!.head.revision);

  async function play(seat: number, share: number) {
    const epoch = game.states[seat]!.epochs.at(-1)!;
    if (seat === epoch.authority) await game.offer(seat, null, crash());
    await sync(seat, share);
    const certificate = game.voteCertificates().at(-1);
    if (certificate && random() < share)
      await game.deliver(seat, certificate, crash());
  }

  for (;;) {
    const goal = Math.max(...revisions()) + 1 + below(2);
    await until(
      'commit',
      () => Math.min(...revisions()) >= goal,
      (seat) => play(seat, 0.8),
    );
    if (members.length === 2) return game.openings.length;

    // Stop at any point of the next move, so that seats disagree about its state.
    for (let extra = below(3 * size); extra > 0; extra--)
      await play(members[below(members.length)]!, 0.5);

    // Rare by chance, so provoked: the authority stores a move and restarts before it signs.
    const { authority } = game.states[members[0]!]!.epochs.at(-1)!;
    if (random() < 0.3) await game.offer(authority, null, 'before-sign');

    const loser = members[below(members.length)]!;
    const visitor = members.find((seat) => seat !== loser)!;
    const epoch = game.openings.length + 1;
    members = members.filter((seat) => seat !== loser);
    // A second seat drops for a moment. The match must survive that.
    const blink = random() < 0.4;
    if (blink)
      for (const seat of members)
        if (seat !== visitor)
          await game.handle(seat, { kind: 'pause', absent: visitor });
    await until(
      'consent',
      () => members.every((seat) => game.states[seat]!.consent),
      async (seat) => {
        const state = game.states[seat]!;
        if (state.consent) return;
        if (!state.absent.includes(loser))
          return game.handle(seat, { kind: 'pause', absent: loser }, crash());
        if (state.absent.length > 1)
          return game.handle(
            seat,
            { kind: 'reconnect', seat: visitor },
            crash(),
          );
        await game.handle(seat, { kind: 'removal-window' }, crash());
        await game.handle(seat, { kind: 'consent' }, crash());
      },
    );
    await until(
      'new epoch',
      () =>
        members.every((seat) => {
          const { epochs, phase } = game.states[seat]!;
          return epochs.length === epoch + 1 && phase === 'playing';
        }),
      async (seat) => {
        await game.flush(seat);
        await game.grant();
        const granted = game.grants.find(
          ({ grant }) => grant.body.epoch === epoch + 1,
        );
        if (granted && random() < 0.5)
          await game.deliver(seat, granted, crash());
        await sync(seat, 0.7);
        await game.handle(seat, { kind: 'choose-base' }, crash());
        // The last BASE signature completes the certificate at whoever collects them.
        const opening = game.openings.find((item) => item.epoch === epoch + 1);
        if (opening && random() < 0.5)
          await game.deliver(seat, opening, crash());
      },
    );
  }
}

test('honest seats always get through repeated losses, restarts and lost messages', async () => {
  const runs = Number(process.env.LIVENESS_RUNS ?? 150);
  const first = Number(process.env.LIVENESS_SEED ?? 1);
  const failures: string[] = [];
  let changes = 0;
  for (let seed = first; seed < first + runs; seed++)
    try {
      changes += await run(seed);
    } catch (error) {
      failures.push('seed ' + seed + ': ' + (error as Error).message);
      if (failures.length > 4) break;
    }
  expect(failures).toEqual([]);
  expect(changes).toBeGreaterThan(runs);
}, 120_000);
