import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";

export type Json = null | boolean | number | string | readonly Json[] | { readonly [key: string]: Json };

export const HASH_VERSION = "r05-json-i1-sha256-v1";
const encoder = new TextEncoder();

export function canonical(value: unknown): string {
  return encode(value, new Set());
}

function encode(value: unknown, ancestors: Set<object>): string {
  if (value === null || typeof value === "string" || typeof value === "boolean") {
    return JSON.stringify(value);
  }
  if (typeof value === "number" && Number.isSafeInteger(value) && !Object.is(value, -0)) {
    return String(value);
  }
  if (typeof value !== "object" || value === null || ancestors.has(value)) {
    throw new TypeError("Expected acyclic integer JSON data");
  }
  ancestors.add(value);
  let result: string;
  if (Array.isArray(value) && Reflect.ownKeys(value).length === value.length + 1) {
    const items = Array.from({ length: value.length }, (_, index) => encode(dataValue(value, String(index)), ancestors));
    result = "[" + items.join(",") + "]";
  } else if (Object.getPrototypeOf(value) === Object.prototype) {
    const keys = Object.keys(value).sort();
    if (keys.length !== Reflect.ownKeys(value).length) throw new TypeError("Expected enumerable JSON data");
    const entries = keys.map((key) => JSON.stringify(key) + ":" + encode(dataValue(value, key), ancestors));
    result = "{" + entries.join(",") + "}";
  } else {
    throw new TypeError("Expected plain integer JSON data");
  }
  ancestors.delete(value);
  return result;
}

function dataValue(object: object, key: string): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(object, key);
  if (!descriptor?.enumerable || !Object.hasOwn(descriptor, "value")) {
    throw new TypeError("Expected a JSON data property");
  }
  return descriptor.value;
}

export function canonicalBytes(value: unknown): Uint8Array {
  return encoder.encode(canonical(value));
}

export function parseCanonical(bytes: Uint8Array): Json {
  const source = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  const value: unknown = JSON.parse(source);
  if (canonical(value) !== source) throw new TypeError("Expected canonical JSON bytes");
  return value as Json;
}

export function hash(domain: string, value: Json): string {
  return HASH_VERSION + ":" + bytesToHex(sha256(canonicalBytes([HASH_VERSION, domain, value])));
}

export function freezeJson<T extends Json>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freezeJson(child);
    Object.freeze(value);
  }
  return value;
}
