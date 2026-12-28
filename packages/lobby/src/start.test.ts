import { bytesToHex } from '@masa/game-engine';
import { generateRoomKey, webCryptoP256 } from '@masa/protocol';
import { IDBFactory } from 'fake-indexeddb';
import { expect, test } from 'vitest';
import { FakeRoom, ROOM } from '../test/room';
import {
  Agreement,
  Database,
  verifyStart,
  voteStart,
  voteStore,
} from './index';
import type { Terms } from './index';

const terms = {
  game: 'toy',
  rules: 1,
  settings: { laps: 3 },
  information: 'open',
} as const;

const accepted = { terms, authority: 0 };

async function table() {
  const room = await FakeRoom.open();
  const seats = await Promise.all(
    [0, 1, 2].map(async (seat) => {
      const keys = await generateRoomKey(crypto.subtle);
      const raw = await crypto.subtle.exportKey('raw', keys.publicKey);
      const signingKey = bytesToHex(new Uint8Array(raw));
      const port = webCryptoP256(crypto.subtle, keys.privateKey);
      const votes = voteStore(new Database(new IDBFactory()));
      return { seat, signingKey, port, votes };
    }),
  );
  const { roomKey, match } = room.view();
  const trust = { room: ROOM, roomKey, match: match.id };
  const roster = await room.roster(seats.map(({ signingKey }) => signingKey));
  const { port, votes } = seats[0]!;
  const agreement = (await Agreement.propose(
    port,
    trust,
    roster,
    0,
    terms,
    votes,
  ))!;
  return { trust, roster, seats, agreement };
}

test('START needs the signature of every seat', async () => {
  const { trust, seats, agreement } = await table();
  const votes = await Promise.all(
    seats
      .slice(1)
      .map((me) =>
        voteStart(me.port, trust, agreement.offer, me, accepted, me.votes),
      ),
  );
  expect(await agreement.add(votes[0]!)).toBeNull();
  // The same vote twice is still one seat.
  expect(await agreement.add(votes[0]!)).toBeNull();
  const forged = { ...votes[1]!, sig: votes[0]!.sig };
  expect(await agreement.add(forged)).toBeNull();
  const certificate = await agreement.add(votes[1]!);
  const start = await verifyStart(seats[2]!.port, trust, certificate!);
  expect(start!.id).toBe(agreement.id);
  const other = { ...trust, match: 'N'.repeat(24) };
  expect(await verifyStart(seats[2]!.port, other, certificate!)).toBeNull();
});

test('a seat signs only for its own room, match, roster and key', async () => {
  const { trust, seats, agreement } = await table();
  const { start, roster } = agreement.offer;
  const [, me, stranger] = seats as [
    never,
    (typeof seats)[0],
    (typeof seats)[0],
  ];
  const vote = (offer: typeof agreement.offer, seat = me, authority = 0) =>
    voteStart(me.port, trust, offer, seat, { terms, authority }, me.votes);
  expect(await vote({ start, roster })).not.toBeNull();
  const wrong = [
    { ...start, match: 'N'.repeat(24) },
    { ...start, room: 'N'.repeat(24) },
    { ...start, roster: agreement.id },
    { ...start, authority: 1 },
  ];
  for (const start of wrong) expect(await vote({ start, roster })).toBeNull();
  const body = { ...roster.body, members: roster.body.members.slice(0, 2) };
  expect(await vote({ start, roster: { ...roster, body } })).toBeNull();
  expect(await vote({ start, roster }, { ...stranger, seat: 1 })).toBeNull();
  expect(await vote({ start, roster }, me, 2)).toBeNull();
});

test('a seat signs only what its player accepted', async () => {
  const { trust, roster, seats } = await table();
  const [host, me] = seats as [(typeof seats)[0], (typeof seats)[0]];
  const changes: Partial<Terms>[] = [
    { settings: { laps: 4 } },
    { information: 'hidden' },
    { rules: 2 },
    { game: 'other' },
  ];
  for (const change of changes) {
    const free = voteStore(new Database(new IDBFactory()));
    const { offer } = (await Agreement.propose(
      host.port,
      trust,
      roster,
      0,
      { ...terms, ...change },
      free,
    ))!;
    const vote = await voteStart(me.port, trust, offer, me, accepted, me.votes);
    expect(vote, JSON.stringify(change)).toBeNull();
  }
});

test('one START for each match and roster, stored before it is signed', async () => {
  const { trust, roster, seats, agreement } = await table();
  const [host, me] = seats as [(typeof seats)[0], (typeof seats)[0]];
  const other = { ...terms, settings: { laps: 4 } };
  const propose = (votes: typeof me.votes, list = roster) =>
    Agreement.propose(host.port, trust, list, 0, other, votes);
  // The host itself has signed the first terms.
  expect(await propose(host.votes)).toBeNull();
  const free = () => voteStore(new Database(new IDBFactory()));
  const second = (await propose(free()))!;
  const order: string[] = [];
  const port = {
    ...me.port,
    sign: (bytes: Uint8Array<ArrayBuffer>) => {
      order.push('sign');
      return me.port.sign!(bytes);
    },
  };
  const votes = {
    claim: async (vote: Parameters<typeof me.votes.claim>[0]) => {
      const claimed = await me.votes.claim(vote);
      order.push('stored ' + claimed);
      return claimed;
    },
  };
  const vote = (offer: typeof agreement.offer, terms: Terms) =>
    voteStart(port, trust, offer, me, { terms, authority: 0 }, votes);
  expect(await vote(agreement.offer, terms)).not.toBeNull();
  // Also if the player agreed to the new terms meanwhile. The same one again is harmless.
  expect(await vote(second.offer, other)).toBeNull();
  expect(await vote(agreement.offer, terms)).not.toBeNull();
  expect(order).toEqual([
    'stored true',
    'sign',
    'stored false',
    'stored true',
    'sign',
  ]);
  // Nothing is signed if the browser cannot store.
  const full = { claim: () => Promise.reject(new Error('Full')) };
  await expect(
    voteStart(port, trust, agreement.offer, me, accepted, full),
  ).rejects.toThrow('Full');
  expect(order).toHaveLength(5);
  // Another roster, such as after `renew`, makes another START possible.
  const { trust: _, ...fresh } = await table();
  void _;
  expect(await propose(host.votes, fresh.roster)).not.toBeNull();
});
