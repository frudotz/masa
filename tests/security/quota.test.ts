import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import {
  capacity,
  dayOf,
  newLedger,
  nextReset,
} from '../../workers/signaling/src/ledger';
import { startLab } from '../../workers/signaling/test/lab';
import type { Lab } from '../../workers/signaling/test/lab';
import { FakeRtc } from '../../packages/network/test/rtc';
import {
  gather,
  play,
  Player,
  playing,
  toy,
} from '../../packages/network/test/service';

/**
 * Quota drill (ADR-0007, R-04 D-07) with the real clients and the real Worker on local workerd.
 * How the platform itself words its errors is only known from its documentation. The page a player
 * sees in each state is in quota.spec.ts.
 */
let lab: Lab;
beforeAll(async () => {
  lab = await startLab();
});
afterAll(() => lab.stop());

const MINUTE = 60_000;
/** What a client may ask in one outage: ten tries, and the one that found out. */
const TRIES = 11;

/** Requests that the service has not answered yet. */
let underWay = 0;

/** Between the players and the service. Counts every request, answered or not. */
class Gate {
  requests: string[] = [];
  state: 'open' | '1027' | 'unreachable' = 'open';
  readonly extra = {
    fetch: (async (url: string, init: RequestInit) => {
      this.requests.push(new URL(url).pathname);
      if (this.state === 'unreachable') throw new TypeError('Failed to fetch');
      if (this.state === '1027')
        return new Response('error code: 1027', { status: 429 });
      underWay++;
      try {
        const answer = await lab.fetch(new URL(url).pathname, {
          method: init.method!,
          body: init.body as string,
        });
        const body = await answer.arrayBuffer();
        const { status, headers } = answer;
        return new Response(body, { status, headers: [...headers] });
      } finally {
        underWay--;
      }
    }) as unknown as typeof fetch,
  };
  /** Requests since the last call. */
  take(): number {
    return this.requests.splice(0).length;
  }
}
const fill = async (pool: 'rooms' | 'relay') => {
  const day = dayOf(lab.now());
  await lab.create(); // The ledger exists from the first room on.
  await lab.writeLedger(
    JSON.stringify({ ...newLedger(day), [pool]: capacity(pool, 0.5) }),
  );
};

type Outage = {
  readonly name: string;
  readonly begin: (gate: Gate) => Promise<unknown> | void;
  /** Why no new room can be made. */
  readonly create: string;
  /** Why a stored seat cannot come back, or null if it can. */
  readonly back: string | null;
  /** The most requests one page makes in the hours after it lost its connection. */
  readonly most: number;
};
const outages: readonly Outage[] = [
  {
    name: 'error 1027 that the page can read',
    begin: (gate) => void (gate.state = '1027'),
    create: 'quota',
    back: 'quota',
    most: 1,
  },
  {
    // Another origin without CORS headers looks like this to a page, error 1027 included.
    name: 'no readable answer',
    begin: (gate) => void (gate.state = 'unreachable'),
    create: 'unreachable',
    back: 'unreachable',
    most: TRIES,
  },
  {
    name: 'Durable Objects fail',
    begin: () => lab.set({ roomsDown: true }),
    create: 'unavailable',
    back: 'unreachable',
    most: TRIES,
  },
  {
    name: 'Durable Objects cannot write',
    begin: () => lab.set({ writesFail: true }),
    // The budget cannot be written either, so its count is unknown.
    create: 'quota',
    back: 'unreachable',
    most: TRIES,
  },
  {
    name: 'the room budget is closed',
    begin: () => fill('rooms'),
    create: 'quota',
    back: null,
    most: 1,
  },
  {
    name: 'the budget does not answer',
    begin: () => lab.set({ budgetDown: true }),
    create: 'quota',
    back: null,
    most: 1,
  },
];

afterEach(async () => {
  for (const { session } of Player.all.splice(0)) session.close();
  await lab.set({ budgetDown: false, roomsDown: false, writesFail: false });
  // A new day also opens the budget again.
  await lab.advance(86_400_000);
});

/** The clocks of the pages stand still until every answer of the real service is there. */
const settle = async () => {
  do await new Promise((resolve) => setTimeout(resolve, 5));
  while (underWay > 0);
};
/**
 * Lets the clocks of all pages run. Every timer that is due fires. The room's own clock stands still
 * unless `together`: then each of its answers moves the deadline of a paused match further away.
 */
async function pass(
  players: readonly Player[],
  minutes: number,
  step = 3,
  together = false,
) {
  for (let at = 0; at < minutes; at += step) {
    if (together) await lab.advance(step * MINUTE);
    for (const { clock } of players) clock.skip(step * MINUTE);
    await settle();
  }
}

describe.each(outages)('$name', ({ begin, create, back, most }) => {
  test('a direct match goes on to its result, new rooms end, and nobody storms', async () => {
    const gate = new Gate();
    const extra = { ...gate.extra, rtc: new FakeRtc().port };
    const players = await playing(lab, 2, extra);
    expect(players[0]!.now.mode).toBe('direct');
    await play(players, 2);
    gate.take();

    await begin(gate);
    for (const { net } of players) {
      net.state.down = gate.state !== 'open';
      net.cut();
    }
    await play(players, 2);
    // Fifteen hours. The room itself lives for twelve.
    await pass(players, 60);
    const first = gate.take();
    expect(first).toBeLessThanOrEqual(most * players.length);
    await pass(players, 14 * 60, 60);
    expect(gate.take()).toBeLessThanOrEqual(back === null ? 2 : 0);

    for (const { now } of players) {
      if (back !== null)
        expect(now.service).toMatchObject({ state: 'stopped', reason: back });
      expect(now).toMatchObject({ mode: 'direct', matchStatus: 'playing' });
    }
    await play(players);
    const [one, two] = players.map(({ now }) => now.match!.result);
    expect(one?.winners).toHaveLength(1);
    expect(two).toEqual(one);
    gate.take();

    const visitor = new Player(lab, 'Visitor', gate.extra);
    await expect(
      visitor.session.createRoom({ playerName: 'Visitor', ...toy }),
    ).rejects.toMatchObject({ code: create });
    await pass([visitor], 60);
    expect(gate.take()).toBe(1);
  });
});

