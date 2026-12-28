import { bytesToHex, canonicalBytes } from '@masa/game-engine';
import type { Json } from '@masa/game-sdk';
import {
  Agreement,
  Database,
  onlyTerms,
  systemClock,
  verifyStart,
  voteStart,
  voteStore,
} from '@masa/lobby';
import type { Clock, Offer, Start, Terms } from '@masa/lobby';
import {
  authenticate,
  encodeWire,
  generateRoomKey,
  parseWire,
  signBody,
  webCryptoP256,
} from '@masa/protocol';
import type { RoomTrust, SignaturePort, VerifiedStart } from '@masa/protocol';
import { Match, readNote } from '../match';
import type { Game, MatchProblem, Member } from '../match';
import { readPair } from '../packet';
import type { Item } from '../packet';
import { matchStore } from '../store';
import { ManualError, ManualLink, manualInvite, releaseInvite } from './link';
import type { ManualErrorCode, ManualLinkState } from './link';

const HOST = 0;
const START_MS = 120_000;
const PLAY_MESSAGES = new Set([
  'ACTION',
  'ENTRY',
  'VOTE',
  'PROPOSAL',
  'SYNC',
  'VOTE_CERTIFICATE',
]);
const id = /^[0-9a-f]{32}$/;
const key = /^04[0-9a-f]{128}$/;

type Trust = Omit<RoomTrust, 'start'>;
type Seat = { readonly seat: number; readonly signingKey: string };
type Welcome = {
  readonly seat: number;
  readonly size: number;
  readonly trust: Trust;
  readonly signingKey: string;
};

export type ManualOptions = {
  readonly game: (
    start: Start,
    seat: number,
    seats: readonly number[],
  ) => Game | null;
  readonly stun?: boolean;
  readonly clock?: Clock;
  readonly rtc?: typeof RTCPeerConnection;
  readonly database?: Database;
  readonly locks?: Pick<LockManager, 'request'>;
};

export type ManualSnapshot = {
  readonly role: 'host' | 'guest';
  readonly seat: number | null;
  readonly size: number | null;
  readonly status: 'lobby' | 'starting' | 'playing' | 'paused' | 'ended';
  readonly links: readonly {
    readonly seat: number;
    readonly state: ManualLinkState | 'empty';
    readonly error: ManualErrorCode | null;
    readonly identified: boolean;
  }[];
  readonly offer: Terms | null;
  readonly waitingForVotes: boolean;
  readonly end: ManualErrorCode | null;
  readonly match: {
    readonly revision: number;
    readonly result: Match['state']['result'];
    readonly endReason: Match['state']['endReason'];
    readonly pending: boolean;
    readonly problem: MatchProblem | null;
  } | null;
};

const randomId = () => bytesToHex(crypto.getRandomValues(new Uint8Array(16)));
const note = (value: Json): Item => canonicalBytes(value);

async function identity(): Promise<{ port: SignaturePort; publicKey: string }> {
  const { subtle } = crypto;
  const keys = await generateRoomKey(subtle);
  return {
    port: webCryptoP256(subtle, keys.privateKey),
    publicKey: bytesToHex(
      new Uint8Array(await subtle.exportKey('raw', keys.publicKey)),
    ),
  };
}

function readWelcome(value: Record<string, Json>): Welcome | null {
  const { seat, size, room, match, roomKey, signingKey } = value;
  if (
    typeof size !== 'number' ||
    !Number.isInteger(size) ||
    size < 2 ||
    size > 4 ||
    typeof seat !== 'number' ||
    !Number.isInteger(seat) ||
    seat <= HOST ||
    seat >= size ||
    typeof room !== 'string' ||
    !id.test(room) ||
    typeof match !== 'string' ||
    !id.test(match) ||
    typeof roomKey !== 'string' ||
    !key.test(roomKey) ||
    typeof signingKey !== 'string' ||
    !key.test(signingKey) ||
    roomKey === signingKey
  )
    return null;
  return { seat, size, trust: { room, match, roomKey }, signingKey };
}

