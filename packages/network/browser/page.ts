import { webCryptoP256 } from '@masa/protocol';
import { TestClock } from '../../lobby/test/clock';
import { Session } from '../src/index';
import type { Rtc } from '../src/index';
import { ToyGame } from '../test/toy';

/** `blocked` can use only TURN, which does not exist here: like a network that lets nothing through. */
export type Way = 'direct' | 'relay' | 'blocked';

class Blocked extends RTCPeerConnection {
  constructor(configuration?: RTCConfiguration) {
    super({ ...configuration, iceTransportPolicy: 'relay' });
  }
}
const ways: Record<Way, Rtc | null> = {
  // No STUN: automated tests send nothing to the outside.
  direct: { RTCPeerConnection, iceServers: [] },
  relay: null,
  blocked: { RTCPeerConnection: Blocked, iceServers: [] },
};

const clock = new TestClock();
let game: ToyGame | null = null;
let session: Session;

/** What a test does in the page. It uses only the public facade. */
export const table = {
  clock,
  get session() {
    return session;
  },
  get now() {
    return session.getSnapshot();
  },
  get turn() {
    return game?.turn ?? null;
  },
  open(service: string, way: Way): void {
    const { sha256 } = webCryptoP256(crypto.subtle);
    session = new Session({
      service,
      rtc: ways[way],
      clock,
      game: (start, _seat, seats) => {
        if (start.game !== 'toy') return null;
        const ready = ToyGame.create(sha256, seats, () => 3).then(
          (created) => (game = created),
        );
        return {
          decide: async (...input) => (await ready).decide(...input),
          detail: (secret) => secret,
          check: async (...input) => (await ready).check(...input),
          apply: async (...input) => (await ready).apply(...input),
        };
      },
    });
  },
  create: () =>
    session.createRoom({
      playerName: 'Host',
      game: 'toy',
      rules: 1,
      settings: null,
      information: 'open',
    }),
  /** Makes a move whenever it is this seat's turn. */
  autoplay(): () => void {
    return session.subscribe(() => {
      queueMicrotask(() => {
        const { seats, match, matchStatus } = session.getSnapshot();
        const me = seats.find(({ isLocal }) => isLocal);
        if (
          matchStatus === 'playing' &&
          !match!.pending &&
          me?.seat === game?.turn
        )
          void session.act({ type: 'roll' });
      });
    });
  },
};
Object.assign(globalThis, { table });
