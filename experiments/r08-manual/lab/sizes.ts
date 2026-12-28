import QRCode from "qrcode";
import { encode, MAX_CODE } from "../src/codec.ts";
import { exchange, fixture, sets } from "./fixtures.ts";

const qr = (text: string) => {
  const { version, modules } = QRCode.create(
    [{ data: Buffer.from(text), mode: "byte" }],
    { errorCorrectionLevel: "M" },
  );
  return { bytes: Buffer.byteLength(text), version, modules: modules.size };
};
for (const [set, candidates] of Object.entries(sets)) {
  const code = encode(fixture(candidates), exchange);
  console.log(
    JSON.stringify({ set, candidates: candidates.length, ...qr(code) }),
  );
}
let capFits = true;
try {
  qr("a".repeat(MAX_CODE));
} catch {
  capFits = false;
}
console.log(
  JSON.stringify({
    set: "at protocol cap (byte mode)",
    bytes: MAX_CODE,
    fits: capFits,
  }),
);
