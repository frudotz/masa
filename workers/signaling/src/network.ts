/**
 * The part of an address that one customer controls: the whole IPv4 address, or the first 64 bits
 * of an IPv6 address in one fixed spelling.
 */
export function networkOf(address: string): string {
  if (!address.includes(':')) return address;
  // An IPv4 address written as IPv6, for example ::ffff:192.0.2.1
  if (address.includes('.')) return address.slice(address.lastIndexOf(':') + 1);
  const [head = '', tail] = address.split('::');
  const groups = (part: string) => (part === '' ? [] : part.split(':'));
  const left = groups(head);
  const right = groups(tail ?? '');
  const zeros = Array<string>(Math.max(0, 8 - left.length - right.length));
  return [...left, ...zeros.fill('0'), ...right]
    .slice(0, 4)
    .map((group) => parseInt(group, 16).toString(16))
    .join(':');
}
