const PREFIX = 'MASA1.';
export const MAX_CODE = 2400;
const MAX_CANDIDATES = 16;
const ICE_CHARS = /^[A-Za-z0-9+/]+$/;
const FOUNDATION = /^[A-Za-z0-9+/]{1,32}$/;
const MDNS = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.local$/i;
const HEX = /^[0-9A-F]{2}(?::[0-9A-F]{2}){31}$/i;
const SESSION = /^[0-9a-f]{32}$/;
const UNSPECIFIED = Array(4).fill(0).join('.');
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const roles = ['actpass', 'active', 'passive'] as const;
const transports = ['udp', 'active', 'passive', 'so'] as const;
type Role = (typeof roles)[number];
type Transport = (typeof transports)[number];

type Address =
  { kind: 'ipv4' | 'ipv6'; bytes: Uint8Array } | { kind: 'mdns'; name: string };
type Related = { address: Address; port: number };
type Candidate = {
  foundation: string;
  priority: number;
  address: Address;
  port: number;
  transport: Transport;
  related?: Related;
};

export type CodeError =
  | 'code-too-large'
  | 'invalid-code'
  | 'unsupported-version'
  | 'truncated-code'
  | 'unsupported-description'
  | 'too-many-candidates'
  | 'wrapped-code'
  | 'checksum'
  | 'no-candidates';
export class CodecError extends Error {
  constructor(readonly code: CodeError) {
    super(code);
  }
}

function requireField(
  condition: unknown,
  code: CodeError = 'invalid-code',
): asserts condition {
  if (!condition) throw new CodecError(code);
}

function decimal(text: string, min: number, max: number): number {
  const number = Number(text);
  requireField(/^\d{1,10}$/.test(text) && number >= min && number <= max);
  return number;
}

function parseAddress(text: string): Address {
  if (MDNS.test(text)) return { kind: 'mdns', name: text.toLowerCase() };
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(text)) {
    return {
      kind: 'ipv4',
      bytes: Uint8Array.from(
        text.split('.').map((octet) => decimal(octet, 0, 255)),
      ),
    };
  }
  requireField(text.includes(':') && /^[a-f0-9:.]{2,45}$/i.test(text));
  let canonical: string;
  try {
    canonical = new URL(`http://[${text}]/`).hostname.slice(1, -1);
  } catch {
    throw new CodecError('invalid-code');
  }
  const [head, tail] = canonical.split('::');
  const before = head ? head.split(':') : [];
  const after = tail ? tail.split(':') : [];
  const words =
    tail === undefined
      ? before
      : [
          ...before,
          ...Array<string>(8 - before.length - after.length).fill('0'),
          ...after,
        ];
  const bytes = Uint8Array.from(
    words.flatMap((word) => {
      const value = Number.parseInt(word, 16);
      return [value >> 8, value & 255];
    }),
  );
  return { kind: 'ipv6', bytes };
}

function formatAddress(address: Address): string {
  if (address.kind === 'mdns') return address.name;
  if (address.kind === 'ipv4') return address.bytes.join('.');
  return Array.from({ length: 8 }, (_, index) =>
    ((address.bytes[2 * index]! << 8) | address.bytes[2 * index + 1]!).toString(
      16,
    ),
  ).join(':');
}

function parseCandidate(line: string): Candidate {
  const [
    foundation = '',
    component,
    protocol,
    priority = '',
    address = '',
    port = '',
    typ,
    kind,
    ...extensions
  ] = line.split(/ +/);
  requireField(
    FOUNDATION.test(foundation) && component === '1' && typ === 'typ',
  );
  requireField(kind === 'host' || kind === 'srflx');
  const properties = new Map<string, string>();
  requireField(extensions.length % 2 === 0);
  for (let index = 0; index < extensions.length; index += 2) {
    const key = extensions[index]!;
    requireField(
      [
        'raddr',
        'rport',
        'tcptype',
        'generation',
        'network-id',
        'network-cost',
        'ufrag',
      ].includes(key) && !properties.has(key),
    );
    properties.set(key, extensions[index + 1]!);
  }
  const tcp = properties.get('tcptype');
  const transport = protocol?.toLowerCase() === 'udp' && !tcp ? 'udp' : tcp;
  requireField(
    transport === 'udp'
      ? protocol?.toLowerCase() === 'udp'
      : protocol?.toLowerCase() === 'tcp' &&
          transports.slice(1).includes(transport as Transport),
  );
  const candidate: Candidate = {
    foundation,
    transport: transport as Transport,
    priority: decimal(priority, 1, 0x7fffffff),
    address: parseAddress(address),
    port: decimal(port, 1, 65535),
  };
  if (kind === 'srflx') {
    candidate.related = {
      address: parseAddress(properties.get('raddr') ?? ''),
      port: decimal(properties.get('rport') ?? '', 0, 65535),
    };
    requireField(
      candidate.address.kind !== 'mdns' &&
        candidate.related.address.kind !== 'mdns',
    );
  } else {
    requireField(!properties.has('raddr') && !properties.has('rport'));
  }
  return candidate;
}