function readOffer(value: Json | undefined): Offer | null {
  // Reuse the wire schema to check a START and roster before inspecting any of their fields.
  try {
    const candidate = value as unknown as Offer;
    const parsed = parseWire(
      encodeWire({
        kind: 'START_CERTIFICATE',
        start: candidate.start,
        roster: candidate.roster,
        signatures: [
          { seat: 0, sig: '0'.repeat(128) },
          { seat: 1, sig: '0'.repeat(128) },
        ],
      }),
    )?.payload;
    return parsed && 'kind' in parsed && parsed.kind === 'START_CERTIFICATE'
      ? { start: parsed.start, roster: parsed.roster }
      : null;
  } catch {
    return null;
  }
}

/** One manual table and one match. Codes are returned to the caller and never written by this API. */
export class ManualSession {
  private readonly clock: Clock;
  private readonly database: Database;
  private readonly links = new Map<number, ManualLink>();
  private readonly keys = new Map<number, string>();
  private readonly connected = new Set<number>();
  private readonly introduced = new WeakSet<ManualLink>();
  private readonly listeners = new Set<() => void>();
  private serial: Promise<unknown> = Promise.resolve();
  private cancelStart = () => {};
  private welcome: Welcome | null = null;
  private agreement: Agreement | null = null;
  private offer: Offer | null = null;
  private offeredGame: Game | null = null;
  private voted: string | null = null;
  private match: Match | null = null;
  private starting = false;
  private paused = false;
  private remotePause = false;
  private end: ManualSnapshot['end'] = null;

  private constructor(
    private readonly options: ManualOptions,
    private readonly player: Awaited<ReturnType<typeof identity>>,
    private readonly host: {
      size: number;
      trust: Trust;
      rosterPort: SignaturePort | null;
    } | null,
  ) {
    this.clock = options.clock ?? systemClock;
    this.database = options.database ?? new Database(indexedDB);
  }

  static async host(
    options: ManualOptions,
    size: number,
  ): Promise<ManualSession> {
    if (!Number.isInteger(size) || size < 2 || size > 4)
      throw new ManualError('invalid-state');
    const [player, roster] = await Promise.all([identity(), identity()]);
    return new ManualSession(options, player, {
      size,
      trust: { room: randomId(), match: randomId(), roomKey: roster.publicKey },
      rosterPort: roster.port,
    });
  }

  static async guest(
    options: ManualOptions,
    invitation: string,
  ): Promise<{
    session: ManualSession;
    answer: string;
  }> {
    const offer = manualInvite(invitation, options.clock);
    try {
      const session = new ManualSession(options, await identity(), null);
      const link = session.addLink(HOST, offer);
      return { session, answer: await link.create(offer) };
    } catch (error) {
      releaseInvite(offer);
      throw error;
    }
  }

  getSnapshot(): ManualSnapshot {
    const { host, match, welcome, offer, end, starting } = this;
    const seats = host
      ? Array.from({ length: host.size - 1 }, (_, index) => index + 1)
      : [HOST];
    return {
      role: host ? 'host' : 'guest',
      seat: host ? HOST : (welcome?.seat ?? null),
      size: host?.size ?? welcome?.size ?? null,
      status:
        end || match?.state.result || match?.state.endReason
          ? 'ended'
          : starting
            ? 'starting'
            : match
              ? this.paused ||
                this.remotePause ||
                match.state.phase === 'paused'
                ? 'paused'
                : 'playing'
              : 'lobby',
      links: seats.map((seat) => {
        const link = this.links.get(seat);
        return {
          seat,
          state: link?.state ?? 'empty',
          error: link?.error ?? null,
          identified: this.keys.has(seat) || (!host && welcome !== null),
        };
      }),
      offer: offer ? structuredClone(onlyTerms(offer.start)) : null,
      waitingForVotes: starting && (host !== null || this.voted !== null),
      end,
      match: match && {
        revision: match.state.head.revision,
        result: match.state.result,
        endReason: match.state.endReason,
        pending: match.action !== null,
        problem: match.problem,
      },
    };
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    listener();
    return () => {
      this.listeners.delete(listener);
    };
  }

