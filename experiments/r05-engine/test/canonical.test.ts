import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { canonical, canonicalBytes, HASH_VERSION, hash, parseCanonical } from "../src/canonical.ts";

it("fixes canonical UTF-8 bytes, ordering and versioned hash against an independent SHA-256", () => {
  const value = { "10": 10, "2": 2, "é": [true, null, "\ud800"], z: -1 };
  const expected = '{"10":10,"2":2,"z":-1,"é":[true,null,"\\ud800"]}';
  expect(canonical(value)).toBe(expected);
  expect(parseCanonical(canonicalBytes(value))).toEqual(value);
  const domain = "golden";
  const nodeDigest = createHash("sha256").update('["' + HASH_VERSION + '","golden",' + expected + ']').digest("hex");
  expect(hash(domain, value)).toBe(HASH_VERSION + ":" + nodeDigest);
  expect(hash("other", value)).not.toBe(hash(domain, value));
});

it("rejects noncanonical, noninteger and stateful data", () => {
  const cyclic: unknown[] = [];
  cyclic.push(cyclic);
  for (const value of [0.5, -0, Infinity, NaN, 2 ** 53, [undefined], Array(1), cyclic, new Map(),
    { get value() { throw new Error("Getter was evaluated"); } }, { [Symbol()]: 1 }]) {
    expect(() => canonical(value)).toThrow(TypeError);
  }
  const encoder = new TextEncoder();
  for (const text of ['{ "a":1}', '{"a":1,"a":1}', '{"b":1,"a":1}', "\ufeff[]", '"\\u0061"']) {
    expect(() => parseCanonical(encoder.encode(text))).toThrow();
  }
  expect(() => parseCanonical(Uint8Array.of(0xc3, 0x28))).toThrow();
});

it("keeps core source free of ambient time, randomness, DOM, I/O and dynamic module loading", () => {
  const directory = new URL("../src/", import.meta.url);
  const files = readdirSync(directory).filter((name) => name.endsWith(".ts"));
  expect(files).toContain("runtime.ts");
  const ambient = /\b(?:Date|Temporal|performance|random|crypto|document|window|self|navigator|fetch|XMLHttpRequest|WebSocket|WebTransport|RTCPeerConnection|Worker|process|global|globalThis|eval|Function|require|setTimeout|setInterval)\b/u;
  for (const file of files) {
    const source = readFileSync(new URL(file, directory), "utf8");
    expect(source, file).not.toMatch(ambient);
    expect(source, file).not.toMatch(/\bimport\s*\(/u);
    for (const [, target] of source.matchAll(/\b(?:from|import)\s*["']([^"']+)["']/gu)) {
      expect(
        target === "@noble/hashes/sha2.js" || target === "@noble/hashes/utils.js" ||
        (target?.startsWith("./") && files.includes(target.slice(2))),
        file + " imports " + target,
      ).toBe(true);
    }
  }
});