function candidateLine(candidate: Candidate): string {
  const { foundation, priority, address, port, transport, related } = candidate;
  const protocol = transport === 'udp' ? 'UDP' : 'TCP';
  const fields = [
    foundation,
    '1',
    protocol,
    priority,
    formatAddress(address),
    port,
    'typ',
    related ? 'srflx' : 'host',
  ];
  if (related)
    fields.push('raddr', formatAddress(related.address), 'rport', related.port);
  if (transport !== 'udp') fields.push('tcptype', transport);
  return 'a=candidate:' + fields.join(' ');
}

type Fields = {
  setup: Role;
  ufrag: string;
  pwd: string;
  fingerprint: Uint8Array;
  sctpPort: number;
  maxMessageSize: number;
  candidates: Candidate[];
};

function extract(description: RTCSessionDescriptionInit): Fields {
  const { type, sdp } = description;
  requireField(
    (type === 'offer' || type === 'answer') && sdp && sdp.length <= 16384,
  );
  const lines = sdp.trimEnd().split(/\r?\n/);
  const field = (prefix: string, fallback?: string) => {
    const matches = lines.filter((line) => line.startsWith(prefix));
    if (matches.length === 0 && fallback !== undefined) return fallback;
    requireField(matches.length === 1);
    return matches[0]!.slice(prefix.length);
  };
  requireField(
    /^\d+ UDP\/DTLS\/SCTP webrtc-datachannel$/.test(field('m=application ')),
  );
  requireField(
    lines.filter((line) => line.startsWith('m=')).length === 1 &&
      field('a=mid:') === '0',
  );
  const setup = field('a=setup:');
  requireField(
    roles.includes(setup as Role) &&
      (type === 'offer') === (setup === 'actpass'),
  );
  const fingerprint = field('a=fingerprint:sha-256 ');
  requireField(HEX.test(fingerprint));
  const candidates = lines.filter((line) => line.startsWith('a=candidate:'));
  requireField(candidates.length <= MAX_CANDIDATES, 'too-many-candidates');
  return {
    setup: setup as Role,
    ufrag: field('a=ice-ufrag:'),
    pwd: field('a=ice-pwd:'),
    fingerprint: Uint8Array.from(
      fingerprint.split(':').map((octet) => Number.parseInt(octet, 16)),
    ),
    sctpPort: decimal(field('a=sctp-port:'), 1, 65535),
    maxMessageSize: decimal(
      field('a=max-message-size:', '65536'),
      0,
      0xffffffff,
    ),
    candidates: candidates.map((line) =>
      parseCandidate(line.slice('a=candidate:'.length)),
    ),
  };
}

function rebuild(
  fields: Fields,
  includeCandidates: boolean,
): RTCSessionDescriptionInit {
  const {
    setup,
    ufrag,
    pwd,
    fingerprint,
    sctpPort,
    maxMessageSize,
    candidates,
  } = fields;
  return {
    type: setup === 'actpass' ? 'offer' : 'answer',
    sdp: [
      'v=0',
      `o=- 1 1 IN IP4 ${UNSPECIFIED}`,
      's=-',
      't=0 0',
      'a=group:BUNDLE 0',
      'm=application 9 UDP/DTLS/SCTP webrtc-datachannel',
      `c=IN IP4 ${UNSPECIFIED}`,
      'a=mid:0',
      `a=ice-ufrag:${ufrag}`,
      `a=ice-pwd:${pwd}`,
      'a=ice-options:trickle',
      `a=fingerprint:sha-256 ${hex(fingerprint, ':').toUpperCase()}`,
      `a=setup:${setup}`,
      `a=sctp-port:${sctpPort}`,
      `a=max-message-size:${maxMessageSize}`,
      ...(includeCandidates
        ? [...candidates.map(candidateLine), 'a=end-of-candidates']
        : []),
      '',
    ].join('\r\n'),
  };
}

