// DataView fields are big endian. Byte 4 is reserved for the DO's sender stamp.
export const MAX = 4096;
export const ALL = 255;
export const HEADER = 6;
export function pack(epoch: number, to: number, records: Uint8Array[]) {
  const out = new Uint8Array(
    HEADER + records.reduce((s, r) => s + 2 + r.length, 0),
  );
  if (out.length > MAX) throw Error("size");
  const view = new DataView(out.buffer);
  view.setUint32(0, epoch);
  out[4] = ALL;
  out[5] = to;
  let i = HEADER;
  for (const r of records) {
    view.setUint16(i, r.length);
    out.set(r, i + 2);
    i += 2 + r.length;
  }
  return out;
}
export function unpack(buffer: ArrayBuffer) {
  if (buffer.byteLength > MAX || buffer.byteLength < HEADER)
    throw Error("size");
  const view = new DataView(buffer);
  const records: Uint8Array<ArrayBuffer>[] = [];
  let offset = HEADER;
  while (offset < buffer.byteLength) {
    if (offset + 2 > buffer.byteLength || records.length >= 3)
      throw Error("format");
    const length = view.getUint16(offset);
    offset += 2;
    if (length < 28 || offset + length > buffer.byteLength)
      throw Error("format");
    records.push(new Uint8Array(buffer, offset, length));
    offset += length;
  }
  return {
    epoch: view.getUint32(0),
    from: view.getUint8(4),
    to: view.getUint8(5),
    records,
  };
}
