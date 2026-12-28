import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { bytesToHex } from '@masa/game-engine';
import {
  encodeWire,
  generateRoomKey,
  signBody,
  webCryptoP256,
} from '@masa/protocol';
import { Database, RoomClient, seatStore } from '../src/index';
import type { RoomDeps, RoomEvent, RoomView } from '../src/index';
import { FakeClock, Locks } from './clock';

type Body = Record<string, string>;
type Reply = { status: number; body: unknown } | 'lost';
export const ROOM = 'R'.repeat(24);
const rawKey = async (key: CryptoKey) =>
  bytesToHex(new Uint8Array(await crypto.subtle.exportKey('raw', key)));

/** A room service that does what a test tells it, with the clock 5 s ahead of the browser. */
export class FakeRoom {
  static readonly AHEAD = 5_000;
  readonly clock = new FakeClock();
  readonly calls: { path: string; body: Body }[] = [];
  readonly sockets: FakeSocket[] = [];
  readonly events: RoomEvent[] = [];
  reply: (path: string, body: Body) => Reply = () => ({
    status: 200,
    body: { room: ROOM, seat: 1, ticket: 'TICKET' },
  });
  readonly seats = seatStore(new Database(new IDBFactory()));
  readonly deps: RoomDeps;

  private constructor(
    private readonly keys: CryptoKeyPair,
    private readonly roomKey: string,
  ) {
    const { sockets, calls } = this;
    this.deps = {
      service: 'https://room.test',
      seats: this.seats,
      clock: this.clock,
      locks: new Locks(),
      fetch: (async (url: string, init: RequestInit) => {
        const { pathname } = new URL(url);
        const body = JSON.parse(init.body as string) as Body;
        calls.push({ path: pathname, body });
        const reply = this.reply(pathname, body);
        if (reply === 'lost') throw new TypeError('Failed to fetch');
        return new Response(
          reply.body === null ? null : JSON.stringify(reply.body),
          { status: reply.status },
        );
      }) as typeof fetch,
      WebSocket: class extends FakeSocket {
        constructor(url: string, protocols: string[]) {
          super(url, protocols);
          sockets.push(this);
        }
      } as unknown as typeof WebSocket,
    };
  }
  static async open(): Promise<FakeRoom> {
    const keys = await generateRoomKey(crypto.subtle);
    return new FakeRoom(keys, await rawKey(keys.publicKey));
  }

  readonly listen = (event: RoomEvent): void => void this.events.push(event);
  join(): Promise<RoomClient> {
    const invite = { room: ROOM, secret: 'SECRET' };
    return RoomClient.join(this.deps, invite, 'Ada', this.listen);
  }
  /** A client whose newest socket has seen the room. */
  async joined(): Promise<RoomClient> {
    const client = await this.join();
    await this.welcome(client);
    return client;
  }
  async welcome(client: RoomClient): Promise<FakeSocket> {
    const socket = await this.welcomeOnly();
    await until(() => client.open);
    return socket;
  }
  async welcomeOnly(): Promise<FakeSocket> {
    await until(() => this.socket?.readyState === 1 && !this.socket.used);
    const socket = this.sockets.at(-1)!;
    socket.used = true;
    socket.receive(this.view());
    return socket;
  }
  get socket(): FakeSocket {
    return this.sockets.at(-1)!;
  }

  view(change: Partial<RoomView> = {}): RoomView {
    return {
      type: 'room',
      now: this.clock.now() + FakeRoom.AHEAD,
      room: ROOM,
      roomKey: this.roomKey,
      you: 1,
      owner: 0,
      hub: 0,
      locked: false,
      relay: 'on',
      seats: [0, 1].map((seat) => ({
        seat,
        name: 'Seat',
        connection: 1,
        online: true,
      })),
      match: {
        id: 'M'.repeat(24),
        start: null,
        epoch: null,
        away: [],
        removal: null,
        ended: null,
      },
      ...change,
    };
  }
  async roster(signingKeys: readonly string[], room = ROOM, keys = this.keys) {
    return signBody(webCryptoP256(crypto.subtle, keys.privateKey), {
      kind: 'ROSTER',
      room,
      members: signingKeys.map((signingKey, seat) => ({
        seat,
        sessionGeneration: 1,
        signingKey,
        connectionGeneration: 1,
        relayKey: null,
      })),
    });
  }
}

class FakeSocket {
  readyState = 1;
  used = false;
  answers = true;
  readonly sent: (string | Uint8Array)[] = [];
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  constructor(
    readonly url: string,
    readonly protocols: string[],
  ) {}
  send(data: string | Uint8Array): void {
    this.sent.push(data);
    // As the room does: whoever leaves is hung up on.
    if (this.types.at(-1) === 'leave' && this.answers)
      queueMicrotask(() => this.end(1000));
  }
  close(): void {
    this.readyState = 3;
  }
  receive(message: object | Uint8Array): void {
    const data =
      message instanceof Uint8Array
        ? new TextDecoder().decode(message)
        : JSON.stringify(message);
    this.onmessage?.({ data });
  }
  wire(message: Parameters<typeof encodeWire>[0]): void {
    this.receive(encodeWire(message));
  }
  end(code: number): void {
    this.readyState = 3;
    this.onclose?.({ code });
  }
  get types(): string[] {
    return this.sent.map((data) =>
      typeof data === 'string'
        ? (JSON.parse(data) as { type: string }).type
        : 'frame',
    );
  }
}

export async function until(test: () => boolean): Promise<void> {
  for (let tries = 0; !test(); tries++) {
    if (tries > 500) throw new Error('Expected condition did not come');
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
}
/** Long enough for everything that needs no clock. */
export const settle = () => new Promise((resolve) => setTimeout(resolve, 15));
