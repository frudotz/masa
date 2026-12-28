import { canonical } from '@masa/game-engine';
import {
  asVerifiedStart,
  authenticate,
  bodyHash,
  decodeHex,
  encodeWire,
  signBody,
  signingBytes,
  startHash,
} from '@masa/protocol';
import type {
  Body,
  Message,
  RoomTrust,
  Signed,
  SignaturePort,
  VerifiedStart,
} from '@masa/protocol';
import type { Database } from './database';
import type { Roster } from './room';

export type Start = Message<'START_CERTIFICATE'>['start'];
export type Terms = Pick<Start, 'game' | 'rules' | 'settings' | 'information'>;
/** What the host asks every seat to sign. The protocol has no message for it. */
export type Offer = { readonly start: Start; readonly roster: Roster };
type Trust = Omit<RoomTrust, 'start'>;
/** What the player saw when pressing ready, and the seat that leads the match. */
export type Accepted = { readonly terms: Terms; readonly authority: number };
export type StartVote = {
  readonly room: string;
  readonly match: string;
  /** Hash of the roster. It changes when a player reconnects, and with it the START. */
  readonly roster: string;
  readonly start: string;
};
export interface VoteStore {
  /** Durable when it resolves. False if another START has the vote for this match and roster. */
  claim(vote: StartVote): Promise<boolean>;
}

export function voteStore(database: Database): VoteStore {
  return {
    claim: (vote) =>
      database.transact(['votes'], 'readwrite', (transaction) => {
        let isOurs = true;
        const votes = transaction.objectStore('votes');
        const known: IDBRequest<StartVote | undefined> = votes.get([
          vote.room,
          vote.match,
          vote.roster,
        ]);
        known.onsuccess = () => {
          if (known.result) isOurs = known.result.start === vote.start;
          else votes.add(vote);
        };
        return () => isOurs;
      }),
  };
}

export const sameTerms = (one: Terms, two: Terms): boolean =>
  canonical(onlyTerms(one)) === canonical(onlyTerms(two));
export const onlyTerms = ({
  game,
  rules,
  settings,
  information,
}: Terms): Terms => ({ game, rules, settings, information });

const voteOf = (room: string, start: string, seat: number) =>
  ({ kind: 'START_VOTE', room, start, seat }) satisfies Body;

/** Collects one signature of each seat in the roster under the same START. */
export class Agreement {
  private readonly signatures = new Map<number, string>();

  private constructor(
    private readonly port: SignaturePort,
    private readonly trust: Trust,
    readonly offer: Offer,
    readonly id: string,
  ) {}

  /** Null if this seat has signed another START for the same match and roster. */
  static async propose(
    port: SignaturePort,
    trust: Trust,
    roster: Roster,
    authority: number,
    terms: Terms,
    votes: VoteStore,
  ): Promise<Agreement | null> {
    const start: Start = {
      kind: 'START',
      room: trust.room,
      match: trust.match,
      roster: await bodyHash(port.sha256, roster.body),
      ...onlyTerms(terms),
      authority,
    };
    const id = await startHash(port.sha256, start);
    if (!(await votes.claim({ ...trustOf(start), start: id }))) return null;
    const agreement = new Agreement(port, trust, { start, roster }, id);
    const vote = await signBody(port, voteOf(trust.room, id, authority));
    agreement.signatures.set(authority, vote.sig);
    return agreement;
  }

  /** Returns the certificate once the last signature is there. */
  async add(vote: Signed<Body<'START_VOTE'>>): Promise<Uint8Array | null> {
    const { start, roster } = this.offer;
    const { seat } = vote.body;
    const { members } = roster.body;
    const key = members.find((member) => member.seat === seat)?.signingKey;
    const expected = voteOf(this.trust.room, this.id, seat);
    if (
      !key ||
      canonical(vote.body) !== canonical(expected) ||
      !(await this.port.verify(
        key,
        decodeHex(vote.sig),
        signingBytes(expected),
      ))
    )
      return null;
    this.signatures.set(seat, vote.sig);
    const signatures = members.flatMap(({ seat }) => {
      const sig = this.signatures.get(seat);
      return sig ? [{ seat, sig }] : [];
    });
    return signatures.length === members.length
      ? encodeWire({ kind: 'START_CERTIFICATE', start, roster, signatures })
      : null;
  }
}

const trustOf = ({ room, match, roster }: Start) => ({ room, match, roster });

/**
 * Signs a START only for this match, this room's roster, this seat's own key and the terms that its
 * player accepted, and only one for each match and roster. The vote is stored before it is signed.
 */
export async function voteStart(
  port: SignaturePort,
  trust: Trust,
  { start, roster }: Offer,
  me: { readonly seat: number; readonly signingKey: string },
  { terms, authority }: Accepted,
  votes: VoteStore,
): Promise<Signed<Body<'START_VOTE'>> | null> {
  const known = await authenticate(encodeWire(roster), port, trust);
  if (
    !known ||
    roster.body.kind !== 'ROSTER' ||
    start.room !== trust.room ||
    start.match !== trust.match ||
    start.authority !== authority ||
    !sameTerms(start, terms) ||
    start.roster !== (await bodyHash(port.sha256, roster.body)) ||
    !roster.body.members.some(
      ({ seat, signingKey }) =>
        seat === me.seat && signingKey === me.signingKey,
    )
  )
    return null;
  const id = await startHash(port.sha256, start);
  if (!(await votes.claim({ ...trustOf(start), start: id }))) return null;
  return signBody(port, voteOf(trust.room, id, me.seat));
}

export async function verifyStart(
  port: SignaturePort,
  trust: Trust,
  wire: Uint8Array,
): Promise<VerifiedStart | null> {
  const packet = await authenticate(wire, port, trust);
  return packet && asVerifiedStart(packet);
}
