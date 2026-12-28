import { expect, it } from 'vitest';
import { encode } from './codec';
import { ManualLink, manualInvite } from './link';
import { ManualSession } from './session';

const sdp = (setup: string) =>
  [
    'm=application 9 UDP/DTLS/SCTP webrtc-datachannel',
    'a=mid:0',
    'a=setup:' + setup,
    'a=ice-ufrag:abcd',
    'a=ice-pwd:' + 'a'.repeat(22),
    'a=fingerprint:sha-256 ' + Array<string>(32).fill('11').join(':'),
    'a=sctp-port:5000',
    'a=max-message-size:65536',
    'a=candidate:synthetic 1 UDP 100 fixture.local 9999 typ host',
    '',
  ].join('\r\n');

/** A browser that gathers at once and never connects. */
class SilentRtc extends EventTarget {
  iceConnectionState = 'new';
  connectionState = 'new';
  iceGatheringState = 'complete';
  localDescription: unknown = null;
  createDataChannel = () => ({ readyState: 'connecting', close() {} });
  createOffer = async () => ({ type: 'offer', sdp: sdp('actpass') });
  createAnswer = async () => ({ type: 'answer', sdp: sdp('active') });
  setLocalDescription = async (local: unknown) => {
    this.localDescription = local;
  };
  setRemoteDescription = async () => {};
  addIceCandidate = async () => {};
  close() {}
}
class BrokenRtc extends SilentRtc {
  override setRemoteDescription = async () => {
    throw new Error('No');
  };
}
const as = (rtc: unknown) => rtc as typeof RTCPeerConnection;

class ManualClock {
  time = 1_800_000_000_000;
  private timers = new Set<{ due: number; work: () => void }>();
  now = () => this.time;
  after = (ms: number, work: () => void) => {
    const timer = { due: this.time + ms, work };
    this.timers.add(timer);
    return () => void this.timers.delete(timer);
  };
  advance(ms: number) {
    this.time += ms;
    for (const timer of [...this.timers])
      if (timer.due <= this.time && this.timers.delete(timer)) timer.work();
  }
}
const quiet = { changed() {}, items() {} };

it('the host waits for a slow guest until the invitation ends', async () => {
  const clock = new ManualClock();
  const link = new ManualLink({ clock, rtc: as(SilentRtc) }, quiet);
  const id = '02'.repeat(16);
  Object.assign(link, { session: id });
  await link.create();
  const expires = Math.floor(clock.time / 1000) + 900;
  await link.accept(
    encode({ type: 'answer', sdp: sdp('active') }, id, expires),
  );
  clock.advance(5 * 60_000);
  expect(link.state).toBe('connecting');
  clock.advance(10 * 60_000);
  expect(link).toMatchObject({ state: 'ended', error: 'code-expired' });
});

it('a guest gives up 20 seconds after the host has entered the answer', async () => {
  const clock = new ManualClock();
  const expires = Math.floor(clock.time / 1000) + 900;
  const offer = { type: 'offer', sdp: sdp('actpass') } as const;
  const invite = manualInvite(encode(offer, '03'.repeat(16), expires), clock);
  const link = new ManualLink({ clock, rtc: as(SilentRtc) }, quiet, invite);
  await link.create(invite);
  clock.advance(60_000);
  expect(link.state).toBe('awaiting-confirmation');
  await link.confirmAnswerEntered();
  clock.advance(20_000);
  expect(link).toMatchObject({ state: 'ended', error: 'connection-timeout' });
});

it('an invitation that gave no answer can be tried again, once', async () => {
  const clock = new ManualClock();
  const expires = Math.floor(clock.time / 1000) + 900;
  const offer = { type: 'offer', sdp: sdp('actpass') } as const;
  const code = encode(offer, '04'.repeat(16), expires);
  const guest = (rtc: unknown) =>
    ManualSession.guest(
      { clock, rtc: as(rtc), database: {} } as unknown as Parameters<
        typeof ManualSession.guest
      >[0],
      code,
    );
  await expect(guest(BrokenRtc)).rejects.toMatchObject({
    code: 'browser-rejected',
  });
  const { session } = await guest(SilentRtc);
  await expect(guest(SilentRtc)).rejects.toMatchObject({ code: 'code-used' });
  session.close();
});
