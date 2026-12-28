import { bodyHash, consentsHash, startHash } from '@masa/protocol';
import type { Body, Message, Signed, WireMessage } from '@masa/protocol';
import type { Sha256 } from '@masa/game-engine';

/** Fixed, fake cryptographic material. Never use it for a real session. */
export const fakeKey = (byte: string): string => '04' + byte.repeat(64);
export const fakeSignature = 'ab'.repeat(64);
export const fakeSecret = 'cd'.repeat(32);

const sign = <B extends Body>(body: B): Signed<B> => ({
  body,
  sig: fakeSignature,
});

/** One schema-valid example per message kind. Signatures are fake, so authentication must fail. */
export async function wireExamples(
  sha256: Sha256,
): Promise<Readonly<Record<string, WireMessage>>> {
  const room = 'room-1';
  const roster: Body<'ROSTER'> = {
    kind: 'ROSTER',
    room,
    members: [0, 1, 2].map((seat) => ({
      seat,
      sessionGeneration: 1,
      signingKey: fakeKey('0' + (seat + 1)),
      connectionGeneration: 1,
      relayKey: seat === 0 ? fakeKey('0a') : null,
    })),
  };
  const startBody: Message<'START_CERTIFICATE'>['start'] = {
    kind: 'START',
    room,
    match: 'match-1',
    roster: await bodyHash(sha256, roster),
    game: 'toy-race',
    rules: 1,
    settings: { laps: 1, title: 'Işık' },
    information: 'open',
    authority: 0,
  };
  const start = await startHash(sha256, startBody);
  const match = { room, start, epoch: 1 };
  const tip = { revision: 1, hash: start };
  const signatures = [0, 1, 2].map((seat) => ({ seat, sig: fakeSignature }));
  const survivors = signatures.slice(1);
  const position = { ...match, revision: 1, previous: start };
  const action: Body<'ACTION'> = {
    kind: 'ACTION',
    ...position,
    seat: 1,
    actionId: 1,
    payload: { type: 'roll' },
  };
  const entry: Body<'ENTRY'> = {
    kind: 'ENTRY',
    ...position,
    seat: 0,
    at: 5,
    input: await bodyHash(sha256, action),
    event: start,
    result: null,
  };
  const certificate: Message<'CONSENT_CERTIFICATE'> = {
    kind: 'CONSENT_CERTIFICATE',
    consents: [1, 2].map((seat) =>
      sign({ kind: 'CONSENT', ...match, seat, removed: 0, tip }),
    ),
  };
  const grant: Body<'GRANT'> = {
    kind: 'GRANT',
    ...match,
    epoch: 2,
    removed: 0,
    members: [1, 2],
    authority: 1,
    consents: await consentsHash(sha256, certificate),
    previousOpening: start,
  };
  const dice = { ...match, roll: 1, attempt: 1, commitment: start };
  const voteCertificate: Message<'VOTE_CERTIFICATE'> = {
    kind: 'VOTE_CERTIFICATE',
    ...match,
    tip,
    signatures,
  };
  const baseCertificate: Message<'BASE_CERTIFICATE'> = {
    kind: 'BASE_CERTIFICATE',
    ...match,
    epoch: 2,
    grant: start,
    tip,
    signatures: survivors,
  };
  return {
    ROSTER: sign(roster),
    START_VOTE: sign({ kind: 'START_VOTE', room, start, seat: 1 }),
    ACTION: sign(action),
    ENTRY: sign(entry),
    VOTE: sign({ kind: 'VOTE', ...match, seat: 1, tip }),
    CONSENT: sign({ kind: 'CONSENT', ...match, seat: 1, removed: 0, tip }),
    GRANT: sign(grant),
    BASE: sign({
      kind: 'BASE',
      ...match,
      epoch: 2,
      seat: 1,
      grant: start,
      tip,
    }),
    DICE_COMMIT: sign({ kind: 'DICE_COMMIT', ...dice, seat: 0 }),
    DICE_NONCE: sign({
      kind: 'DICE_NONCE',
      ...dice,
      seat: 1,
      nonce: fakeSecret,
    }),
    DICE_REVEAL: sign({
      kind: 'DICE_REVEAL',
      ...dice,
      seat: 0,
      secret: fakeSecret,
    }),
    FLEET_COMMIT: sign({
      kind: 'FLEET_COMMIT',
      ...match,
      seat: 0,
      commitment: start,
    }),
    FLEET_ANSWER: sign({
      kind: 'FLEET_ANSWER',
      ...position,
      seat: 0,
      shot: start,
      answer: 'hit',
    }),
    FLEET_REVEAL: sign({
      kind: 'FLEET_REVEAL',
      ...match,
      seat: 0,
      salt: fakeSecret,
      layout: [
        [0, 1],
        [4, 5],
      ],
    }),
    START_CERTIFICATE: {
      kind: 'START_CERTIFICATE',
      start: startBody,
      roster: sign(roster),
      signatures,
    },
    VOTE_CERTIFICATE: voteCertificate,
    BASE_CERTIFICATE: baseCertificate,
    CONSENT_CERTIFICATE: certificate,
    EPOCH_GRANT: { kind: 'EPOCH_GRANT', grant: sign(grant), certificate },
    PROPOSAL: {
      kind: 'PROPOSAL',
      entry: sign(entry),
      action: sign(action),
      prior: { kind: 'START_PROOF', start, signatures },
    },
    VIEW: {
      kind: 'VIEW',
      ...match,
      tip,
      viewer: 'spectator',
      viewHash: start,
      payload: { kind: 'view' },
      format: 'snapshot',
    },
    SYNC: { kind: 'SYNC', ...match, tip },
  };
}
