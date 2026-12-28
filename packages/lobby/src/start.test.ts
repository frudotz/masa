import { bytesToHex } from '@masa/game-engine';
import { generateRoomKey, webCryptoP256 } from '@masa/protocol';
import { expect, test } from 'vitest';
import { FakeRoom, ROOM } from '../test/room';
import { Agreement, verifyStart, voteStart } from './index';

const terms = {
  game: 'toy',
  rules: 1,
  settings: { laps: 3 },
  information: 'open',
} as const;

async function table() {
  const room = await FakeRoom.open();
  const seats = await Promise.all(
    [0, 1, 2].map(async (seat) => {
      const keys = await generateRoomKey(crypto.subtle);
      const raw = await crypto.subtle.exportKey('raw', keys.publicKey);
      const signingKey = bytesToHex(new Uint8Array(raw));
      const port = webCryptoP256(crypto.subtle, keys.privateKey);
      return { seat, signingKey, port };
    }),
  );
  const { roomKey, match } = room.view();
  const trust = { room: ROOM, roomKey, match: match.id };
  const roster = await room.roster(seats.map(({ signingKey }) => signingKey));
  const { port } = seats[0]!;
  const agreement = await Agreement.propose(port, trust, roster, 0, terms);
  return { trust, roster, seats, agreement };
}

test('START needs the signature of every seat', async () => {
  const { trust, seats, agreement } = await table();
  const votes = await Promise.all(
    seats
      .slice(1)
      .map((me) => voteStart(me.port, trust, agreement.offer, me, 0)),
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
    voteStart(me.port, trust, offer, seat, authority);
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
