import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterAll, afterEach, beforeAll, expect, vi } from 'vitest';
import { Storage } from '@masa/storage';
import { Database } from '@masa/lobby';
import { startLab } from '../../../../workers/signaling/test/lab';
import type { Lab } from '../../../../workers/signaling/test/lab';
import { network } from '../../../../packages/network/test/service';
import { Locks, TestClock } from '../../../../packages/lobby/test/clock';
import { Runtime } from './index';
import type { GameId, Snapshot, Action, Rules } from './index';
import { readPair, unpack } from '../../../../packages/network/src/packet';
import { parseWire } from '@masa/protocol';
import { expandProposal } from '../../../../packages/network/src/proposal';
import { choose } from './rules';

export const deck = Array.from({ length: 106 }, (_, tile) => tile);
export let lab: Lab;
beforeAll(async () => {
  lab = await startLab();
});
afterAll(() => lab.stop());
export const clients = new Set<Runtime>();
afterEach(() => {
  for (const client of clients) client.close();
  clients.clear();
});

export function until(
  client: Runtime,
  check: (s: Snapshot) => boolean,
  label: string,
): Promise<Snapshot> {
  return new Promise((resolve, reject) => {
    let stop = () => {};
    const timer = setTimeout(() => {
      const { revision, game, turn, seat, busy, waiting, room } =
        client.getSnapshot();
      stop();
      reject(
        new Error(
          JSON.stringify({
            label,
            revision,
            game,
            turn,
            seat,
            busy,
            waiting,
            status: room?.matchStatus,
            problem: room?.match?.problem,
            refused: room?.match?.refusals,
          }),
        ),
      );
    }, 10000);
    stop = client.subscribe((s) => {
      if (!check(s)) return;
      clearTimeout(timer);
      queueMicrotask(() => stop());
      resolve(s);
    });
  });
}
export const bots = (count: number) =>
  Array.from({ length: count }, (_, i) => ({
    name: String.fromCharCode(65 + i),
    bot: true,
  }));
export const games: GameId[] = [
  'chess',
  'checkers',
  'fleet',
  'color-cards',
  'race-board',
  'backgammon',
];
export class Browser {
  readonly net;
  readonly clock = new TestClock();
  readonly locks = new Locks();
  readonly factory = new IDBFactory();
  client: Runtime;
  constructor(address?: string) {
    this.net = network(lab, address);
    this.client = this.open();
  }
  open() {
    const client = new Runtime({
      ...this.net.options,
      clock: this.clock,
      locks: this.locks,
      rtc: null,
      storage: new Storage(this.factory),
      database: new Database(this.factory),
    });
    clients.add(client);
    return client;
  }
  get now() {
    return this.client.getSnapshot();
  }
  until(check: (s: Snapshot) => boolean, label: string) {
    return until(this.client, check, label);
  }
  async reload() {
    this.client.close();
    this.client = this.open();
    expect(await this.client.resume()).toBe(true);
  }
}

export const stable = (s: Snapshot) =>
  !!s.result || (!s.busy && !!s.view && !s.room?.match?.pending);
export async function begin(players: Browser[], game: GameId) {
  const [host, ...guests] = players as [Browser, ...Browser[]];
  for (const guest of guests) {
    await guest.until(
      (s) => s.game === game && s.room?.matchStatus === 'lobby',
      'new table',
    );
    guest.client.setReady();
  }
  await host.until(
    (s) =>
      s.room?.seats.length === players.length &&
      s.room.seats.every((seat) => seat.ready && seat.connected),
    'ready',
  );
  expect(host.client.startMatch()).toBeNull();
  await Promise.all(players.map((p) => p.until(stable, 'start')));
  await vi.waitFor(() =>
    expect(
      players.every((p) => !!p.client['session']?.['view']?.match.start),
    ).toBe(true),
  );
}
export async function table(game: GameId, size = 2, options?: Rules) {
  const host = new Browser();
  const players = [host];
  const { secret } = await host.client.createRoom(game, 'A', options);
  while (players.length < size) {
    const guest = new Browser();
    players.push(guest);
    await guest.client.joinByInvite({
      roomId: host.now.room!.room!,
      secret,
      playerName: 'P' + players.length,
    });
    await guest.until((s) => s.game === game, 'join');
  }
  await begin(players, game);
  return players;
}

