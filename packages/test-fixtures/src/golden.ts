import { bytesToHex, canonicalBytes, hash } from '@masa/game-engine';
import {
  diceCommitment,
  encodeRelay,
  encodeWire,
  fleetCommitment,
  generateRoomKey,
  signingBytes,
  webCryptoP256,
} from '@masa/protocol';
import { fakeSecret, wireExamples } from './wire-examples';

/** Everything that must be byte-identical in every engine. Uses only WebCrypto and ECMAScript. */
export async function goldenVectors(
  subtle: SubtleCrypto,
): Promise<Record<string, string>> {
  const { sha256 } = webCryptoP256(subtle);
  const digest = async (bytes: Uint8Array<ArrayBuffer>) =>
    bytesToHex(await sha256(bytes));
  const vectors: Record<string, string> = {};
  const examples = await wireExamples(sha256);
  for (const [kind, message] of Object.entries(examples)) {
    vectors['wire ' + kind] = await digest(encodeWire(message));
    if ('body' in message)
      vectors['signing ' + kind] = await digest(signingBytes(message.body));
  }
  const action = examples.ACTION;
  if (!action || !('body' in action) || action.body.kind !== 'ACTION')
    throw new Error('Missing signed ACTION fixture');
  vectors['wire ACTION bytes'] = bytesToHex(encodeWire(action));
  vectors['signing ACTION bytes'] = bytesToHex(signingBytes(action.body));
  const unicode = {
    ş: 'İığ\u2028🎲',
    z: [0, -7, Number.MAX_SAFE_INTEGER],
    a: { é: true, e: null },
    '\ud83c\udfb2': '"\\\u0001',
  } as const;
  vectors['unicode and key order bytes'] = bytesToHex(canonicalBytes(unicode));
  vectors['unicode and key order'] = await hash(sha256, 'golden', unicode);
  const start = await hash(sha256, 'golden', 'start');
  vectors['dice commitment'] = await diceCommitment(
    sha256,
    start,
    3,
    fakeSecret,
  );
  vectors['fleet commitment'] = await fleetCommitment(
    sha256,
    start,
    1,
    [[0, 1, 2]],
    fakeSecret,
  );
  vectors['relay frame'] = bytesToHex(
    encodeRelay({
      epoch: 2,
      from: 0,
      to: 255,
      records: [new Uint8Array(28).fill(1), new Uint8Array(30).fill(2)],
    }),
  );
  return vectors;
}

/** P-256 signatures are random, so engines prove a round trip instead of equal bytes. */
export async function signatureRoundTrip(
  subtle: SubtleCrypto,
): Promise<boolean> {
  const pair = await generateRoomKey(subtle);
  const port = webCryptoP256(subtle, pair.privateKey);
  const key = bytesToHex(
    new Uint8Array(await subtle.exportKey('raw', pair.publicKey)),
  );
  const bytes = new Uint8Array([1, 2, 3]);
  const signature = Uint8Array.from(await port.sign(bytes));
  return (
    !pair.privateKey.extractable &&
    signature.length === 64 &&
    (await port.verify(key, signature, bytes)) &&
    !(await port.verify(key, signature, new Uint8Array([1, 2, 4])))
  );
}
