import { ALL, pack, unpack } from "./wire.ts";
const utf8 = new TextEncoder();
const subtle = crypto.subtle;
export const identity = () =>
  subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, [
    "deriveBits",
  ]);
export const pub = (pair: CryptoKeyPair) =>
  subtle.exportKey("raw", pair.publicKey);

// Fresh ECDH identity per connection generation, distinct from vote keys.
// Create exactly one cipher per seat pair per generation. Never restore a
// private key with reset counters. Re-key both directions on replacement.
async function direction(
  secret: CryptoKey,
  room: string,
  epoch: number,
  from: number,
  to: number,
) {
  const context = utf8.encode(
    JSON.stringify(["R07/v1", room, epoch, from, to]),
  );
  const key = await subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: utf8.encode(room), info: context },
    secret,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
  let sequence = 0n;
  const params = (iv: Uint8Array<ArrayBuffer>, broadcast: boolean) => ({
    name: "AES-GCM",
    iv,
    additionalData: new Uint8Array([...context, Number(broadcast)]),
  });
  return {
    async seal(data: Uint8Array<ArrayBuffer>, broadcast: boolean) {
      if (sequence >= 0xffffffffn) throw Error("rekey");
      const iv = new Uint8Array(12);
      new DataView(iv.buffer).setBigUint64(4, ++sequence);
      const ct = await subtle.encrypt(params(iv, broadcast), key, data);
      return new Uint8Array([...iv, ...new Uint8Array(ct)]);
    },
    async open(record: Uint8Array<ArrayBuffer>, broadcast: boolean) {
      const plain = await subtle.decrypt(
        params(record.slice(0, 12), broadcast),
        key,
        record.slice(12),
      );
      return new Uint8Array(plain);
    },
  };
}
export async function pair(
  room: string,
  epoch: number,
  me: number,
  peer: number,
  own: CryptoKeyPair,
  other: ArrayBuffer,
) {
  const publicKey = await subtle.importKey(
    "raw",
    other,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );
  const secret = await subtle.importKey(
    "raw",
    await subtle.deriveBits(
      { name: "ECDH", public: publicKey },
      own.privateKey,
      256,
    ),
    "HKDF",
    false,
    ["deriveKey"],
  );
  const [tx, rx] = await Promise.all([
    direction(secret, room, epoch, me, peer),
    direction(secret, room, epoch, peer, me),
  ]);
  return { seal: tx.seal, open: rx.open };
}
export type Peer = Awaited<ReturnType<typeof pair>>;
export async function endpoint(
  room: string,
  epoch: number,
  seat: number,
  own: CryptoKeyPair,
  roster: ArrayBuffer[],
) {
  const peers = new Map<number, Peer>();
  const others = roster
    .map((_, i) => i)
    .filter((i) => i !== seat && (!seat || !i));
  await Promise.all(
    others.map(async (i) =>
      peers.set(i, await pair(room, epoch, seat, i, own, roster[i])),
    ),
  );
  return {
    async send(to: number, plain: Uint8Array<ArrayBuffer>) {
      const list = to === ALL && seat === 0 ? others : [to];
      return pack(
        epoch,
        to,
        await Promise.all(
          list.map((i) => peers.get(i)!.seal(plain, to === ALL)),
        ),
      );
    },
    async receive(buf: ArrayBuffer) {
      const f = unpack(buf);
      if (
        f.epoch !== epoch ||
        (f.to !== seat && f.to !== ALL) ||
        f.records.length !== 1 ||
        !peers.has(f.from)
      )
        throw Error("context");
      return peers.get(f.from)!.open(f.records[0], f.to === ALL);
    },
  };
}
