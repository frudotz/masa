import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { Database } from '@masa/lobby';
import type { Clock, Terms } from '@masa/lobby';
import { webCryptoP256 } from '@masa/protocol';
import { ORIGIN } from '../../../workers/signaling/test/lab';
import type { Lab } from '../../../workers/signaling/test/lab';
import { Session } from '../src/index';
import type { SessionOptions, SessionSnapshot } from '../src/index';
import { ToyGame } from './toy';
import { Locks } from './table';

export const toy: Terms = {
  game: 'toy',
  rules: 1,
  settings: null,
  information: 'open',
};

/** `fetch` and `WebSocket` of a browser on the product's origin, wired to local workerd. */
export function network(lab: Lab) {
  const state = { down: false, requests: 0, sent: [] as (string | number)[] };
  const sockets = new Set<LabSocket>();
  const fetcher = async (url: string, init: RequestInit) => {
    if (state.down) throw new TypeError('Failed to fetch');
    state.requests++;
    return lab.fetch(new URL(url).pathname, {
      method: init.method!,
      body: init.body as string,
    });
  };

  class LabSocket {
    readyState = 0;
    binaryType = 'blob';
    onmessage: ((event: { data: unknown }) => void) | null = null;
    onclose: ((event: { code: number }) => void) | null = null;
    private inner: {
      send(data: unknown): void;
      close(code: number): void;
    } | null = null;
    constructor(url: string, protocols: string[]) {
      if (/[?#]/.test(url)) throw new Error('Credentials in a URL');
      sockets.add(this);
      void this.connect(protocols[1]!);
    }
    private async connect(credentials: string) {
      const [room, ticket] = credentials.split('.') as [string, string];
      const response = state.down ? null : await lab.upgrade(room, ticket);
      const socket = response?.webSocket;
      if (!socket) return this.end(1006);
      this.inner = socket as never;
      this.readyState = 1;
      socket.addEventListener('message', ({ data }) =>
        this.onmessage?.({
          data:
            typeof data === 'string'
              ? data
              : new Uint8Array(data as ArrayBuffer).slice().buffer,
        }),
      );
      socket.addEventListener('close', ({ code }) => this.end(code));
      socket.accept();
    }
    send(data: string | Uint8Array) {
      state.sent.push(typeof data === 'string' ? data : data.length);
      this.inner?.send(data);
    }
    close(code = 1000) {
      this.readyState = 2;
      try {
        this.inner?.close(code);
      } catch {
        // The other side was faster.
      }
    }
    end(code: number) {
      if (this.readyState === 3) return;
      this.readyState = 3;
      sockets.delete(this);
      this.onclose?.({ code });
    }
  }

  return {
    state,
    options: {
      service: ORIGIN,
      fetch: fetcher as unknown as typeof fetch,
      WebSocket: LabSocket as unknown as typeof WebSocket,
    },
    /** The connection breaks without a word. */
    cut() {
      for (const socket of [...sockets]) {
        socket.close();
        socket.end(1006);
      }
    },
  };
}

/** Real time, but waits of a second and more end at once when a test asks for it. */
export class TestClock implements Clock {
  private readonly timers = new Set<{ ms: number; work: () => void }>();
  private offset = 0;
  now = () => Date.now() + this.offset;
  after(ms: number, work: () => void) {
    const timer = { ms, work };
    this.timers.add(timer);
    const handle = setTimeout(() => {
      if (this.timers.delete(timer)) work();
    }, ms);
    return () => {
      this.timers.delete(timer);
      clearTimeout(handle);
    };
  }
  skip(ms: number): void {
    this.offset += ms;
    for (const timer of [...this.timers])
      if (timer.ms <= ms && this.timers.delete(timer)) timer.work();
  }
}

/** One browser profile with its page. */
export class Player {
  readonly net: ReturnType<typeof network>;
  readonly factory = new IDBFactory();
  readonly locks = new Locks();
  readonly clock = new TestClock();
  session!: Session;
  toy: ToyGame | null = null;

  constructor(
    private readonly lab: Lab,
    readonly name: string,
    private readonly extra: Partial<SessionOptions> = {},
  ) {
    this.net = network(lab);
    this.open();
  }

  /** A new page of the same browser. The old one, if any, stays open. */
  open(): Session {
    const sha256 = webCryptoP256(crypto.subtle).sha256;
    this.session = new Session({
      ...this.net.options,
      // Node has no WebRTC, so everything takes the relay.
      rtc: null,
      database: new Database(this.factory),
      clock: this.clock,
      locks: this.locks,
      game: (start, _seat, seats) => {
        if (start.game !== 'toy') return null;
        const ready = ToyGame.create(sha256, seats, () => 3).then(
          (game) => (this.toy = game),
        );
        return {
          decide: async (...input) => (await ready).decide(...input),
          detail: (secret) => secret,
          check: async (...input) => (await ready).check(...input),
          apply: async (...input) => (await ready).apply(...input),
        };
      },
      ...this.extra,
    });
    return this.session;
  }

  get now(): SessionSnapshot {
    return this.session.getSnapshot();
  }
  async until(
    label: string,
    test: (snapshot: SessionSnapshot) => boolean,
  ): Promise<SessionSnapshot> {
    const { session } = this;
    return new Promise((resolve, reject) => {
      let stop = () => {};
      const timer = setTimeout(() => {
        stop();
        const { match, ...rest } = session.getSnapshot();
        const text = JSON.stringify({ ...rest, invite: null, match });
        reject(new Error(`${this.name} waits for: ${label} ${text}`));
      }, 4_000);
      stop = session.subscribe((snapshot) => {
        if (!test(snapshot)) return;
        clearTimeout(timer);
        queueMicrotask(() => stop());
        resolve(snapshot);
      });
    });
  }
}

export async function gather(
  lab: Lab,
  size: number,
  extra: Partial<SessionOptions> = {},
): Promise<Player[]> {
  const players = Array.from(
    { length: size },
    (_, index) => new Player(lab, 'Player ' + index, extra),
  );
  const [host, ...guests] = players as [Player, ...Player[]];
  const { secret } = await host.session.createRoom({
    playerName: host.name,
    ...toy,
  });
  for (const guest of guests) {
    await guest.session.joinByInvite({
      roomId: host.now.room!,
      secret,
      playerName: guest.name,
    });
    await guest.until('the table', ({ gameId }) => gameId === 'toy');
    guest.session.setReady(true);
  }
  await host.until(
    'everybody ready',
    ({ seats }) =>
      seats.length === size &&
      seats.every(({ ready, connected }) => ready && connected),
  );
  return players;
}

export async function playing(
  lab: Lab,
  size: number,
  extra: Partial<SessionOptions> = {},
): Promise<Player[]> {
  const players = await gather(lab, size, extra);
  const error = players[0]!.session.startMatch();
  if (error) throw new Error(error);
  await Promise.all(
    players.map((player) =>
      player.until('playing', ({ matchStatus }) => matchStatus === 'playing'),
    ),
  );
  return players;
}

/** Plays moves until `moves` are done or there is a result, and every player has them. */
export async function play(
  players: readonly Player[],
  moves = Infinity,
): Promise<void> {
  for (let move = 0; move < moves; move++) {
    const [first] = players as [Player];
    const { match } = first.now;
    if (match!.result) return;
    const seatOf = (player: Player) =>
      player.now.seats.find(({ isLocal }) => isLocal)!.seat;
    const mover = players.find((player) => seatOf(player) === first.toy!.turn);
    if (!mover) throw new Error('Nobody here has the turn');
    const before = match!.revision;
    if (!(await mover.session.act({ type: 'roll' })))
      throw new Error(`${mover.name} cannot move`);
    await Promise.all(
      players.map((player) =>
        player.until(
          'move ' + (before + 1),
          (now) => now.match!.revision > before && !now.match!.pending,
        ),
      ),
    );
  }
}