class Writer {
  bytes: number[] = [];
  uint(value: number, length: number) {
    for (let index = length - 1; index >= 0; index--)
      this.bytes.push((value >>> (8 * index)) & 255);
  }
  str(value: string) {
    const bytes = encoder.encode(value);
    this.uint(bytes.length, 1);
    this.bytes.push(...bytes);
  }
  address(address: Address) {
    const tag = address.kind === 'ipv4' ? 0 : address.kind === 'ipv6' ? 1 : 2;
    this.uint(tag, 1);
    if (address.kind === 'mdns')
      this.str(address.name.slice(0, -'.local'.length));
    else this.bytes.push(...address.bytes);
  }
}

class Reader {
  private offset = 0;
  private readonly bytes: Uint8Array;
  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
  }
  take(length: number): Uint8Array {
    requireField(this.offset + length <= this.bytes.length);
    const value = this.bytes.subarray(this.offset, this.offset + length);
    this.offset += length;
    return value;
  }
  uint(length: number) {
    return this.take(length).reduce((value, byte) => value * 256 + byte, 0);
  }
  str() {
    try {
      return decoder.decode(this.take(this.uint(1)));
    } catch {
      throw new CodecError('invalid-code');
    }
  }
  address(): Address {
    const type = this.uint(1);
    if (type === 0) return { kind: 'ipv4', bytes: this.take(4) };
    if (type === 1) return { kind: 'ipv6', bytes: this.take(16) };
    requireField(type === 2);
    const name = this.str() + '.local';
    requireField(MDNS.test(name) && name === name.toLowerCase());
    return { kind: 'mdns', name };
  }
  get done() {
    return this.offset === this.bytes.length;
  }
}

function readCandidate(reader: Reader): Candidate {
  const flags = reader.uint(1);
  requireField(flags <= 7);
  const foundation = reader.str();
  const priority = reader.uint(4);
  const address = reader.address();
  const port = reader.uint(2);
  requireField(
    FOUNDATION.test(foundation) &&
      priority >= 1 &&
      priority <= 0x7fffffff &&
      port,
  );
  const candidate: Candidate = {
    foundation,
    priority,
    address,
    port,
    transport: transports[flags & 3]!,
  };
  if (flags & 4) {
    const related = reader.address();
    requireField(related.kind !== 'mdns' && address.kind !== 'mdns');
    candidate.related = { address: related, port: reader.uint(2) };
  }
  return candidate;
}

function checksum(bytes: Uint8Array): number {
  // CRC-32 detects copy errors. The exchange ID is a separate routing check.
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++)
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return ~crc >>> 0;
}

export function hex(bytes: Uint8Array, separator = '') {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join(
    separator,
  );
}

function base64(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes))
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function fromBase64(text: string) {
  return Uint8Array.from(
    atob(text.replace(/-/g, '+').replace(/_/g, '/')),
    (byte) => byte.charCodeAt(0),
  );
}

function validCredentials(ufrag: string, pwd: string) {
  requireField(
    ufrag.length >= 4 && ufrag.length <= 256 && ICE_CHARS.test(ufrag),
  );
  requireField(pwd.length >= 22 && pwd.length <= 256 && ICE_CHARS.test(pwd));
}