  async invite(seat: number): Promise<string> {
    this.hostSeat(seat);
    if (this.links.get(seat)?.state === 'connected')
      throw new ManualError('invalid-state');
    this.links.get(seat)?.close();
    return this.addLink(seat).create();
  }

  async acceptAnswer(seat: number, answer: string): Promise<void> {
    this.hostSeat(seat);
    const link = this.links.get(seat);
    if (!link) throw new ManualError('invalid-state');
    await link.accept(answer);
  }

  /** A guest releases ICE candidates once the host has applied the answer. */
  async confirmAnswerEntered(): Promise<void> {
    if (this.host) throw new ManualError('invalid-state');
    const link = this.links.get(HOST);
    if (!link) throw new ManualError('invalid-state');
    await link.confirmAnswerEntered();
  }

  async start(terms: Terms): Promise<void> {
    const { host } = this;
    if (
      !host?.rosterPort ||
      this.end ||
      this.starting ||
      this.match ||
      this.keys.size !== host.size - 1 ||
      this.connected.size !== host.size - 1
    )
      throw new ManualError('invalid-state');
    const port = host.rosterPort;
    host.rosterPort = null;
    this.begin();
    try {
      const members: Member[] = [
        [HOST, this.player.publicKey] as const,
        ...[...this.keys].sort(([a], [b]) => a - b),
      ].map(([seat, signingKey]) => ({
        seat,
        signingKey,
        sessionGeneration: 1,
        connectionGeneration: 1,
        relayKey: null,
      }));
      const roster = await signBody(port, {
        kind: 'ROSTER',
        room: host.trust.room,
        members,
      });
      const agreement = await Agreement.propose(
        this.player.port,
        host.trust,
        roster,
        HOST,
        terms,
        voteStore(this.database),
      );
      if (!agreement || !readOffer(agreement.offer))
        throw new ManualError('start-failed');
      if (this.end) throw new ManualError(this.end);
      this.offeredGame = this.gameFor(agreement.offer, HOST);
      this.agreement = agreement;
      this.broadcast(note({ offer: agreement.offer }));
    } catch {
      this.finish('start-failed');
      throw new ManualError('start-failed');
    }
  }

  /** The guest has seen snapshot.offer and accepts those exact terms. */
  async acceptStart(): Promise<void> {
    const { offer, welcome } = this;
    if (this.end || this.host || !welcome || !offer || this.voted)
      throw new ManualError('invalid-state');
    return this.run(async () => {
      if (this.voted) throw new ManualError('invalid-state');
      this.offeredGame = this.gameFor(offer, welcome.seat);
      const vote = await voteStart(
        this.player.port,
        welcome.trust,
        offer,
        { seat: welcome.seat, signingKey: this.player.publicKey },
        { terms: onlyTerms(offer.start), authority: HOST },
        voteStore(this.database),
      );
      if (!vote || this.end) throw new ManualError('start-failed');
      this.voted = vote.body.start;
      this.send(HOST, [encodeWire(vote)]);
      this.publish();
    }).catch((error: unknown) => {
      if (!(error instanceof ManualError) || error.code !== 'invalid-state')
        this.finish('start-failed');
      throw error instanceof ManualError
        ? error
        : new ManualError('start-failed');
    });
  }

  act(payload: Json): Promise<boolean> {
    return this.getSnapshot().status === 'playing'
      ? this.match!.act(payload)
      : Promise.resolve(false);
  }

  close(): void {
    this.finish('closed');
    this.listeners.clear();
  }

  private hostSeat(seat: number): void {
    if (
      !this.host ||
      this.end ||
      this.starting ||
      this.match ||
      !Number.isInteger(seat) ||
      seat <= HOST ||
      seat >= this.host.size
    )
      throw new ManualError('invalid-state');
  }

