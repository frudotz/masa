import { describe, expect, it } from 'vitest';
import { decode, encode } from './codec';
import { manualInvite } from './link';

const now = 1_800_000_000;
const clock = { now: () => now * 1_000, after: () => () => {} };
const session = '01'.repeat(16);
const address = 'fixture.local';
const description: RTCSessionDescriptionInit = {
  type: 'offer',
  sdp: [
    'm=application 9 UDP/DTLS/SCTP webrtc-datachannel',
    'a=mid:0',
    'a=setup:actpass',
    'a=ice-ufrag:abcd',
    'a=ice-pwd:' + 'a'.repeat(22),
    'a=fingerprint:sha-256 ' + Array<string>(32).fill('11').join(':'),
    'a=sctp-port:5000',
    'a=max-message-size:65536',
    `a=candidate:synthetic 1 UDP 100 ${address} 9999 typ host`,
    'a=ignored:lines never reach the remote browser',
    '',
  ].join('\r\n'),
};

describe('manual codes', () => {
  it('rebuilds the supported data-channel fields only', () => {
    const code = encode(description, session, now + 120);
    const decoded = decode(' \t' + code + '\n');
    expect(decoded).toMatchObject({
      session,
      expires: now + 120,
      description: { type: 'offer' },
    });
    expect(decoded.description.sdp).toContain('a=candidate:synthetic');
    expect(decoded.description.sdp).not.toContain('a=ignored:');
    expect(decoded.pendingOffer.sdp).not.toMatch(
      /candidate:|end-of-candidates/,
    );
    expect(decoded.candidates).toHaveLength(1);
  });

  it('distinguishes truncation, unsupported versions, corruption and message wrapping', () => {
    const code = encode(description, session, now + 120);
    const editAt = 12;
    const edited =
      code.slice(0, editAt) +
      (code[editAt] === 'a' ? 'b' : 'a') +
      code.slice(editAt + 1);
    expect(() => decode(code.slice(0, -2))).toThrow('truncated-code');
    expect(() => decode(code.replace('MASA1.', 'MASA0.'))).toThrow(
      'unsupported-version',
    );
    expect(() => decode(edited)).toThrow('checksum');
    expect(() => decode(code.slice(0, 32) + '\n' + code.slice(32))).toThrow(
      'wrapped-code',
    );
    expect(() => decode('!'.repeat(4801))).toThrow('code-too-large');
  });

  it('rejects stale and already used invitations', () => {
    expect(() =>
      manualInvite(encode(description, session, now), clock),
    ).toThrow('code-expired');
    const code = encode(description, session, now + 120);
    expect(manualInvite(code, clock).session).toBe(session);
    expect(() => manualInvite(code, clock)).toThrow('code-used');
  });

  it('rejects descriptions with arbitrary media, empty candidates or relays', () => {
    const sdp = description.sdp!;
    expect(() =>
      encode(
        { ...description, sdp: sdp + 'm=audio 9 INVALID\r\n' },
        session,
        now,
      ),
    ).toThrow('unsupported-description');
    expect(() =>
      encode(
        { ...description, sdp: sdp.replace(/^a=candidate:.*\r\n/m, '') },
        session,
        now,
      ),
    ).toThrow('no-candidates');
    expect(() =>
      encode(
        { ...description, sdp: sdp.replace('typ host', 'typ relay') },
        session,
        now,
      ),
    ).toThrow('unsupported-description');
  });
});