export function encode(
  description: RTCSessionDescriptionInit,
  session: string,
  expires: number,
): string {
  requireField(
    SESSION.test(session) &&
      Number.isInteger(expires) &&
      expires > 0 &&
      expires <= 0xffffffff,
  );
  let fields: Fields;
  try {
    fields = extract(description);
    validCredentials(fields.ufrag, fields.pwd);
    requireField(fields.ufrag.length <= 255 && fields.pwd.length <= 255);
  } catch (error) {
    if (error instanceof CodecError && error.message === 'too-many-candidates')
      throw error;
    throw new CodecError('unsupported-description');
  }
  requireField(fields.candidates.length > 0, 'no-candidates');
  const writer = new Writer();
  writer.uint(roles.indexOf(fields.setup), 1);
  writer.bytes.push(
    ...Uint8Array.from(session.match(/../g)!, (octet) =>
      Number.parseInt(octet, 16),
    ),
  );
  writer.uint(expires, 4);
  writer.str(fields.ufrag);
  writer.str(fields.pwd);
  writer.bytes.push(...fields.fingerprint);
  writer.uint(fields.sctpPort, 2);
  writer.uint(fields.maxMessageSize, 4);
  writer.uint(fields.candidates.length, 1);
  for (const candidate of fields.candidates) {
    writer.uint(
      transports.indexOf(candidate.transport) + (candidate.related ? 4 : 0),
      1,
    );
    writer.str(candidate.foundation);
    writer.uint(candidate.priority, 4);
    writer.address(candidate.address);
    writer.uint(candidate.port, 2);
    if (candidate.related) {
      writer.address(candidate.related.address);
      writer.uint(candidate.related.port, 2);
    }
  }
  const frame = new Writer();
  frame.uint(writer.bytes.length, 2);
  frame.bytes.push(...writer.bytes);
  frame.uint(checksum(Uint8Array.from(writer.bytes)), 4);
  const code = PREFIX + base64(Uint8Array.from(frame.bytes));
  requireField(code.length <= MAX_CODE, 'code-too-large');
  return code;
}

export function decode(input: string) {
  requireField(input.length <= 2 * MAX_CODE, 'code-too-large');
  const code = input.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, '');
  requireField(code.length <= MAX_CODE, 'code-too-large');
  requireField(code.length > 0);
  if (!code.startsWith(PREFIX)) {
    if (PREFIX.startsWith(code)) throw new CodecError('truncated-code');
    requireField(!/^MASA\d+\./.test(code), 'unsupported-version');
    throw new CodecError('invalid-code');
  }
  requireField(!/[\r\n]/.test(code), 'wrapped-code');
  const payload = code.slice(PREFIX.length);
  requireField(!/[^A-Za-z0-9_-]/.test(payload));
  requireField(payload.length >= 4, 'truncated-code');
  const length = new Reader(fromBase64(payload.slice(0, 4))).uint(2);
  const expected = Math.ceil(((length + 6) * 4) / 3);
  requireField(expected + PREFIX.length <= MAX_CODE, 'code-too-large');
  requireField(payload.length >= expected, 'truncated-code');
  requireField(payload.length === expected);
  const frame = fromBase64(payload);
  requireField(base64(frame) === payload);
  const reader = new Reader(frame.subarray(2, -4));
  requireField(
    checksum(frame.subarray(2, -4)) === new Reader(frame.subarray(-4)).uint(4),
    'checksum',
  );
  const setup = roles[reader.uint(1)];
  requireField(setup);
  const session = hex(reader.take(16));
  const expires = reader.uint(4);
  requireField(expires > 0);
  const ufrag = reader.str();
  const pwd = reader.str();
  validCredentials(ufrag, pwd);
  const fingerprint = reader.take(32);
  const sctpPort = reader.uint(2);
  requireField(sctpPort);
  const maxMessageSize = reader.uint(4);
  const count = reader.uint(1);
  requireField(count > 0, 'no-candidates');
  requireField(count <= MAX_CANDIDATES, 'too-many-candidates');
  const candidates = Array.from({ length: count }, () => readCandidate(reader));
  requireField(reader.done);
  const fields = {
    setup,
    ufrag,
    pwd,
    fingerprint,
    sctpPort,
    maxMessageSize,
    candidates,
  };
  return {
    session,
    expires,
    description: rebuild(fields, true),
    pendingOffer: rebuild(fields, false),
    candidates: candidates.map((candidate) => ({
      candidate: candidateLine(candidate).slice(2),
      sdpMLineIndex: 0,
    })),
  };
}
