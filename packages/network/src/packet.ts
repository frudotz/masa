import { WIRE_LIMITS } from '@masa/protocol';

/**
 * One message: a wire message of the protocol, a small note between two clients (both JSON, so the
 * first byte is `{`), or one of the two kinds below, whose first byte no JSON begins with.
 */
export type Item = Uint8Array<ArrayBuffer>;
const HEAD = 2;
export const PACKET_BYTES = HEAD + WIRE_LIMITS.bytes;
/** Two items that mean nothing without each other. */
const PAIR = 1;
/** A piece of an item that is longer than a packet: kind, item number, index, count. */
const PART = 2;
const PART_HEAD = 4;
/** The most that one item can have, whatever the path. */
export const ITEM_BYTES = 0xffff;
let number = 0;

/** Joins items into as few packets as fit `limit`. A longer item becomes several parts. */
export function pack(items: readonly Item[], limit: number): Item[] {
  const groups: Item[][] = [];
  let size = Infinity;
  for (const item of items.flatMap((item) => split(item, limit))) {
    const length = HEAD + item.length;
    if (size + length > limit) {
      groups.push([]);
      size = 0;
    }
    groups.at(-1)!.push(item);
    size += length;
  }
  return groups.map((group) => join(group));
}

function join(items: readonly Item[], kind?: number): Item {
  let offset = kind === undefined ? 0 : 1;
  const packet = new Uint8Array(
    items.reduce((sum, item) => sum + HEAD + item.length, offset),
  );
  if (kind !== undefined) packet[0] = kind;
  const view = new DataView(packet.buffer);
  for (const item of items) {
    view.setUint16(offset, item.length);
    packet.set(item, offset + HEAD);
    offset += HEAD + item.length;
  }
  return packet;
}

function split(item: Item, limit: number): Item[] {
  if (item.length > ITEM_BYTES) throw new RangeError('Message is too long');
  if (HEAD + item.length <= limit) return [item];
  const size = limit - HEAD - PART_HEAD;
  const count = Math.ceil(item.length / size);
  if (size < 1 || count > 0xff) throw new RangeError('Path limit is too small');
  number = (number + 1) & 0xff;
  return Array.from({ length: count }, (_, index) => {
    const bytes = item.subarray(index * size, (index + 1) * size);
    const part = new Uint8Array(PART_HEAD + bytes.length);
    part.set([PART, number, index, count]);
    part.set(bytes, PART_HEAD);
    return part;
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

/** Puts the parts of one sender together. They come in order, but some may be missing. */
export class Parts {
  private parts: Item[] = [];
  private bytes = 0;

  /** The complete items among `items`. */
  take(items: readonly Item[]): Item[] {
    return items.flatMap((item) => {
      if (item[0] !== PART) return [item];
      const whole = this.add(item);
      return whole ? [whole] : [];
    });
  }

  private add(part: Item): Item | null {
    const [, id, index, count] = part;
    const [first] = this.parts;
    if (index === 0) this.clear();
    else if (
      index !== this.parts.length ||
      id !== first?.[1] ||
      count !== first?.[3]
    ) {
      this.clear();
      return null;
    }
    this.bytes += part.length - PART_HEAD;
    if (!count || part.length <= PART_HEAD || this.bytes > ITEM_BYTES) {
      this.clear();
      return null;
    }
    this.parts.push(part);
    if (this.parts.length < count!) return null;
    const whole = new Uint8Array(this.bytes);
    let offset = 0;
    for (const item of this.parts) {
      whole.set(item.subarray(PART_HEAD), offset);
      offset += item.length - PART_HEAD;
    }
    this.clear();
    return whole;
  }

  private clear(): void {
    this.parts = [];
    this.bytes = 0;
  }
}

/** One item, so that both arrive or neither does. */
export const pair = (first: Item, second: Item): Item =>
  join([first, second], PAIR);

export function readPair(item: Item): readonly [Item, Item] | null {
  if (item[0] !== PAIR) return null;
  const items = unpack(item.subarray(1));
  return items?.length === 2 ? [items[0]!, items[1]!] : null;
}