  private addLink(
    seat: number,
    offer?: ReturnType<typeof manualInvite>,
  ): ManualLink {
    const link = new ManualLink(
      this.options,
      {
        changed: () => this.linkChanged(seat, link),
        items: (items) => {
          void this.run(async () => {
            if (this.end || this.links.get(seat) !== link) return;
            // Ordered frames may contain START and the first match packet together.
            for (const item of items) {
              if (this.end) break;
              await this.receive(seat, item);
            }
          }).catch(() =>
            this.finish(this.match ? 'invalid-message' : 'start-failed'),
          );
        },
      },
      offer,
    );
    this.links.set(seat, link);
    this.publish();
    return link;
  }

  private linkChanged(seat: number, link: ManualLink): void {
    if (this.end || this.links.get(seat) !== link) return;
    if (link.state === 'ended') {
      this.connected.delete(seat);
      this.keys.delete(seat);
      if (!this.host || this.match || this.starting)
        return this.finish(link.error ?? 'connection-lost');
    }
    if (link.state === 'interrupted' && this.connected.delete(seat))
      void this.match?.unlinked(seat);
    if (link.state === 'connected' && !this.connected.has(seat)) {
      this.connected.add(seat);
      if (this.match) void this.match.linked(seat);
      else if (this.host && !this.introduced.has(link)) {
        this.introduced.add(link);
        const { size, trust } = this.host;
        this.send(seat, [
          note({
            welcome: true,
            seat,
            size,
            ...trust,
            signingKey: this.player.publicKey,
          }),
        ]);
      }
    }
    if (this.match) {
      const paused = this.connected.size !== this.links.size;
      if (this.host && paused !== this.paused)
        this.broadcast(note({ pause: paused }));
      this.paused = paused;
    }
    this.publish();
  }

  private async receive(from: number, item: Item): Promise<void> {
    const info = readNote(item);
    if (this.match) {
      if (!this.host && typeof info?.['pause'] === 'boolean') {
        this.remotePause = info['pause'];
        this.publish();
      } else {
        const wire = parseWire(readPair(item)?.[0] ?? item)?.payload;
        const kind = wire && ('body' in wire ? wire.body.kind : wire.kind);
        // The host's roster key is trusted only for START. This table cannot change epochs.
        if (kind && !PLAY_MESSAGES.has(kind)) return;
        await this.match.items(from, [item]);
      }
      return;
    }
    if (this.host) {
      const signingKey = info?.['key'];
      if (
        !this.starting &&
        typeof signingKey === 'string' &&
        key.test(signingKey) &&
        !this.keys.has(from) &&
        signingKey !== this.player.publicKey &&
        signingKey !== this.host.trust.roomKey &&
        ![...this.keys.values()].includes(signingKey)
      ) {
        this.keys.set(from, signingKey);
        this.publish();
        return;
      }
      const vote = parseWire(item)?.payload;
      if (
        vote &&
        'body' in vote &&
        vote.body.kind === 'START_VOTE' &&
        vote.body.seat === from
      ) {
        const certificate = await this.agreement?.add({
          body: vote.body,
          sig: vote.sig,
        });
        if (certificate) {
          const start = await verifyStart(
            this.player.port,
            this.host.trust,
            certificate,
          );
          if (!start) throw new ManualError('start-failed');
          await this.open(
            start,
            new Uint8Array(certificate),
            { seat: HOST, signingKey: this.player.publicKey },
            this.host.trust,
            true,
          );
        }
        return;
      }
    } else {
      if (!this.welcome && info?.['welcome'] === true) {
        const welcome = readWelcome(info);
        if (!welcome) throw new ManualError('invalid-message');
        this.welcome = welcome;
        this.send(HOST, [note({ key: this.player.publicKey })]);
        this.publish();
        return;
      }
      const welcome = this.welcome;
      if (welcome && !this.offer && info?.['offer']) {
        const offer = readOffer(info['offer']);
        if (!offer || !(await this.checkOffer(offer, welcome)))
          throw new ManualError('start-failed');
        if (this.end) return;
        this.offer = offer;
        this.begin();
        return;
      }
      if (welcome && this.voted) {
        const start = await verifyStart(this.player.port, welcome.trust, item);
        if (start?.id === this.voted) {
          await this.open(
            start,
            item,
            { seat: welcome.seat, signingKey: this.player.publicKey },
            welcome.trust,
            false,
          );
          return;
        }
      }
    }
    throw new ManualError('invalid-message');
  }

