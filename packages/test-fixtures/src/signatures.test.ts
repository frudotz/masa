import { webcrypto } from 'node:crypto';
import { beforeAll, expect, test } from 'vitest';
import { bytesToHex } from '@masa/game-engine';
import {
  asVerifiedStart,
  authenticate,
  bodyHash,
  encodeWire,
  generateRoomKey,
  signBody,
  startHash,
  webCryptoP256,
} from '@masa/protocol';
import type {
  Body,
  Message,
  RoomTrust,
  Signed,
  SignaturePort,
  WireMessage,
} from '@masa/protocol';
import { wireExamples } from './index';
import { sha256 } from './test-support.test-helper';

const subtle = webcrypto.subtle as unknown as SubtleCrypto;
const room = 'room';
type Party = { port: SignaturePort; key: string };
let service: Party;
let seats: Party[];
let start: Message<'START_CERTIFICATE'>;
let trust: RoomTrust;

async function party(): Promise<Party> {
  const pair = await generateRoomKey(subtle);
  const raw = await subtle.exportKey('raw', pair.publicKey);
  return {
    port: webCryptoP256(subtle, pair.privateKey),
    key: bytesToHex(new Uint8Array(raw)),
  };
}
const check = (message: WireMessage, by: RoomTrust = trust) =>
  authenticate(encodeWire(message), service.port, by);
const vote = (seat: number, tip: Body<'VOTE'>['tip']): Body<'VOTE'> => ({
  kind: 'VOTE',
  room,
  start: trust.start!.id,
  epoch: 1,
  seat,
  tip,
});

beforeAll(async () => {
  [service, ...seats] = (await Promise.all(
    Array.from({ length: 4 }, party),
  )) as [Party, ...Party[]];
  const roster = await signBody(service.port, {
    kind: 'ROSTER',
    room,
    members: seats.map(({ key }, seat) => ({
      seat,
      sessionGeneration: 1,
      signingKey: key,
      connectionGeneration: 1,
      relayKey: null,
    })),
  });
  const body: Message<'START_CERTIFICATE'>['start'] = {
    kind: 'START',
    room,
    match: 'match',
    roster: await bodyHash(sha256, roster.body),
    game: 'toy-race',
    rules: 1,
    settings: {},
    information: 'open',
    authority: 0,
  };
  const id = await startHash(sha256, body);
  start = {
    kind: 'START_CERTIFICATE',
    start: body,
    roster,
    signatures: await Promise.all(
      seats.map(async ({ port }, seat) => ({
        seat,
        sig: (
          await signBody(port, { kind: 'START_VOTE', room, start: id, seat })
        ).sig,
      })),
    ),
  };
  trust = { room, roomKey: service.key, match: 'match' };
  const verified = await check(start);
  trust = { ...trust, start: asVerifiedStart(verified!)! };
});

test('START needs the pinned room key, its roster and every seat', async () => {
  const fresh: RoomTrust = { room, roomKey: service.key, match: 'match' };
  expect(await check(start, fresh)).not.toBeNull();
  expect(await check(start, { ...fresh, roomKey: seats[0]!.key })).toBeNull();
  expect(await check(start, { ...fresh, room: 'other' })).toBeNull();
  // A reload during a rematch must not accept the START of the match before.
  expect(await check(start, { ...fresh, match: 'rematch' })).toBeNull();
  const [first, second, third] = start.signatures;
  for (const signatures of [
    [first!, second!],
    [second!, first!, third!],
    [first!, first!, third!],
    [first!, { ...second!, sig: third!.sig }, third!],
  ])
    expect(await check({ ...start, signatures }, fresh)).toBeNull();
  expect(
    await check({ ...start, start: { ...start.start, rules: 2 } }, fresh),
  ).toBeNull();
  // A second START for the same room cannot replace the one that is already trusted.
  expect(
    await check({ ...start, start: { ...start.start, match: 'again' } }),
  ).toBeNull();
});

