import { bytesToHex, canonicalBytes, hash } from '@masa/game-engine';
import type { Sha256 } from '@masa/game-engine';
import type { Json } from '@masa/game-sdk';
import { encodeWire, parseWire, WIRE_VERSION } from './schema';
import type { Body, Message, Signed, WireMessage } from './schema';

export interface SignaturePort {
  readonly sha256: Sha256;
  sign(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array>;
  verify(
    key: string,
    signature: Uint8Array<ArrayBuffer>,
    bytes: Uint8Array<ArrayBuffer>,
  ): Promise<boolean>;
}

const algorithm = { name: 'ECDSA', hash: 'SHA-256' };
const p256 = { name: 'ECDSA', namedCurve: 'P-256' };

export const decodeHex = (value: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(value.match(/../g) ?? [], (pair) =>
    Number.parseInt(pair, 16),
  );

/** Pass SubtleCrypto explicitly. Each signing key is non-extractable and room/session scoped. */
export function webCryptoP256(
  subtle: SubtleCrypto,
  signingKey?: CryptoKey,
): SignaturePort {
  return {
    sha256: async (bytes) =>
      new Uint8Array(await subtle.digest('SHA-256', bytes)),
    async sign(bytes) {
      if (
        signingKey?.type !== 'private' ||
        signingKey.extractable ||
        signingKey.algorithm.name !== p256.name ||
        (signingKey.algorithm as { namedCurve?: string }).namedCurve !==
          p256.namedCurve
      )
        throw new TypeError('Expected a non-extractable P-256 private key');
      return new Uint8Array(await subtle.sign(algorithm, signingKey, bytes));
    },
    async verify(key, signature, bytes) {
      const publicKey = await subtle.importKey(
        'raw',
        decodeHex(key),
        p256,
        false,
        ['verify'],
      );
      return subtle.verify(algorithm, publicKey, signature, bytes);
    },
  };
}

export function generateRoomKey(subtle: SubtleCrypto): Promise<CryptoKeyPair> {
  return subtle.generateKey(p256, false, ['sign', 'verify']);
}

export function signingBytes(body: Body): Uint8Array<ArrayBuffer> {
  return canonicalBytes(['masa-wire-signature', WIRE_VERSION, body]);
}

export function bodyHash(sha256: Sha256, body: Body): Promise<string> {
  return hash(sha256, 'wire-body', [WIRE_VERSION, body]);
}

export function startHash(
  sha256: Sha256,
  start: Message<'START_CERTIFICATE'>['start'],
): Promise<string> {
  return hash(sha256, 'wire-start', [WIRE_VERSION, start]);
}

export function consentsHash(
  sha256: Sha256,
  certificate: Message<'CONSENT_CERTIFICATE'>,
): Promise<string> {
  return hash(
    sha256,
    'wire-consents',
    certificate.consents.map(({ body }) => body),
  );
}

export function openingHash(
  sha256: Sha256,
  certificate: Message<'BASE_CERTIFICATE'>,
): Promise<string> {
  const { room, start, epoch, grant, tip } = certificate;
  return hash(sha256, 'wire-opening', [room, start, epoch, grant, tip]);
}

function checkedBody<B extends Body>(body: B): B {
  const encoded = encodeWire({ body, sig: '0'.repeat(128) });
  const parsed = parseWire(encoded)?.payload;
  if (!parsed || !('body' in parsed))
    throw new TypeError('Invalid signed body');
  return parsed.body as B;
}

/** The epoch adapter must release VOTE, CONSENT, BASE and authority ENTRY via the durable outbox. */
export async function signBody<B extends Body>(
  port: SignaturePort,
  input: B,
): Promise<Signed<B>> {
  const body = checkedBody(input);
  const signature = await port.sign(signingBytes(body));
  if (signature.length !== 64)
    throw new TypeError('Expected raw P-256 signature');
  return Object.freeze({ body, sig: bytesToHex(signature) });
}

const verifiedBrand: unique symbol = Symbol('verified-wire');
export type Verified<M extends WireMessage = WireMessage> = {
  readonly [verifiedBrand]: true;
  readonly message: M;
  /** For signed bodies and proposals, the canonical body hash. */
  readonly id: string;
  /** For start and base certificates, the sender-independent opening id. */
  readonly opening?: string;
};
export type VerifiedStart = Verified<Message<'START_CERTIFICATE'>>;

export type RoomTrust = {
  readonly room: string;
  /** The authenticated room-service signing key, pinned outside wire input. */
  readonly roomKey: string;
  /** An authenticated START for this room. Reconnects do not change these signing keys. */
  readonly start?: VerifiedStart;
};

const ordered = (seats: readonly number[]): boolean =>
  seats.every(
    (seat, index) => index === 0 || seat > (seats[index - 1] ?? seat),
  );

/** Parse first, then authenticate against pinned room/session identity. Membership is checked by the reducer. */
export async function authenticate(
  bytes: Uint8Array,
  port: SignaturePort,
  trust: RoomTrust,
): Promise<Verified | null> {
  const payload = parseWire(bytes)?.payload;
  if (!payload) return null;
  try {
    const metadata = await new Verification(port, trust).check(payload);
    return metadata
      ? Object.freeze({
          [verifiedBrand]: true as const,
          message: payload,
          ...metadata,
        })
      : null;
  } catch {
    return null;
  }
}

class Verification {
  constructor(
    private readonly port: SignaturePort,
    private readonly trust: RoomTrust,
  ) {}

  private verify(key: string | undefined, signed: Signed): Promise<boolean> {
    return key
      ? this.port.verify(key, decodeHex(signed.sig), signingBytes(signed.body))
      : Promise.resolve(false);
  }

  private seatKey(seat: number): string | undefined {
    return this.trust.start?.message.roster.body.members.find(
      (member) => member.seat === seat,
    )?.signingKey;
  }

  private inMatch(room: string, start: string): boolean {
    return (
      room === this.trust.room &&
      this.trust.start?.id === start &&
      this.trust.start.message.start.room === room
    );
  }

  private signed(signed: Signed): Promise<boolean> {
    const body = signed.body;
    if (body.room !== this.trust.room) return Promise.resolve(false);
    if (body.kind === 'ROSTER') return this.verify(this.trust.roomKey, signed);
    if (!this.inMatch(body.room, body.start)) return Promise.resolve(false);
    if (body.kind === 'GRANT') return this.verify(this.trust.roomKey, signed);
    return this.verify(this.seatKey(body.seat), signed);
  }

  private async startCertificate(
    message: Message<'START_CERTIFICATE'>,
  ): Promise<string | null> {
    const { roster, start, signatures } = message;
    if (
      start.room !== this.trust.room ||
      roster.body.room !== start.room ||
      !ordered(roster.body.members.map((member) => member.seat)) ||
      new Set(roster.body.members.map((member) => member.signingKey)).size !==
        roster.body.members.length ||
      !roster.body.members.some((member) => member.seat === start.authority) ||
      !(await this.signed(roster)) ||
      start.roster !== (await bodyHash(this.port.sha256, roster.body))
    )
      return null;
    const id = await startHash(this.port.sha256, start);
    if (this.trust.start && this.trust.start.id !== id) return null;
    if (signatures.length !== roster.body.members.length) return null;
    const checks = await Promise.all(
      roster.body.members.map((member, index) => {
        const endorsement = signatures[index];
        return (
          endorsement?.seat === member.seat &&
          this.verify(member.signingKey, {
            body: {
              kind: 'START_VOTE',
              room: start.room,
              start: id,
              seat: member.seat,
            },
            sig: endorsement.sig,
          })
        );
      }),
    );
    return checks.every(Boolean) ? id : null;
  }

  private async consents(
    message: Message<'CONSENT_CERTIFICATE'>,
  ): Promise<boolean> {
    const first = message.consents[0]?.body;
    if (!first || !ordered(message.consents.map(({ body }) => body.seat)))
      return false;
    return (
      await Promise.all(
        message.consents.map((signed) => {
          const body = signed.body;
          return (
            body.room === first.room &&
            body.start === first.start &&
            body.epoch === first.epoch &&
            body.removed === first.removed &&
            body.removed !== body.seat &&
            this.signed(signed)
          );
        }),
      )
    ).every(Boolean);
  }

  private async quorum(
    message: Message<'BASE_CERTIFICATE' | 'VOTE_CERTIFICATE'>,
  ): Promise<boolean> {
    const { room, start, epoch, tip, signatures } = message;
    if (
      !this.inMatch(room, start) ||
      !ordered(signatures.map(({ seat }) => seat))
    )
      return false;
    return (
      await Promise.all(
        signatures.map(({ seat, sig }) =>
          this.verify(this.seatKey(seat), {
            body:
              message.kind === 'BASE_CERTIFICATE'
                ? {
                    kind: 'BASE',
                    room,
                    start,
                    epoch,
                    seat,
                    tip,
                    grant: message.grant,
                  }
                : { kind: 'VOTE', room, start, epoch, seat, tip },
            sig,
          }),
        ),
      )
    ).every(Boolean);
  }

  async check(
    message: WireMessage,
  ): Promise<{ id: string; opening?: string } | null> {
    const digest = (domain: string, value: Json) =>
      hash(this.port.sha256, domain, value);
    if ('body' in message) {
      return (await this.signed(message))
        ? { id: await bodyHash(this.port.sha256, message.body) }
        : null;
    }
    switch (message.kind) {
      case 'START_CERTIFICATE': {
        const id = await this.startCertificate(message);
        return id ? { id, opening: id } : null;
      }
      case 'VOTE_CERTIFICATE':
        return (await this.quorum(message)) ? { id: message.tip.hash } : null;
      case 'BASE_CERTIFICATE': {
        if (!(await this.quorum(message))) return null;
        const opening = await openingHash(this.port.sha256, message);
        return { id: opening, opening };
      }
      case 'CONSENT_CERTIFICATE':
        return (await this.consents(message))
          ? { id: await consentsHash(this.port.sha256, message) }
          : null;
      case 'EPOCH_GRANT': {
        const { grant, certificate } = message;
        if (
          !(await this.signed(grant)) ||
          !(await this.consents(certificate)) ||
          grant.body.consents !==
            (await consentsHash(this.port.sha256, certificate))
        )
          return null;
        return { id: await bodyHash(this.port.sha256, grant.body) };
      }
      case 'PROPOSAL': {
        const body = message.entry.body;
        if (
          !this.inMatch(body.room, body.start) ||
          !(await this.signed(message.entry))
        )
          return null;
        if (message.prior.kind === 'START_PROOF') {
          const start = this.trust.start;
          if (
            !start ||
            start.id !== message.prior.start ||
            start.message.signatures.length !==
              message.prior.signatures.length ||
            !(
              await Promise.all(
                message.prior.signatures.map(
                  ({ seat, sig }, index) =>
                    start.message.signatures[index]?.seat === seat &&
                    this.verify(this.seatKey(seat), {
                      body: {
                        kind: 'START_VOTE',
                        room: body.room,
                        start: body.start,
                        seat,
                      },
                      sig,
                    }),
                ),
              )
            ).every(Boolean)
          )
            return null;
        } else if (!(await this.quorum(message.prior))) return null;
        if (message.action) {
          const action = message.action.body;
          if (
            body.room !== action.room ||
            body.start !== action.start ||
            body.epoch !== action.epoch ||
            body.revision !== action.revision ||
            body.previous !== action.previous ||
            body.input !== (await bodyHash(this.port.sha256, action)) ||
            !(await this.signed(message.action))
          )
            return null;
        }
        return { id: await bodyHash(this.port.sha256, body) };
      }
      case 'VIEW':
      case 'SYNC':
        // The transport must bind these to the authenticated connection and expected audience.
        return this.inMatch(message.room, message.start)
          ? { id: await digest('wire-message', message) }
          : null;
    }
  }
}

export function asVerifiedStart(value: Verified): VerifiedStart | null {
  const message = value.message;
  return 'kind' in message && message.kind === 'START_CERTIFICATE'
    ? { ...value, message }
    : null;
}
