import { NETWORKS } from './ledger';
import { sha256 } from './secrets';

/**
 * The part of an address that one customer controls: the whole IPv4 address, or the first 64 bits
 * of an IPv6 address in one fixed spelling. A site can have more: `parts` 3 is its /48.
 */
export function networkOf(address: string, parts = 4): string {
  if (!address.includes(':')) return address;
  // An IPv4 address written as IPv6, for example ::ffff:192.0.2.1
  if (address.includes('.')) return address.slice(address.lastIndexOf(':') + 1);
  const [head = '', tail] = address.split('::');
  const groups = (part: string) => (part === '' ? [] : part.split(':'));
  const left = groups(head);
  const right = groups(tail ?? '');
  const zeros = Array<string>(Math.max(0, 8 - left.length - right.length));
  return [...left, ...zeros.fill('0'), ...right]
    .slice(0, parts)
    .map((group) => parseInt(group, 16).toString(16))
    .join(':');
}

/**
 * One of a few groups of networks, another one each day. Far too coarse to name an address, so it
 * may be counted and stored.
 */
export async function groupOf(address: string, day: number): Promise<number> {
  const hash = await sha256(`group ${day} ${networkOf(address, 3)}`);
  return parseInt(hash.slice(0, 8), 16) % NETWORKS;
}