export async function move(players: Browser[], action?: Action) {
  const first = players[0]!.now;
  const actor = players.find((p) => p.now.seat === first.turn)!;
  const choice = action ?? choose(actor.now.view!, actor.now.seat!)!;
  const answer = await actor.client.act(choice);
  if (answer !== 'accepted')
    throw new Error('Move failed: ' + answer + ' ' + choice.type);
  await Promise.all(
    players.map((p) =>
      p.until(
        (s) => s.revision > first.revision && stable(s),
        'commit ' + choice.type,
      ),
    ),
  );
  return choice.type;
}
/** Count inbound frames at the last plaintext boundary, keeping only message kinds. */
export function meter(players: Browser[]) {
  const counts: Record<string, number> = {};
  let phase = 'other';
  for (const p of players) {
    const transport = p.client['session']!['transport']!;
    const send = transport['sendFrame'].bind(transport);
    transport['sendFrame'] = async (to, packets) => {
      const kinds = new Set<string>();
      for (const [, packet] of packets)
        for (const item of unpack(packet) ?? []) {
          const wire = readPair(item)?.[0] ?? item;
          const value =
            parseWire(wire)?.payload ??
            parseWire(expandProposal(wire) ?? new Uint8Array())?.payload;
          kinds.add(
            value ? ('kind' in value ? value.kind : value.body.kind) : 'other',
          );
        }
      const key = phase + ' ' + [...kinds].sort().join('+');
      counts[key] = (counts[key] ?? 0) + 1;
      return send(to, packets);
    };
  }
  return {
    counts,
    set: (action: Action) => {
      phase = action.type;
    },
  };
}

export async function play(
  players: Browser[],
  beforeMove?: () => Promise<void>,
) {
  const stats = meter(players);
  let forced = 0;
  let count = 0,
    rolls = 0;
  while (!players[0]!.now.result) {
    if (count % 12 === 11) {
      await lab.advance(61000);
      for (const p of players) p.clock.skip(61000);
    }
    if (beforeMove) await beforeMove();
    const actor = players.find((p) => p.now.seat === players[0]!.now.turn)!;
    const choice = choose(actor.now.view!, actor.now.seat!)!;
    stats.set(choice);
    if ((await move(players, choice)) === 'roll') rolls++;
    if (players[0]!.now.events.length === 2) forced++;
    count++;
  }
  const result = players[0]!.now.result;
  for (const p of players) {
    expect(p.now.result).toEqual(result);
    expect(p.net.state.errors.filter((code) => code !== 'offline')).toEqual([]);
  }
  const frames = players.reduce((sum, p) => sum + p.net.state.frames.length, 0);
  if (players.length === 4 && players[0]!.now.game === 'race-board') {
    // Including setup, still one proposal and one certificate per player decision.
    expect(stats.counts['roll PROPOSAL']).toBe(rolls);
    expect(stats.counts['roll VOTE']).toBe(3 * rolls);
    expect(stats.counts['roll VOTE_CERTIFICATE']).toBe(rolls);
    expect(stats.counts['move PROPOSAL']).toBe(count - rolls);
  }
  if (process.env['MEASURE'])
    console.log({
      game: players[0]!.now.game,
      seats: players.length,
      count,
      rolls,
      forced,
      frames,
      kinds: stats.counts,
      revision: players[0]!.now.revision,
    });
  return frames;
}
export const asksPeople = (s: Snapshot) =>
  !!s.result || (stable(s) && s.due.some((seat) => !s.bots[seat]));
export async function settled(players: Browser[]) {
  const [host] = players as [Browser];
  const { revision } = await host.until(asksPeople, 'people');
  await Promise.all(
    players.map((p) =>
      p.until((s) => s.revision >= revision && stable(s), 'same table'),
    ),
  );
}
export async function moveTiles(players: Browser[], action?: Action) {
  await settled(players);
  const [host] = players as [Browser];
  const { revision, due } = host.now;
  const actor = players.find((p) => due.includes(p.now.seat!))!;
  const choice = action ?? choose(actor.now.view!, actor.now.seat!)!;
  expect(await actor.client.act(choice)).toBe('accepted');
  await host.until((s) => s.revision > revision, 'commit ' + choice.type);
  await settled(players);
  return choice.type;
}
export const pairs = { form: 'pairs', hands: 11 };
export const spades = { form: 'spades', hands: 5 };
