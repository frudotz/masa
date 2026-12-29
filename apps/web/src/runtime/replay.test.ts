import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { expect, test } from 'vitest';
import type { Json } from '@masa/game-sdk';
import type { Position } from '@masa/network';
import { Storage } from '@masa/storage';
import type { Intent, Proposal, Table } from './port';
import { diceCommitment, diceRound } from '@masa/protocol';
import { openRoll, Replay } from './replay';
import { optionsFor, salt, sha, terms } from './rules';

const start = 'masa-json-i1-sha256-v1:' + '0'.repeat(64);
test('two members leave before the first removal is committed, then the dice go on', async () => {
  const order = [0, 1, 2, 3];
  const ports = order.map(
    (me) =>
      new Replay({
        game: 'race-board',
        options: optionsFor('race-board')!,
        me,
        order,
        first: 0,
        bots: [],
        storage: new Storage(new IDBFactory()),
        start: {
          ...terms('race-board'),
          match: 'm',
          room: 'r',
          authority: 0,
        } as unknown as Table['start'],
      }),
  );
  const epochs = [
    { number: 1, members: order, authority: 0 },
    { number: 2, members: [1, 2, 3], authority: 1 },
    { number: 3, members: [2, 3], authority: 2 },
  ];
  let revision = 0;
  const commit = async (
    epoch: number,
    intent: Intent = null,
    asked: number | null = null,
  ) => {
    const { members, authority } = epochs[epoch - 1]!;
    const at = {
      start,
      epoch,
      revision: ++revision,
      at: 1,
      members,
      epochs: epochs.slice(0, epoch),
    } as unknown as Position;
    const hub = ports[authority]!;
    const decision = (await hub.decide(at, intent, undefined, asked))!;
    const body = decision as unknown as Proposal;
    const detail = hub.detail(decision.secret);
    for (const seat of members) {
      const port = ports[seat]!;
      expect(await port.check(at, body, intent, detail)).toBe(true);
      const secret: Json = port === hub ? decision.secret : detail;
      await port.apply(at, body, intent, secret);
    }
  };
  await commit(1);
  await commit(3);
  await commit(3);
  const { view } = ports[2]!;
  if (!view || !('pawns' in view)) throw new Error('Missing race');
  expect(view.status.slice(0, 2)).toEqual(['removed', 'removed']);
  expect(view.turn).toBe(2);
  const roll = { type: 'roll' };
  const ask: Intent = {
    kind: 'ACTION',
    room: 'r',
    start,
    epoch: 3,
    revision: revision + 1,
    previous: start,
    actionId: 1,
    seat: 2,
    payload: roll,
  };
  expect(ports[3]!.request(ask)).toBe(3);
  const payload = await ports[3]!.reply(ask);
  await commit(3, { ...ask, seat: 3, payload }, 3);
  expect(ports[3]!.events[0]).toMatchObject({ rolled: expect.any(Number) });
});

test('one opening gives a pair of independent dice and refuses another secret', async () => {
  const counts = Array<number>(36).fill(0);
  const rolls = 3600;
  const scope = {
    room: 'r',
    start,
    epoch: 1,
    authority: 0,
    members: [0, 1],
    roller: 1,
  };
  for (let roll = 1; roll <= rolls; roll++) {
    // Fixed inputs, so that the sample is the same on every run.
    const secret = roll.toString(16).padStart(64, '0');
    const nonce = (roll * 7919).toString(16).padStart(64, 'a');
    const round = {
      ...diceRound({ ...scope, roll }),
      commitment: await diceCommitment(sha, start, roll, secret),
    };
    const pair = await openRoll(round, 1, nonce, secret, true);
    if (!Array.isArray(pair)) throw new Error('Expected a pair');
    expect(await openRoll(round, 1, nonce, secret, false)).toBe(pair[0]);
    counts[(pair[0] - 1) * 6 + pair[1] - 1]!++;
    if (roll === 1) {
      expect(await openRoll(round, 1, nonce, salt(), true)).toBeNull();
      expect(await openRoll(round, 0, nonce, secret, true)).toBeNull();
    }
  }
  const mean = rolls / 36;
  const spread = counts.reduce((sum, n) => sum + (n - mean) ** 2 / mean, 0);
  // Chi-squared with 35 degrees of freedom: 66.6 is passed once in a thousand samples.
  expect(spread).toBeLessThan(66.6);
});