test('a signature counts only for its seat, content, match and kind', async () => {
  const tip = { revision: 1, hash: trust.start!.id };
  const signed = await signBody(seats[1]!.port, vote(1, tip));
  expect(await check(signed)).not.toBeNull();
  const forged: Signed[] = [
    { ...signed, body: { ...signed.body, seat: 2 } },
    { ...signed, body: { ...signed.body, epoch: 2 } },
    { ...signed, body: { ...signed.body, tip: { ...tip, revision: 2 } } },
    {
      ...signed,
      body: {
        ...signed.body,
        start: 'masa-json-i1-sha256-v1:' + '0'.repeat(64),
      },
    },
    {
      ...signed,
      body: { ...signed.body, kind: 'CONSENT', removed: 0 } as Body<'CONSENT'>,
    },
    { ...signed, sig: '0'.repeat(128) },
  ];
  for (const message of forged) expect(await check(message)).toBeNull();
  // Only the room service signs GRANT and ROSTER.
  expect(
    await check(await signBody(seats[1]!.port, start.roster.body)),
  ).toBeNull();
});

test('certificates verify every endorsement in seat order', async () => {
  const tip = { revision: 1, hash: trust.start!.id };
  const signatures = await Promise.all(
    seats.map(async ({ port }, seat) => ({
      seat,
      sig: (await signBody(port, vote(seat, tip))).sig,
    })),
  );
  const certificate: Message<'VOTE_CERTIFICATE'> = {
    kind: 'VOTE_CERTIFICATE',
    room,
    start: trust.start!.id,
    epoch: 1,
    tip,
    signatures,
  };
  expect(await check(certificate)).not.toBeNull();
  const [a, b, c] = signatures;
  for (const wrong of [
    [b!, a!, c!],
    [a!, a!, c!],
    [a!, { seat: 1, sig: a!.sig }, c!],
    [a!, b!, { seat: 7, sig: c!.sig }],
  ])
    expect(await check({ ...certificate, signatures: wrong })).toBeNull();
  expect(
    await check({ ...certificate, tip: { ...tip, revision: 2 } }),
  ).toBeNull();
});

test('a proposal binds the signed input of its player', async () => {
  const id = trust.start!.id;
  const position = { room, start: id, epoch: 1, revision: 1, previous: id };
  const input = (seat: number, payload: string) =>
    signBody(seats[seat]!.port, {
      kind: 'ACTION',
      ...position,
      seat,
      actionId: 1,
      payload,
    });
  const action = await input(1, 'roll');
  const entry = await signBody(seats[0]!.port, {
    kind: 'ENTRY',
    ...position,
    seat: 0,
    at: 1,
    actor: 1,
    input: await bodyHash(sha256, action.body),
    event: id,
    result: null,
  });
  const proposal: Message<'PROPOSAL'> = {
    kind: 'PROPOSAL',
    entry,
    action,
  };
  expect(await check(proposal)).not.toBeNull();
  // The host cannot present a player's move without that player's signature.
  expect(await check({ ...proposal, action: null })).toBeNull();
  expect(
    await check({ ...proposal, action: await input(1, 'other') }),
  ).toBeNull();
  expect(
    await check({ ...proposal, action: await input(2, 'roll') }),
  ).toBeNull();
  expect(
    await check({ ...proposal, action: { ...action, sig: entry.sig } }),
  ).toBeNull();
});

test('schema-valid examples with fake signatures never authenticate', async () => {
  for (const [kind, message] of Object.entries(await wireExamples(sha256)))
    expect(
      await check(message, {
        room: 'room-1',
        roomKey: service.key,
        match: 'match-1',
      }),
      kind,
    ).toBeNull();
});

test('signing refuses extractable, foreign and missing keys', async () => {
  const pair = await subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify'],
  );
  const body = vote(0, { revision: 1, hash: trust.start!.id });
  await expect(
    signBody(webCryptoP256(subtle, pair.privateKey), body),
  ).rejects.toThrow('non-extractable');
  await expect(signBody(webCryptoP256(subtle), body)).rejects.toThrow(
    'non-extractable',
  );
});
