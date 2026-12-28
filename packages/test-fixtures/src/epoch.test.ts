import { expect, test } from 'vitest';
import { signingIntents, startEpoch, transitionEpoch } from '@masa/protocol';
import type { EpochState } from '@masa/protocol';
import { match, Model } from './epoch-harness.test-helper';

const pause = { kind: 'pause', absent: 0 } as const;
const window = { kind: 'removal-window', seat: 0 } as const;
const consent = { kind: 'consent' } as const;
const reason = (model: Model, seat: number) => model.states[seat]!.endReason;

async function model(size: number, information: 'open' | 'hidden' = 'open') {
  const { trust, start } = await match(size, information);
  return new Model(trust, start, size, null, 'none');
}
/** Offer, vote by the given seats, and optionally hand out the certificate. */
async function play(
  game: Model,
  voters: number[],
  winner: number | null = null,
  learners: number[] = [0, ...voters],
) {
  await game.offer(0, winner, 'none');
  const { message } = game.proposals.at(-1)!;
  // The authority also receives its own proposal, like any other seat.
  for (const seat of [0, ...voters]) await game.deliver(seat, message);
  const certificate = game
    .voteCertificates()
    .find(({ tip }) => tip.revision === message.entry.body.revision);
  if (certificate)
    for (const seat of learners) await game.deliver(seat, certificate);
  return { message, certificate };
}
async function remove(game: Model, seats: number[]) {
  for (const seat of seats)
    for (const event of [pause, window, consent])
      await game.handle(seat, event);
  await game.grant();
  const grant = game.grants.at(-1)!;
  for (const seat of seats) await game.deliver(seat, grant);
}

test('a move is pending until every seat signed it', async () => {
  const game = await model(3);
  const partial = await play(game, [1]);
  expect(partial.certificate).toBeUndefined();
  expect(game.states[0]!.history).toHaveLength(0);
  await game.deliver(2, partial.message);
  for (const seat of [0, 1, 2])
    await game.deliver(seat, game.voteCertificates()[0]!);
  expect(game.states.map(({ head }) => head.revision)).toEqual([1, 1, 1]);
});

test('storage precedes every signature', async () => {
  const { start } = await match(3);
  const state = startEpoch(start, 1);
  expect(signingIntents(state)).toEqual([]);
  const paused = transitionEpoch(state, pause) as { state: EpochState };
  expect(paused).toMatchObject({ kind: 'store', previous: state });
  // The old object is unchanged, so an unsaved transition releases nothing.
  expect(signingIntents(state)).toEqual([]);
  expect(state.phase).toBe('playing');
});

test('a pending move survives the loss of the host, and play goes on', async () => {
  const game = await model(4);
  await play(game, [1, 2, 3]);
  // Seat 1 voted for revision 2, seats 2 and 3 never saw it.
  const { message } = await play(game, [1]);
  await remove(game, [1, 2, 3]);
  for (const seat of [1, 2, 3]) {
    await game.deliver(seat, message.entry);
    await game.handle(seat, { kind: 'choose-base' });
  }
  for (const seat of [1, 2, 3]) await game.deliver(seat, game.openings[0]!);
  for (const seat of [1, 2, 3])
    expect(game.states[seat]).toMatchObject({
      phase: 'playing',
      head: { revision: 2 },
    });
  expect(game.authority(2)).toBe(1);
  await game.offer(1, null, 'none');
  for (const seat of [1, 2, 3])
    await game.deliver(seat, game.proposals.at(-1)!.message);
  const certificate = game.voteCertificates().at(-1)!;
  for (const seat of [1, 2, 3]) await game.deliver(seat, certificate);
  expect(game.states[3]!.head.revision).toBe(3);
  // The old host cannot continue: its offers find no votes.
  await game.offer(0, null, 'none');
  expect(game.states[0]!.head.revision).toBe(1);
});

test('consent closes the way back and stops votes in the old epoch', async () => {
  const game = await model(3);
  await game.offer(0, null, 'none');
  for (const event of [pause, window, consent]) await game.handle(1, event);
  await game.handle(1, { kind: 'reconnect', seat: 0 });
  expect(game.states[1]!.phase).toBe('paused');
  await game.deliver(1, game.proposals[0]!.message);
  expect(signingIntents(game.states[1]!).map(({ kind }) => kind)).toEqual([
    'CONSENT',
  ]);
  // Without consent, a return simply resumes play.
  await game.handle(2, pause);
  await game.handle(2, { kind: 'reconnect', seat: 0 });
  expect(game.states[2]!.phase).toBe('playing');
});

