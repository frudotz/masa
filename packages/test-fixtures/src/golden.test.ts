import { webcrypto } from 'node:crypto';
import { expect, test } from 'vitest';
import expected from './golden.json';
import { goldenVectors, signatureRoundTrip } from './index';

const subtle = webcrypto.subtle as unknown as SubtleCrypto;

test('wire, signing and commitment bytes match the committed vectors', async () => {
  expect(await goldenVectors(subtle)).toEqual(expected);
});

test('raw P-256 signatures round-trip with a non-extractable key', async () => {
  expect(await signatureRoundTrip(subtle)).toBe(true);
});