  private async checkOffer(
    { start, roster }: Offer,
    welcome: Welcome,
  ): Promise<boolean> {
    const { trust, seat, size, signingKey } = welcome;
    const members = roster.body.members;
    return (
      start.authority === HOST &&
      start.room === trust.room &&
      start.match === trust.match &&
      members.length === size &&
      members.every(
        ({ seat, connectionGeneration, sessionGeneration, relayKey }, index) =>
          seat === index &&
          connectionGeneration === 1 &&
          sessionGeneration === 1 &&
          relayKey === null,
      ) &&
      members[HOST]?.signingKey === signingKey &&
      members[seat]?.signingKey === this.player.publicKey &&
      new Set(members.map(({ signingKey }) => signingKey)).size === size &&
      !members.some(({ signingKey }) => signingKey === trust.roomKey) &&
      (await authenticate(encodeWire(roster), this.player.port, trust)) !== null
    );
  }

  private async open(
    start: VerifiedStart,
    certificate: Item,
    me: Seat,
    trust: Trust,
    announce: boolean,
  ) {
    const game = this.offeredGame;
    if (!game || this.end) throw new ManualError('start-failed');
    const match = await Match.open({
      start,
      certificate,
      seat: me.seat,
      port: this.player.port,
      trust,
      store: matchStore(this.database),
      locks: this.options.locks ?? navigator.locks,
      game,
      clock: this.clock,
      peers: {
        send: (batch) => {
          for (const [seat, items] of batch) this.send(seat, items);
        },
        later: (seat, source) => this.links.get(seat)?.later(source),
        report: () => false,
        ask: () => {},
        changed: () => this.publish(),
      },
    });
    if (this.end) return match.close();
    if (match.problem) {
      match.close();
      throw new ManualError('start-failed');
    }
    this.match = match;
    if (announce) this.broadcast(certificate);
    for (const seat of this.connected) await match.linked(seat);
    this.agreement = null;
    this.offer = null;
    this.offeredGame = null;
    this.starting = false;
    this.cancelStart();
    this.paused = this.connected.size !== this.links.size;
    if (this.host && this.paused) this.broadcast(note({ pause: true }));
    this.publish();
  }

  private gameFor({ start, roster }: Offer, seat: number): Game {
    const game = this.options.game(
      start,
      seat,
      roster.body.members.map(({ seat }) => seat),
    );
    if (!game) throw new ManualError('start-failed');
    return game;
  }

  private begin(): void {
    this.starting = true;
    this.cancelStart = this.clock.after(START_MS, () =>
      this.finish('start-timeout'),
    );
    this.publish();
  }

  private finish(reason: NonNullable<ManualSnapshot['end']>): void {
    if (this.end) return;
    this.end = reason;
    if (this.host) this.host.rosterPort = null;
    this.agreement = null;
    this.offer = null;
    this.offeredGame = null;
    this.starting = false;
    this.cancelStart();
    this.match?.close();
    for (const link of this.links.values()) link.close();
    this.publish();
    if (!this.options.database) void this.database.close();
  }

  private send(seat: number, items: readonly Item[]): void {
    if (!this.end) this.links.get(seat)?.send(items);
  }

  private broadcast(item: Item): void {
    for (const seat of this.links.keys()) this.send(seat, [item]);
  }

  private run<T>(work: () => Promise<T>): Promise<T> {
    const step = this.serial.then(work);
    this.serial = step.catch(() => undefined);
    return step;
  }

  private publish(): void {
    for (const listener of this.listeners) listener();
  }
}
