import { decodeHex } from '@masa/protocol';

const encoder = new TextEncoder();
const { subtle } = globalThis.crypto;
const curve = { name: 'ECDH', namedCurve: 'P-256' };

export type RelayContext = {
  readonly room: string;
  readonly epoch: number;
  readonly me: number;
  readonly peer: number;
};
export type RelayCipher = {
  seal(
    plain: Uint8Array<ArrayBuffer>,
    broadcast: boolean,
  ): Promise<Uint8Array<ArrayBuffer>>;
  /** Null for a forged, replayed or foreign record. */
  open(
    record: Uint8Array,
    broadcast: boolean,
  ): Promise<Uint8Array<ArrayBuffer> | null>;
};

/**
 * Encryption between two seats over the relay (ADR-0006). `own` lives as long as one socket. Create
 * one cipher per own key, peer key and epoch: a second one would repeat its nonces.
 */
export async function relayCipher(
  { room, epoch, me, peer }: RelayContext,
  own: CryptoKeyPair,
  peerKey: string,
): Promise<RelayCipher> {
  const shared = await subtle.deriveBits(
    {
      name: 'ECDH',
      public: await subtle.importKey(
        'raw',
        decodeHex(peerKey),
        curve,
        false,
        [],
      ),
    },
    own.privateKey,
    256,
  );
  const secret = await subtle.importKey('raw', shared, 'HKDF', false, [
    'deriveKey',
  ]);
  const direction = async (from: number, to: number) => {
    const context = encoder.encode(
      JSON.stringify(['masa-relay-v1', room, epoch, from, to]),
    );
    const key = await subtle.deriveKey(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: encoder.encode(room),
        info: context,
      },
      secret,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    );
    const params = (iv: Uint8Array<ArrayBuffer>, broadcast: boolean) => ({
      name: 'AES-GCM',
      iv,
      additionalData: new Uint8Array([...context, Number(broadcast)]),
    });
    return { key, params };
  };
  const [out, back] = await Promise.all([
    direction(me, peer),
    direction(peer, me),
  ]);
  let sent = 0n;
  let received = 0n;
  return {
    async seal(plain, broadcast) {
      const iv = new Uint8Array(12);
      new DataView(iv.buffer).setBigUint64(4, ++sent);
      const sealed = await subtle.encrypt(
        out.params(iv, broadcast),
        out.key,
        plain,
      );
      const record = new Uint8Array(iv.length + sealed.byteLength);
      record.set(iv);
      record.set(new Uint8Array(sealed), iv.length);
      return record;
    },
    async open(record, broadcast) {
      const iv = record.slice(0, 12);
      const counter = new DataView(iv.buffer).getBigUint64(4);
      if (counter <= received) return null;
      try {
        const plain = await subtle.decrypt(
          back.params(iv, broadcast),
          back.key,
          record.slice(12),
        );
        received = counter;
        return new Uint8Array(plain);
      } catch {
        return null;
      }
    },
  };
}