test('error 1027 names the next reset, and pressing retry until then asks nothing', async () => {
  await lab.advance(2 * 86_400_000);
  const gate = new Gate();
  const player = new Player(lab, 'Player', gate.extra);
  await player.session.createRoom({ playerName: 'Player', ...toy });
  await player.until('the room', ({ seats }) => seats.length === 1);
  gate.state = '1027';
  player.net.state.down = true;
  player.net.cut();
  await pass([player], 3);
  await player.until(
    'the end of the quota',
    ({ service }) => service?.state === 'stopped',
  );
  const service = player.now.service as { reason: string; resetAt: number };
  expect(service.reason).toBe('quota');
  // The date of this device is days behind. The time is still right on its own clock.
  const ahead = lab.now() - Date.now();
  expect(ahead).toBeGreaterThan(86_400_000);
  const wait = service.resetAt - player.clock.now();
  const expected = nextReset(player.clock.now() + ahead) - ahead;
  expect(Math.abs(wait - (expected - player.clock.now()))).toBeLessThan(2_000);
  gate.take();
  for (let press = 0; press < 20; press++) player.session.retryConnection();
  globalThis.dispatchEvent?.(new Event('online'));
  await settle();
  expect(gate.take()).toBe(0);
});

describe('the relay budget is closed', () => {
  test('a relayed match pauses with the reason and the time, a direct one starts', async () => {
    const gate = new Gate();
    const relayed = await playing(lab, 2, gate.extra);
    await play(relayed, 2);
    expect(relayed[1]!.now.mode).toBe('relay');
    // The lease of today is no use tomorrow, and tomorrow has none to give.
    await lab.advance(86_400_000 - (lab.now() % 86_400_000));
    await fill('relay');
    gate.take();
    for (const { net } of relayed) net.state.sent.length = 0;
    const mover = relayed.find(
      ({ now }) =>
        now.seats.find(({ isLocal }) => isLocal)!.seat ===
        relayed[0]!.toy!.turn,
    )!;
    const before = relayed.map(({ now }) => now.match!.revision);
    void mover.session.act({ type: 'roll' });
    for (const player of relayed) {
      const { obstacle } = await player.until(
        'the end of the relay',
        ({ mode }) => mode === 'quota-exhausted',
      );
      expect(obstacle).toMatchObject({ reason: 'quota' });
      expect(Number((obstacle as { resetAt: number }).resetAt)).not.toBeNaN();
    }
    await pass(relayed, 60, 3, true);
    // No frame after the word of the room, no new connection, and few reports of the absence.
    const frames = relayed.flatMap(({ net }) =>
      net.state.sent.filter((item) => typeof item === 'number'),
    );
    expect(frames.length).toBeLessThanOrEqual(4);
    // A page reports the other seat three times at most (REPORTS in session.ts), and answers each
    // report about itself once. Every start and end of an absence moves the deadline of the match,
    // and a page asks the room once per deadline: six absences, and the turn itself. How many of
    // them happen depends on how fast the room answers.
    for (const { net } of relayed) {
      const count = (type: string) =>
        net.state.sent.filter(
          (item) =>
            typeof item === 'string' &&
            (JSON.parse(item) as { type: string }).type === type,
        ).length;
      const [missing, back, asked] = ['missing', 'return', 'state'].map(count);
      expect(missing).toBeLessThanOrEqual(3);
      expect(back).toBeLessThanOrEqual(3);
      expect(asked).toBeLessThanOrEqual(2 * 6 + 1);
      expect(
        net.state.sent.filter((item) => typeof item === 'string'),
      ).toHaveLength(missing! + back! + asked!);
    }
    for (const { net } of relayed) net.state.sent.length = 0;
    await pass(relayed, 180, 30, true);
    expect(relayed.flatMap(({ net }) => net.state.sent)).toEqual([]);
    expect(gate.take()).toBe(0);
    expect(relayed.map(({ now }) => now.match!.result)).toEqual([null, null]);
    for (const [index, { now }] of relayed.entries())
      expect(now.match!.revision).toBeGreaterThanOrEqual(before[index]!);

    // Rooms are paid from another pool, and a direct match needs no relay.
    const direct = await playing(lab, 2, {
      ...gate.extra,
      rtc: new FakeRtc().port,
    });
    await play(direct);
    expect(direct[0]!.now.match!.result?.winners).toHaveLength(1);
  });

  test('a table that needs the relay says so before the match', async () => {
    await fill('relay');
    const gate = new Gate();
    const waiting = gather(lab, 2, gate.extra);
    waiting.catch(() => undefined);
    await settle();
    const host = Player.all[0]!;
    await host.until('the reason', ({ mode }) => mode === 'quota-exhausted');
    expect(host.session.startMatch()).toBe('not-ready');
    await expect(waiting).rejects.toThrow();
    expect(gate.take()).toBe(2);
  });
});
