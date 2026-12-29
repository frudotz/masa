export const RELAY_FRAME_LIMIT = 4096;
export const RELAY_BROADCAST = 255;
const header = 6;
const overhead = 30;
/** The most people of any game (color-cards), and the seats of a room. */
export const RELAY_SEATS = 6;

function seat(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value < RELAY_SEATS;
}

export function relayPayloadLimit(recipients: number): number {
  if (
    !Number.isInteger(recipients) ||
    recipients < 1 ||
    recipients >= RELAY_SEATS
  )
    throw new TypeError('Invalid relay recipient count');
  return Math.floor((RELAY_FRAME_LIMIT - header) / recipients) - overhead;
}

export type RelayFrame = {
  readonly epoch: number;
  readonly from: number;
  readonly to: number;
  /** Opaque nonce + ciphertext + GCM tag records; broadcast recipients use ascending seat order. */
  readonly records: readonly Uint8Array[];
};

function validHeader(frame: RelayFrame): boolean {
  return (
    Number.isInteger(frame.epoch) &&
    frame.epoch >= 1 &&
    frame.epoch <= 0xffff_ffff &&
    (frame.from === RELAY_BROADCAST || seat(frame.from)) &&
    (frame.to === RELAY_BROADCAST
      ? frame.records.length >= 1 && frame.records.length < RELAY_SEATS
      : seat(frame.to) && frame.from !== frame.to && frame.records.length === 1)
  );
}

export function encodeRelay(frame: RelayFrame): Uint8Array<ArrayBuffer> {
  if (
    !validHeader(frame) ||
    frame.records.some((record) => record.length < overhead - 2)
  )
    throw new TypeError('Invalid relay header or record');
  const size =
    header +
    frame.records.reduce((total, record) => total + 2 + record.length, 0);
  if (size > RELAY_FRAME_LIMIT)
    throw new TypeError('Relay frame exceeds 4 KiB');
  const bytes = new Uint8Array(size);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, frame.epoch);
  bytes[4] = frame.from;
  bytes[5] = frame.to;
  let offset = header;
  for (const record of frame.records) {
    view.setUint16(offset, record.length);
    bytes.set(record, offset + 2);
    offset += 2 + record.length;
  }
  return bytes;
}

export function parseRelay(bytes: Uint8Array): RelayFrame | null {
  if (bytes.length < header + overhead || bytes.length > RELAY_FRAME_LIMIT)
    return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const records: Uint8Array[] = [];
  let offset = header;
  while (offset < bytes.length) {
    if (records.length >= RELAY_SEATS - 1 || offset + 2 > bytes.length)
      return null;
    const size = view.getUint16(offset);
    offset += 2;
    if (size < overhead - 2 || offset + size > bytes.length) return null;
    records.push(bytes.slice(offset, offset + size));
    offset += size;
  }
  const frame = {
    epoch: view.getUint32(0),
    from: view.getUint8(4),
    to: view.getUint8(5),
    records,
  };
  return validHeader(frame) ? frame : null;
}

/** Client to room only. The room replaces this marker with the authenticated seat as usual. */
export const RELAY_IDLE = 254;
export function idleRelay(frame: RelayFrame): Uint8Array<ArrayBuffer> {
  const bytes = encodeRelay(frame);
  bytes[4] = RELAY_IDLE;
  return bytes;
}
