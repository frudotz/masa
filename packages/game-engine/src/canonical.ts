import type { Json } from '@masa/game-sdk';

export const HASH_VERSION = 'masa-json-i1-sha256-v1';
export const MAX_CANONICAL_DEPTH = 64;

export type Sha256 = (bytes: Uint8Array<ArrayBuffer>) => Promise<Uint8Array>;

export function canonical(value: unknown): string {
  return encode(value, new Set(), 0);
}

function encode(value: unknown, ancestors: Set<object>, depth: number): string {
  if (depth > MAX_CANONICAL_DEPTH) throw new TypeError('JSON nesting limit');
  if (value === null || typeof value === 'string' || typeof value === 'boolean')
    return JSON.stringify(value);
  if (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    !Object.is(value, -0)
  )
    return String(value);
  if (typeof value !== 'object' || ancestors.has(value))
    throw new TypeError('Expected acyclic integer JSON data');

  ancestors.add(value);
  let result: string;
  if (
    Array.isArray(value) &&
    Reflect.ownKeys(value).length === value.length + 1
  ) {
    const items: string[] = [];
    for (let index = 0; index < value.length; index++)
      items.push(encode(dataValue(value, String(index)), ancestors, depth + 1));
    result = '[' + items.join(',') + ']';
  } else if (Object.getPrototypeOf(value) === Object.prototype) {
    const keys = Object.keys(value).sort();
    if (keys.length !== Reflect.ownKeys(value).length)
      throw new TypeError('Expected enumerable JSON data');
    result =
      '{' +
      keys
        .map(
          (key) =>
            JSON.stringify(key) +
            ':' +
            encode(dataValue(value, key), ancestors, depth + 1),
        )
        .join(',') +
      '}';
  } else {
    throw new TypeError('Expected plain integer JSON data');
  }
  ancestors.delete(value);
  return result;
}

function dataValue(object: object, key: string): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(object, key);
  if (!descriptor?.enumerable || !Object.hasOwn(descriptor, 'value'))
    throw new TypeError('Expected a JSON data property');
  return descriptor.value;
}

// The URI codec supplies UTF-8 using only ECMAScript built-ins.
export function canonicalBytes(value: unknown): Uint8Array<ArrayBuffer> {
  const encoded = encodeURIComponent(canonical(value));
  const bytes = new Uint8Array(encoded.length);
  let length = 0;
  for (let index = 0; index < encoded.length; index++) {
    if (encoded[index] === '%') {
      bytes[length++] = Number.parseInt(
        encoded.slice(index + 1, index + 3),
        16,
      );
      index += 2;
    } else {
      bytes[length++] = encoded.charCodeAt(index);
    }
  }
  return bytes.subarray(0, length);
}

export function bytesToHex(bytes: Uint8Array): string {
  return bytes.reduce(
    (hex, byte) => hex + byte.toString(16).padStart(2, '0'),
    '',
  );
}

export function parseCanonical(bytes: Uint8Array): Json {
  const escaped = Array.from(
    bytes,
    (byte) => '%' + byte.toString(16).padStart(2, '0'),
  );
  const source = decodeURIComponent(escaped.join(''));
  const value: unknown = JSON.parse(source);
  if (canonical(value) !== source)
    throw new TypeError('Expected canonical JSON bytes');
  return value as Json;
}

export async function hash(
  sha256: Sha256,
  domain: string,
  value: Json,
): Promise<string> {
  const digest = await sha256(canonicalBytes([HASH_VERSION, domain, value]));
  if (digest.byteLength !== 32) throw new TypeError('Expected SHA-256 digest');
  return HASH_VERSION + ':' + bytesToHex(digest);
}

export function copyJson<T extends Json>(value: T): T {
  return freeze(JSON.parse(canonical(value)) as T);
}

function freeze<T extends Json>(value: T): T {
  if (value !== null && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}
