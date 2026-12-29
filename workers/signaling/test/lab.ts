import { createHash, randomBytes, webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import {
  bodyHash,
  encodeWire,
  parseWire,
  signBody,
  startHash,
  webCryptoP256,
} from '@masa/protocol';
import type { Body, Message, Signed, WireMessage } from '@masa/protocol';
import { build } from 'esbuild';
import { convertV4MiniflareOptions, Log, LogLevel, Miniflare } from 'miniflare';
import type { WebSocket } from 'miniflare';
import { parse } from 'smol-toml';

const root = fileURLToPath(new URL('..', import.meta.url));
const wrangler = parse(readFileSync(root + 'wrangler.toml', 'utf8')) as {
  compatibility_date: string;
  vars: Record<string, string>;
  ratelimits: {
    name: string;
    namespace_id: string;
    simple: { limit: number; period: 10 | 60 };
  }[];
};
export const ORIGIN = 'https://masa.test';
const subtle = webcrypto.subtle as SubtleCrypto;

/** One rule broken on purpose: `find` must occur exactly once in `file`. */
export type Mutation = {
  readonly file: string;
  readonly find: string;
  readonly replace: string;
};

async function bundle(mutations: readonly Mutation[]): Promise<string> {
  const left = new Set(mutations);
  const result = await build({
    entryPoints: [root + 'test/worker.ts'],
    bundle: true,
    format: 'esm',
    external: ['cloudflare:workers'],
    write: false,
    plugins: [
      {
        name: 'mutate',
        setup({ onLoad }) {
          onLoad({ filter: /signaling\/src\/\w+\.ts$/ }, ({ path }) => {
            let contents = readFileSync(path, 'utf8');
            for (const mutation of mutations) {
              if (!path.endsWith('/' + mutation.file)) continue;
              if (contents.split(mutation.find).length !== 2)
                throw new Error(`Mutation does not fit ${mutation.file}`);
              contents = contents.replace(mutation.find, mutation.replace);
              left.delete(mutation);
            }
            return { contents, loader: 'ts' };
          });
        },
      },
    ],
  });
  if (left.size > 0) throw new Error('A mutation was not applied');
  return result.outputFiles[0]!.text;
}

export type Counts = Record<
  | 'worker'
  | 'requests'
  | 'messages'
  | 'alarms'
  | 'rows'
  | 'budgetRequests'
  | 'budgetRows'
  | 'boots',
  number
>;
export type Reply = {
  readonly status: number;
  readonly text: string;
  readonly body: {
    room: string;
    seat: number;
    ticket: string;
    secret: string;
    code: string | null;
    scarce: boolean;
    until: number;
    error?: string;
    reason?: string;
    resetAt?: number;
  };
};
export const token = () => randomBytes(32).toString('base64url');
export const hashOf = (value: string) =>
  createHash('sha256').update(value).digest('hex');

export type View = {
  type: 'room';
  now: number;
  room: string;
  roomKey: string;
  you: number;
  owner: number;
  hub: number;
  locked: boolean;
  relay: string;
  seats: { seat: number; name: string; connection: number; online: boolean }[];
  match: {
    id: string;
    start: string | null;
    epoch: {
      number: number;
      members: number[];
      authority: number;
      open: boolean;
    } | null;
    away: { seat: number; since: number; gone: boolean }[];
    removal: { seat: number; since: number } | null;
    ended: string | null;
  };
  knocks?: { id: string; name: string; until: number }[];
};
export type Frame =
  | View
  | { type: 'error'; code: string; [key: string]: unknown }
  | { type: 'invite'; secret: string; code: string | null }
  | { type: 'description' | 'candidates'; from: number; [key: string]: unknown }
  | { type: 'wire'; message: WireMessage }
  | { type: 'relay'; bytes: Uint8Array };

export type Lab = Awaited<ReturnType<typeof startLab>>;

export async function startLab(
  options: {
    readonly vars?: Record<string, string>;
    readonly mutations?: readonly Mutation[];
    readonly persist?: string;
    /** Requests per minute from one address, if not those of the real service. */
    readonly rate?: number;
  } = {},
) {
  const logged: string[] = [];
  class Capture extends Log {
    override log(message: string): void {
      logged.push(message);
    }
  }
  const mf = new Miniflare({
    ...convertV4MiniflareOptions({
      name: 'lab',
      modules: true,
      script: await bundle(options.mutations ?? []),
      log: new Capture(LogLevel.VERBOSE),
      handleRuntimeStdio(stdout: Readable, stderr: Readable) {
        for (const stream of [stdout, stderr])
          stream.on('data', (chunk: unknown) => logged.push(String(chunk)));
      },
      compatibilityDate: wrangler.compatibility_date,
      bindings: { ...wrangler.vars, ...options.vars },
      ratelimits: Object.fromEntries(
        wrangler.ratelimits.map(({ name, simple, ...rest }) => [
          name,
          {
            ...rest,
            simple: { ...simple, limit: options.rate ?? simple.limit },
          },
        ]),
      ),
      durableObjects: {
        ROOMS: { className: 'Room', useSQLite: true },
        BUDGET: { className: 'Budget', useSQLite: true },
      },
    }),
    ...(options.persist ? { resourcePersistencePath: options.persist } : {}),
  });
  await mf.ready;

  const fetch = (
    path: string,
    init: { method?: string; headers?: Record<string, string>; body?: string },
  ) =>
    mf.dispatchFetch(ORIGIN + path, {
      ...init,
      headers: {
        Origin: ORIGIN,
        // Another address for each request, unless a test sets one.
        'CF-Connecting-IP': Array.from(randomBytes(4)).join('.'),
        ...init.headers,
      },
    });
  const post = async (
    path: string,
    body: unknown,
    headers: Record<string, string> = {},
  ): Promise<Reply> => {
    const response = await fetch(path, {
      method: 'POST',
      headers,
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
    const text = await response.text();
    return {
      status: response.status,
      text,
      body: text ? JSON.parse(text) : null,
    };
  };
  const control = async <T>(path: string, body: object = {}): Promise<T> =>
    (await (
      await fetch('/lab/' + path, {
        method: 'POST',
        body: JSON.stringify(body),
      })
    ).json()) as T;
  const upgrade = (room: string, ticket: string, headers = {}) =>
    fetch('/v1/socket', {
      headers: {
        Upgrade: 'websocket',
        'Sec-WebSocket-Protocol': `masa.v1, ${room}.${ticket}`,
        ...headers,
      },
    });
  const set = (values: {
    offset?: number;
    budgetDown?: boolean;
    roomsDown?: boolean;
    writesFail?: boolean;
  }) => control('set', { set: values });
  let offset = 0;

  const lab = {
    mf,
    logged,
    fetch,
    post,
    upgrade,
    set,
    counts: () => control<Counts>('counts'),
    advance: (ms: number) => set({ offset: (offset += ms) }),
    now: () => Date.now() + offset,
    room: (room: string) =>
      control<{ rows: string[]; attachments: string[]; alarm: number | null }>(
        'room',
        { room },
      ),
    alarm: (room: string) => control('alarm', { room }),
    budget: () => control<{ rows: string[]; codes: string[] }>('budget'),
    writeLedger: (body: string | null) => control('ledger', { body }),
    /** Waits until the room object has `open` sockets left. */
    async gone(room: string, open = 0) {
      for (let tries = 0; tries < 200; tries++) {
        const state = await lab.room(room);
        if (state.attachments.length <= open) return state;
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
      throw new Error('Sockets are still open');
    },
    /** Removes the object from memory. Hibernated sockets stay open. */
    evict: (room: string) =>
      mf.unsafeEvictDurableObject('lab', 'Room', {
        name: room,
        webSockets: 'hibernate',
      }),
    create: (name = 'Host', resume = token()) =>
      post('/v1/create', { name, resume: hashOf(resume) }).then((reply) => ({
        ...reply,
        resume,
      })),
    async connect(room: string, ticket: string, resume = ''): Promise<Client> {
      const response = await upgrade(room, ticket);
      if (!response.webSocket) throw new Error(`Upgrade ${response.status}`);
      return new Client(lab, room, response.webSocket, resume);
    },
    /** A room with `size` seats, all connected and registered. */
    async table(size: number) {
      const created = await lab.create();
      const { room, secret, ticket } = created.body;
      const seats = [await lab.connect(room, ticket, created.resume)];
      while (seats.length < size) {
        const resume = token();
        const name = 'Guest ' + seats.length;
        const { body } = await post('/v1/join', {
          room,
          secret,
          name,
          resume: hashOf(resume),
        });
        seats.push(await lab.connect(room, body.ticket, resume));
      }
      for (const seat of seats) await seat.register();
      await Promise.all(seats.map((seat) => seat.rosterOf(size)));
      return { room, secret, code: created.body.code!, seats };
    },
    async match(size: number, information: 'open' | 'hidden' = 'open') {
      const table = await lab.table(size);
      const start = await agree(table.seats, information);
      await table.seats[0]!.wire(start.certificate);
      await Promise.all(
        table.seats.map((seat) =>
          seat.until((view) => view.match.start !== null),
        ),
      );
      return { ...table, start };
    },
    stop: () => mf.dispose(),
  };
  // Every run starts at 20:00 UTC, whatever the time is: rooms live 12 h and quotas end with the
  // UTC day, so the hour of the run would decide which tests pass.
  const day = 86_400_000;
  await lab.advance((day + 20 * 3_600_000 - (Date.now() % day)) % day);
  return lab;
}

/** A browser as the room service sees it. It checks every signed message it gets. */
export class Client {
  readonly frames: Frame[] = [];
  readonly closed: Promise<{ code: number; reason: string }>;
  view!: View;
  roster: Signed<Body<'ROSTER'>> | null = null;
  key!: CryptoKeyPair;
  relayKey = '';
  private readonly waiting = new Set<() => void>();

  constructor(
    private readonly lab: Lab,
    readonly room: string,
    readonly socket: WebSocket,
    public resume: string,
  ) {
    this.closed = new Promise((resolve) =>
      socket.addEventListener('close', ({ code, reason }) =>
        resolve({ code, reason }),
      ),
    );
    socket.addEventListener('message', ({ data }) => {
      if (typeof data !== 'string') {
        const bytes = new Uint8Array(data as ArrayBuffer).slice();
        this.frames.push({ type: 'relay', bytes });
      } else if (data.startsWith('{"payload":')) {
        const message = parseWire(new TextEncoder().encode(data))!.payload;
        if ('body' in message && message.body.kind === 'ROSTER')
          this.roster = message as Signed<Body<'ROSTER'>>;
        this.frames.push({ type: 'wire', message });
      } else {
        const frame = JSON.parse(data) as Frame;
        if (frame.type === 'room') this.view = frame;
        this.frames.push(frame);
      }
      for (const check of [...this.waiting]) check();
    });
    socket.accept();
  }

  get seat(): number {
    return this.view.you;
  }

  /** Waits for a condition instead of sleeping. */
  async when<T>(find: () => T | undefined | false | null): Promise<T> {
    return new Promise((resolve, reject) => {
      const check = () => {
        const value = find();
        if (value === undefined || value === false || value === null) return;
        clearTimeout(timer);
        this.waiting.delete(check);
        resolve(value);
      };
      const timer = setTimeout(() => {
        this.waiting.delete(check);
        reject(new Error('Expected message did not arrive'));
      }, 3_000);
      this.waiting.add(check);
      check();
    });
  }
  until(test: (view: View) => boolean): Promise<View> {
    return this.when(() => this.view && test(this.view) && this.view);
  }
  rosterOf(size: number) {
    return this.when(
      () => this.roster?.body.members.length === size && this.roster,
    );
  }

  send(message: object | string | Uint8Array<ArrayBuffer>): void {
    this.socket.send(
      typeof message === 'string' || message instanceof Uint8Array
        ? message
        : JSON.stringify(message),
    );
  }
  wire(message: WireMessage): void {
    this.send(new TextDecoder().decode(encodeWire(message)));
  }
  /** Sends and returns the first frame after it that fits. */
  async ask<T extends Frame['type']>(
    message: object | string | Uint8Array<ArrayBuffer>,
    type: T,
  ): Promise<Extract<Frame, { type: T }>> {
    const from = this.frames.length;
    this.send(message);
    return this.when(() =>
      this.frames.slice(from).find((frame) => frame.type === type),
    ) as Promise<Extract<Frame, { type: T }>>;
  }
  async refusal(
    message: object | string | Uint8Array<ArrayBuffer>,
  ): Promise<string> {
    return (await this.ask(message, 'error')).code;
  }
  /** Waits until everything this seat sent is answered. Returns the number of frames so far. */
  async answered(): Promise<number> {
    const from = this.frames.length;
    this.send('x');
    return this.when(() => {
      const at = this.frames.findIndex(
        (frame, index) =>
          index >= from && frame.type === 'error' && frame.code === 'format',
      );
      return at >= 0 && at + 1;
    });
  }
  /**
   * Sends and tells which came first: an error code, or a new room view. A view that was already
   * on its way, because of what another seat did, is no answer to this message.
   */
  async outcome(message: object): Promise<string> {
    const from = await this.answered();
    this.send(message);
    return this.when(() => {
      for (const frame of this.frames.slice(from)) {
        if (frame.type === 'error') return frame.code;
        if (frame.type === 'room') return 'accepted';
      }
      return undefined;
    });
  }
  async refusedWire(message: WireMessage): Promise<string> {
    return this.refusal(new TextDecoder().decode(encodeWire(message)));
  }

  async register(): Promise<void> {
    await this.when(() => this.view);
    this.key ??= (await subtle.generateKey(
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['sign', 'verify'],
    )) as CryptoKeyPair;
    this.relayKey = await rawKey(
      (
        (await subtle.generateKey(
          { name: 'ECDSA', namedCurve: 'P-256' },
          false,
          ['sign', 'verify'],
        )) as CryptoKeyPair
      ).publicKey,
    );
    this.send({
      type: 'register',
      signingKey: await rawKey(this.key.publicKey),
      relayKey: this.relayKey,
    });
  }

  /** New socket for the same seat, with token rotation. */
  async reconnect(): Promise<Client> {
    const next = token();
    const { body } = await this.lab.post('/v1/resume', {
      room: this.room,
      current: this.resume,
      next: hashOf(next),
    });
    const client = await this.lab.connect(this.room, body.ticket, next);
    client.key = this.key;
    await client.register();
    return client;
  }
  /** Closes the socket. Wait for the effect at another seat, or with `lab.gone`. */
  drop(): void {
    this.socket.close(1000, 'gone');
  }

  sign<B extends Body>(body: B): Promise<Signed<B>> {
    return signBody(webCryptoP256(subtle, this.key.privateKey), body);
  }
  grants(): Message<'EPOCH_GRANT'>[] {
    return this.frames.flatMap((frame) =>
      frame.type === 'wire' &&
      'kind' in frame.message &&
      frame.message.kind === 'EPOCH_GRANT'
        ? [frame.message]
        : [],
    );
  }
}

async function rawKey(key: CryptoKey): Promise<string> {
  return Buffer.from(await subtle.exportKey('raw', key)).toString('hex');
}
export const port = webCryptoP256(subtle);

/** All seats sign one START, as they would over their data channels. */
export async function agree(
  seats: readonly Client[],
  information: 'open' | 'hidden' = 'open',
) {
  const [host] = seats;
  const roster = host!.roster!;
  const { room, match } = host!.view;
  const start = {
    kind: 'START' as const,
    room,
    match: match.id,
    roster: await bodyHash(port.sha256, roster.body),
    game: 'race-board',
    rules: 1,
    settings: null,
    information,
    authority: host!.seat,
  };
  const hash = await startHash(port.sha256, start);
  const signatures = await Promise.all(
    seats.map(async (seat) => ({
      seat: seat.seat,
      sig: (
        await seat.sign({
          kind: 'START_VOTE',
          room,
          start: hash,
          seat: seat.seat,
        })
      ).sig,
    })),
  );
  const certificate: Message<'START_CERTIFICATE'> = {
    kind: 'START_CERTIFICATE',
    start,
    roster,
    signatures,
  };
  return { certificate, hash, tip: { revision: 0, hash } };
}

export const consentOf = (
  seat: Client,
  removed: number,
  tip: { revision: number; hash: string },
  epoch = 1,
) =>
  seat.sign({
    kind: 'CONSENT',
    room: seat.room,
    start: seat.view.match.start!,
    epoch,
    seat: seat.seat,
    removed,
    tip,
  });

/** The remaining seats sign the base of a GRANT. */
export async function openingOf(
  seats: readonly Client[],
  grant: Message<'EPOCH_GRANT'>,
  tip: { revision: number; hash: string },
): Promise<Message<'BASE_CERTIFICATE'>> {
  const { room, start, epoch } = grant.grant.body;
  const id = await bodyHash(port.sha256, grant.grant.body);
  const signatures = await Promise.all(
    seats.map(async (seat) => ({
      seat: seat.seat,
      sig: (
        await seat.sign({
          kind: 'BASE',
          room,
          start,
          epoch,
          seat: seat.seat,
          grant: id,
          tip,
        })
      ).sig,
    })),
  );
  return {
    kind: 'BASE_CERTIFICATE',
    room,
    start,
    epoch,
    grant: id,
    tip,
    signatures,
  };
}
