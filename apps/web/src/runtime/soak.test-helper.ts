import { expect } from 'vitest';
import { RELAY_FRAME_LIMIT } from '@masa/protocol';
import { Browser, begin, lab } from './browser.test-helper';
import type { Action, GameId, Rules, Snapshot, View } from './index';
import * as rules from './rules';

/** The same matches again for the same seed, apart from dice, shuffles and the network's timing. */
export function chance(seed: number) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let word = Math.imul(state ^ (state >>> 15), 1 | state);
    word = (word + Math.imul(word ^ (word >>> 7), 61 | word)) ^ word;
    return ((word ^ (word >>> 14)) >>> 0) / 2 ** 32;
  };
  return {
    under: (share: number) => next() < share,
    of: <T>(items: readonly T[]) => items[Math.floor(next() * items.length)]!,
    below: (limit: number) => Math.floor(next() * limit),
  };
}
type Chance = ReturnType<typeof chance>;

const over = (s: Snapshot) => !!s.result || !!s.room?.match?.ended;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** What must be the same for everybody. A fleet keeps its layout to itself, a hand is private. */
function shared(view: View | null) {
  if (!view) return null;
  if ('table' in view) return view.table;
  if ('shots' in view) return { ...view, seat: null, own: null };
  return 'seat' in view ? { ...view, seat: null } : view;
}

/** Keys under which the dealt games keep numbers of tiles and cards that a viewer gets to see. */
const FACES =
  /^(tile|tiles|card|cards|hand|drawn|captured|revealed|known|open)$/;
function faces(value: unknown, key = '', found: number[] = []): number[] {
  if (typeof value === 'number') {
    if (FACES.test(key)) found.push(value);
  } else if (Array.isArray(value))
    for (const item of value) faces(item, key, found);
  else if (value && typeof value === 'object')
    for (const [name, item] of Object.entries(value)) faces(item, name, found);
  return found;
}

/** Nobody is told a tile, a card or a fleet that another person still holds unseen. */
export function expectSecrets(players: readonly Browser[], where: string) {
  for (const viewer of players) {
    const { view, events, seat } = viewer.now;
    if (!view) continue;
    if ('hand' in view) {
      const { table, ...own } = view as typeof view & {
        readonly table: { readonly sizes: readonly number[] };
      };
      expect(view.hand.length, where).toBe(table.sizes[seat!]);
      // Tiles taken from the cloth and an open hand are known to all.
      const open = new Set([
        ...('taken' in table ? (table.taken as number[][]).flat() : []),
        ...('open' in table ? (table.open as number[]) : []),
      ]);
      const told = faces([own, events.map((e) => ({ ...e, table: null }))]);
      for (const holder of players) {
        const held = holder.now.view;
        if (holder === viewer || !held || !('hand' in held)) continue;
        if (holder.now.revision !== viewer.now.revision) continue;
        const leaked = told.filter(
          (tile) => held.hand.includes(tile) && !open.has(tile),
        );
        const { action } = (events.at(-1) ?? {}) as { action?: Action };
        // The one tile that was just taken from the left is named by its move in 101.
        if (action?.type !== 'take')
          expect(leaked, `${where}: seat ${seat} knows`).toEqual([]);
      }
    }
    if ('shots' in view && !view.end)
      for (const rival of players) {
        const secret = rival.now.view;
        if (rival === viewer || !secret || !('own' in secret)) continue;
        const salt = secret.own?.salt;
        if (salt) expect(JSON.stringify(viewer.now), where).not.toContain(salt);
      }
  }
}

export type Report = {
  matches: number;
  moves: number;
  frames: number;
  largest: number;
  cuts: number;
  reloads: number;
  lost: number;
  clashes: number;
  resigned: number;
  unfinished: number;
};
export const newReport = (): Report => ({
  matches: 0,
  moves: 0,
  frames: 0,
  largest: 0,
  cuts: 0,
  reloads: 0,
  lost: 0,
  clashes: 0,
  resigned: 0,
  unfinished: 0,
});

/** Time passes for the room and for everybody at the table. */
async function pass(players: readonly Browser[], ms: number) {
  await lab.advance(ms);
  for (const p of players) p.clock.skip(ms);
}

/** Waits like people do. Backoffs and repeats run ahead, never up to the end of an absence. */
async function calm(
  players: readonly Browser[],
  check: () => boolean,
  label: string,
) {
  // A skip only ends waits that are not longer than itself, so each one is twice the last.
  let ahead = 5_000;
  for (let tries = 0; tries < 260; tries++) {
    if (check()) return;
    await pause(tries < 100 ? 2 : 25);
    if (tries < 100 || tries % 20 > 0) continue;
    await pass(players, ahead);
    ahead = Math.min(80_000, ahead * 2);
  }
  throw new Error(
    label +
      ' ' +
      JSON.stringify(
        players.map(({ now }) => ({
          seat: now.seat,
          revision: now.revision,
          busy: now.busy,
          due: now.due,
          waiting: now.waiting,
          ended: now.room?.match?.ended,
          problem: now.room?.match?.problem,
          status: now.room?.matchStatus,
          service: now.room?.service,
          obstacle: now.room?.obstacle,
          stalled: now.room?.match?.stalled,
        })),
      ),
  );
}

