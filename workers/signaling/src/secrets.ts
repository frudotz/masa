const encoder = new TextEncoder();
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

const random = (bytes: number) => crypto.getRandomValues(new Uint8Array(bytes));

/** Uppercase base32: 5 random bits per character. */
export const randomBase32 = (length: number): string =>
  Array.from(random(length), (byte) => BASE32[byte & 31]).join('');

/** 128 random bits as 22 base64url characters. */
export const randomSecret = (): string =>
  btoa(String.fromCharCode(...random(16)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');

export async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(text));
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}

/** Compares two hashes in constant time. */
export function same(left: string | null, right: string): boolean {
  if (left === null || left.length !== right.length) return false;
  return crypto.subtle.timingSafeEqual(
    encoder.encode(left),
    encoder.encode(right),
  );
}

export const byteLength = (text: string): number => encoder.encode(text).length;