test('hidden guests can leave while the original dealer keeps playing', async () => {
  const game = await model(3, 'hidden');
  for (const seat of [0, 2]) {
    await game.handle(seat, { kind: 'pause', absent: 1 });
    await game.handle(seat, { kind: 'removal-window', seat: 1 });
    await game.handle(seat, consent);
  }
  await game.grant();
  for (const seat of [0, 2]) {
    await game.deliver(seat, game.grants[0]!);
    await game.handle(seat, { kind: 'choose-base' });
  }
  for (const seat of [0, 1, 2]) {
    await game.deliver(seat, game.grants[0]!);
    await game.deliver(seat, game.openings[0]!);
    expect(game.states[seat]!.epochs.at(-1)).toMatchObject({
      number: 2,
      members: [0, 2],
      authority: 0,
    });
  }
  expect(game.states[1]!.phase).toBe('removed');
  await play(game, [2]);
  expect(game.states[2]!.head.revision).toBe(1);
});

test('even a signed grant cannot replace the dealer', async () => {
  const game = await model(3, 'hidden');
  for (const seat of [1, 2]) {
    await game.publish(
      seat,
      {
        kind: 'CONSENT',
        room: game.trust.room,
        start: game.start.id,
        seat,
        epoch: 1,
        removed: 0,
        tip: game.states[seat]!.head,
      },
      false,
    );
  }
  await game.grant();
  expect(game.grants[0]!.grant.body.authority).toBe(1);
  await game.deliver(0, game.grants[0]!);
  expect(game.states[0]).toMatchObject({ phase: 'playing', recovery: null });
});

test('two seats cannot remove a member and hidden games cannot remove the dealer', async () => {
  for (const game of [await model(2), await model(3, 'hidden')]) {
    for (const event of [pause, window, consent]) await game.handle(1, event);
    expect(game.states[1]).toMatchObject({ phase: 'paused', consent: null });
    await game.handle(1, { kind: 'stop', reason: 'timeout' });
    expect(reason(game, 1)).toBe('timeout');
  }
});

test('two entries by one host prove a clash, and the end is final', async () => {
  const game = await model(3);
  const { start } = game;
  const tip = { revision: 0, hash: start.id };
  await game.publish(0, game.body(tip, 1, 0, null), false);
  await game.publish(0, game.body(tip, 1, 0, null), false);
  const [first, second] = game.proposals;
  await game.deliver(1, first!.message);
  await game.deliver(1, second!.message);
  expect(reason(game, 1)).toBe('clash');
  expect(game.states[1]!.clash).toHaveLength(2);
  expect(signingIntents(game.states[1]!)).toEqual([]);
  await game.handle(1, { kind: 'stop', reason: 'timeout' });
  expect(reason(game, 1)).toBe('clash');
});

test('a proven result outlives a later timeout and clash', async () => {
  const game = await model(3);
  await play(game, [1, 2], 2);
  await game.handle(1, { kind: 'stop', reason: 'timeout' });
  expect(game.states[1]!.result).toEqual({ winners: [2] });
  // A certificate that arrives after a local timeout still counts.
  const late = await model(3);
  const { certificate } = await play(late, [1, 2], 0, []);
  await late.handle(2, { kind: 'stop', reason: 'timeout' });
  await late.deliver(2, certificate!);
  expect(late.states[2]!.result).toEqual({ winners: [0] });
  await late.offer(0, null, 'none');
});

test('a second loss during recovery waits for that seat or for the time limit', async () => {
  const game = await model(4);
  await remove(game, [1, 2, 3]);
  await game.handle(1, { kind: 'pause', absent: 2 });
  for (const seat of [1, 2, 3])
    await game.handle(seat, { kind: 'choose-base' });
  await game.deliver(1, game.openings[0]!);
  expect(game.states[1]).toMatchObject({ phase: 'paused', absent: [2] });
  await game.handle(1, { kind: 'reconnect', seat: 2 });
  expect(game.states[1]!.phase).toBe('playing');
  await game.handle(2, { kind: 'stop', reason: 'timeout' });
  expect(reason(game, 2)).toBe('timeout');
});

test('a seat whose stored consent is gone does not enter the new epoch', async () => {
  const game = await model(3);
  for (const seat of [1, 2])
    for (const event of [pause, window, consent])
      await game.handle(seat, event);
  await game.grant();
  game.states[1] = startEpoch(game.start, 1);
  await game.deliver(1, game.grants[0]!);
  expect(reason(game, 1)).toBe('store-lost');
});