const quiet = (s: Snapshot) =>
  over(s) ||
  (!s.busy &&
    !!s.view &&
    !s.room?.match?.pending &&
    s.room?.matchStatus === 'playing');
function together(players: readonly Browser[]) {
  const [first] = players as [Browser];
  return (
    players.every((p) => quiet(p.now)) &&
    players.every(
      (p) =>
        p.now.revision === first.now.revision &&
        over(p.now) === over(first.now),
    ) &&
    (over(first.now) || first.now.due.some((seat) => !first.now.bots[seat]))
  );
}

/** One table of real network runtimes on local workerd, over the relay. */
export async function soakTable(
  game: GameId,
  size: number,
  options: Rules | undefined,
  luck: Chance,
) {
  const players = [new Browser()];
  // No two devices agree on the time: up to 13 h apart, in both directions.
  const skew = (p: Browser) => p.clock.skip((luck.below(27) - 13) * 3_600_000);
  skew(players[0]!);
  const { secret } = await players[0]!.client.createRoom(game, 'A', options);
  while (players.length < size) {
    const guest = new Browser();
    skew(guest);
    players.push(guest);
    await guest.client.joinByInvite({
      roomId: players[0]!.now.room!.room!,
      secret,
      playerName: 'P' + players.length,
    });
    await guest.until((s) => s.game === game, 'join');
  }
  await begin(players, game);
  return players;
}

export type Trouble = {
  /** Share of moves before which somebody loses the connection or reloads. */
  readonly loss: number;
  /** Share of moves that are any legal move. The rest is what a bot would do, so matches end. */
  readonly wild: number;
  /** After so many moves everybody plays like a bot. */
  readonly most: number;
};

export async function soakMatch(
  players: readonly Browser[],
  luck: Chance,
  { loss, wild, most }: Trouble,
  report: Report,
) {
  const { game } = players[0]!.now;
  let moves = 0;
  const sent = () =>
    players.reduce((sum, p) => sum + p.net.state.frames.length, 0);
  const before = sent();
  for (;;) {
    const where = `${game} move ${moves}`;
    await calm(players, () => together(players), where);
    const [first] = players as [Browser];
    for (const p of players) {
      expect(shared(p.now.view), where).toEqual(shared(first.now.view));
      expect(p.now.room?.match?.problem ?? null, where).toBeNull();
    }
    expectSecrets(players, where);
    if (over(first.now)) break;
    if (moves % 12 === 11) await pass(players, 61_000);

    if (luck.under(loss)) {
      const victim = luck.of(players);
      const kind = luck.below(4);
      if (kind === 0) {
        report.reloads++;
        await victim.reload();
      } else if (kind === 1) {
        report.lost++;
        victim.net.state.lose = 1 + luck.below(3);
      } else {
        report.cuts++;
        victim.net.cut();
      }
      // Sometimes the next move comes while the connection is still being made.
      if (luck.under(0.5)) continue;
    }

    const able = players.filter(
      ({ now }) => !now.busy && now.seat !== null && now.due.includes(now.seat),
    );
    if (able.length === 0) continue;
    const pick = ({ now }: Browser): Action => {
      const offered = now.legal.filter(
        ({ type }) =>
          !['resign', 'withhold', 'accept-draw', 'offer-draw'].includes(type),
      );
      const wise = rules.choose(now.view!, now.seat!);
      return moves < most && offered.length > 0 && luck.under(wild)
        ? luck.of(offered)
        : (wise ?? offered[0] ?? { type: 'resign' });
    };
    const actor = luck.of(able);
    const acts = [actor.client.act(pick(actor))];
    // A double press, and everybody who can at the same moment.
    if (luck.under(0.1)) acts.push(actor.client.act(pick(actor)));
    if (luck.under(0.3))
      for (const p of able) if (p !== actor) acts.push(p.client.act(pick(p)));
    if (acts.length > 1) report.clashes++;
    const answers = await Promise.all(acts);
    for (const answer of answers)
      expect(['accepted', 'busy', 'illegal-action', 'not-playing']).toContain(
        answer,
      );
    moves++;
    if (moves > 6_000) throw new Error(game + ' does not end');
  }
  const [first] = players as [Browser];
  for (const p of players) {
    expect(p.now.result).toEqual(first.now.result);
    // Before the certificate of an entry a cut can bring a message for an earlier hub.
    const bad = p.net.state.errors.filter(
      (code) => !['offline', 'refused', 'epoch'].includes(code),
    );
    expect(bad).toEqual([]);
    for (const frame of p.net.state.frames) {
      expect(frame.length).toBeLessThanOrEqual(RELAY_FRAME_LIMIT);
      report.largest = Math.max(report.largest, frame.length);
    }
    expect(p.now.verdict).toEqual(first.now.verdict);
  }
  if (!first.now.result) report.unfinished++;
  report.matches++;
  report.moves += moves;
  report.frames = Math.max(report.frames, sent() - before);
}
