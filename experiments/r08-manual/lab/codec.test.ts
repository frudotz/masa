import assert from "node:assert/strict";
import { test } from "node:test";
import { crc32 } from "node:zlib";
import fc from "fast-check";
import { CodecError, decode, encode, MAX_CODE } from "../src/codec.ts";
import { exchange, fixture, sets } from "./fixtures.ts";

function rejects(input: string, error?: string) {
  try {
    decode(input);
    return false;
  } catch (failure) {
    return (
      failure instanceof CodecError && (!error || failure.message === error)
    );
  }
}

function framed(payload: Buffer) {
  const size = Buffer.alloc(2);
  const crc = Buffer.alloc(4);
  size.writeUInt16BE(payload.length);
  crc.writeUInt32BE(crc32(payload));
  return "M1." + Buffer.concat([size, payload, crc]).toString("base64url");
}

test("rebuilds offers and both answer roles for each candidate family and SCTP settings", () => {
  for (const setup of ["actpass", "active", "passive"] as const) {
    for (const candidates of Object.values(sets)) {
      const code = encode(fixture(candidates, setup, 0), exchange);
      const decoded = decode(code);
      assert.equal(
        decoded.description.type,
        setup === "actpass" ? "offer" : "answer",
      );
      assert.equal(decoded.candidates.length, candidates.length);
      assert.ok(decoded.description.sdp?.includes("a=max-message-size:0\r\n"));
      assert.ok(encode(decoded.description, decoded.session) === code);
    }
  }
  const decoded = decode(
    encode(fixture(sets["dual-stack, mDNS and STUN"]), exchange),
  );
  assert.deepEqual(decoded.candidates, ["mdns", "ipv6", "srflx", "srflx"]);
});

test("truncation, whitespace, corruption, bounds and template-only input", () => {
  const input = fixture(sets["two interfaces, dual-stack and STUN"]);
  const code = encode(input, exchange);
  assert.ok(
    encode(decode(" \r\n" + code + "\r\n ").description, exchange) === code,
  );
  assert.ok(rejects(code.match(/.{1,41}/g)!.join("\r\n \t"), "wrapped-code"));
  assert.ok(rejects(code.slice(0, -1), "truncated-code"));
  assert.ok(rejects(code.slice(0, -40), "truncated-code"));
  assert.ok(rejects("M2." + code.slice(3), "unsupported-version"));
  assert.ok(rejects(code + "=", "invalid-code"));
  assert.ok(rejects(code + "\u200B", "invalid-code"));
  assert.ok(rejects("x".repeat(MAX_CODE + 1), "code-too-large"));
  assert.ok(rejects(" ".repeat(2 * MAX_CODE) + code, "code-too-large"));
  assert.ok(rejects(input.sdp, "invalid-code"));
  assert.throws(
    () => encode(fixture(Array(17).fill(sets["one IPv4 host"][0])), exchange),
    { message: "too-many-candidates" },
  );
  for (const candidate of [
    "1 1 UDP 1 x.invalid 1 typ host",
    "1 2 UDP 1 192.0.2.10 1 typ host",
    "1 1 UDP 1 192.0.2.10 1 typ relay",
    "1 1 UDP 1 192.0.2.10 65536 typ host",
    "1 1 UDP 1 2001:db8:::1 1 typ host",
    "1 1 UDP 1 192.0.2.10 5000 typ srflx",
  ])
    assert.throws(() => encode(fixture([candidate]), exchange), {
      message: "unsupported-description",
    });
});

test("2,000 arbitrary strings reject safely", () => {
  fc.assert(
    fc.property(fc.string({ unit: "binary", maxLength: 5000 }), (value) =>
      rejects(value),
    ),
    { numRuns: 2000 },
  );
});

test("2,000 hostile frames with checksums and invalid internal fields reject safely", () => {
  const normal = Buffer.from(
    encode(fixture(sets["one mDNS host"]), exchange).slice(3),
    "base64url",
  ).subarray(2, -4);
  const variants = [
    (bytes: Buffer) => {
      bytes[0] = 99;
      return bytes;
    },
    (bytes: Buffer) => {
      bytes[18] = 13;
      return bytes;
    },
    (bytes: Buffer) => {
      bytes[18] = 255;
      return bytes;
    },
    (bytes: Buffer) => {
      bytes[17] = 0;
      return bytes;
    },
    (bytes: Buffer) => {
      bytes[85] = 255;
      return bytes;
    },
    (bytes: Buffer) => Buffer.concat([bytes, Buffer.of(0)]),
    (bytes: Buffer) => bytes.subarray(0, -1),
    (bytes: Buffer) =>
      Buffer.concat([
        bytes.subarray(0, 18),
        Buffer.of(0xef, 0xbb, 0xbf),
        bytes.subarray(18),
      ]),
  ];
  fc.assert(
    fc.property(
      fc.nat({ max: variants.length - 1 }),
      fc.uint8Array({ minLength: 16, maxLength: 16 }),
      (which, randomId) => {
        const bytes = Buffer.from(normal);
        bytes.set(randomId, 1);
        return rejects(framed(variants[which](bytes)));
      },
    ),
    { numRuns: 2000 },
  );
});

test("1,500 valid candidate mixtures round-trip and every single-character payload mutation fails", () => {
  const examples = [...new Set(Object.values(sets).flat())];
  fc.assert(
    fc.property(
      fc.array(fc.constantFrom(...examples.keys()), { maxLength: 16 }),
      fc.nat({ max: 0xffffffff }),
      fc.nat(),
      (indices, max, position) => {
        const candidates = indices.map((index) => examples[index]);
        const code = encode(fixture(candidates, "active", max), exchange);
        const decoded = decode(code);
        const index = 3 + (position % (code.length - 3));
        const changed =
          code.slice(0, index) +
          (code[index] === "A" ? "B" : "A") +
          code.slice(index + 1);
        return (
          encode(decoded.description, decoded.session) === code &&
          decoded.candidates.length === candidates.length &&
          rejects(changed)
        );
      },
    ),
    { numRuns: 1500 },
  );
});
