import { WIRE_LIMITS } from '@masa/protocol';

/** One JSON message: a wire message of the protocol, or a small note between two clients. */
export type Item = Uint8Array<ArrayBuffer>;
const HEAD = 2;
export const PACKET_BYTES = HEAD + WIRE_LIMITS.bytes;

/** Joins items into as few packets as fit `limit`. An item is never split. */
export function pack(items: readonly Item[], limit: number): Item[] {
  const groups: Item[][] = [];
  let size = Infinity;
  for (const item of items) {
    const length = HEAD + item.length;
    if (length > limit) throw new RangeError('Message exceeds the path limit');
    if (size + length > limit) {
      groups.push([]);
      size = 0;
    }
    groups.at(-1)!.push(item);
    size += length;
  }
  return groups.map((group) => {
    const packet = new Uint8Array(
      group.reduce((sum, item) => sum + HEAD + item.length, 0),
    );
    const view = new DataView(packet.buffer);
    let offset = 0;
    for (const item of group) {
      view.setUint16(offset, item.length);
      packet.set(item, offset + HEAD);
      offset += HEAD + item.length;
    }
    return packet;
  });
}

/** Null if the lengths do not add up. */
export function unpack(packet: Uint8Array): Item[] | null {
  const view = new DataView(packet.buffer, packet.byteOffset, packet.length);
  const items: Item[] = [];
  let offset = 0;
  while (offset < packet.length) {
    if (offset + HEAD > packet.length) return null;
    const end = offset + HEAD + view.getUint16(offset);
    if (end > packet.length || end === offset + HEAD) return null;
    items.push(packet.slice(offset + HEAD, end));
    offset = end;
  }
  return items;
}
