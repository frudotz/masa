import { afterEach, describe, expect, test, vi } from 'vitest';
import { canonicalBytes } from '@masa/game-engine';
import { encodeWire, signBody, webCryptoP256 } from '@masa/protocol';
import type { Body } from '@masa/protocol';
import { Locks } from '../../lobby/test/clock';
import { ABSENCE_MS } from './match';
import type { Game } from './match';
import type { Item } from './packet';
import { agreement, Table } from '../test/table';

afterEach(() => vi.restoreAllMocks());

const text = (item: Item) => new TextDecoder().decode(item);
const holds = (items: readonly Item[], kind: string) =>
  items.some((item) => text(item).includes(`"${kind}"`));
const count = (table: Table, from: number, kind: string) =>
  table.messages.filter((sent) => sent.from === from && holds(sent.items, kind))
    .length;
const heads = (table: Table) =>
  new Set(agreement(table).map(({ head }) => head)).size;
const wait = async (table: Table, ms: number) => {
  const step = Math.max(1_000, ms / 60);
  for (let left = ms; left > 0; left -= step) {
    table.clock.advance(Math.min(left, step));
    await table.idle();
  }
};
const portOf = (table: Table, seat: number) =>
  webCryptoP256(crypto.subtle, table.profiles[seat]!.keys.privateKey);
const digest = (digit: string) =>
  `masa-json-i1-sha256-v1:${digit.repeat(64)}` as const;

/** Writes of one seat fail as on a full disk, until `restoreAllMocks`. */
function fullDisk(seat: number): void {
  const { put } = IDBObjectStore.prototype;
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
    this: IDBObjectStore,
    ...input
  ) {
    const row = input[0] as { record?: { seat?: number } };
    if (this.name === 'matches' && row.record?.seat === seat)
      throw new DOMException('Full', 'QuotaExceededError');
    return put.apply(this, input);
  });
}

describe('messages that get lost', () => {
  test('items may arrive in packets of their own', async () => {
    const table = await Table.playing(3);
    const post = table.post.bind(table);
    table.post = (from, to, items) => {
      for (const item of items) post(from, to, [item]);
    };
    await table.play(3);
    await table.reload(2);
    await table.idle();
    expect(heads(table)).toBe(1);
    expect(table.match(2).state.head.revision).toBe(3);
  });

  test('any one of them is made up for, without a new link', async () => {
    const lose = async (nth: number) => {
      const table = await Table.playing(3);
      await table.play(1);
      const post = table.post.bind(table);
      let left = nth;
      table.post = (from, to, items) => {
        if (--left !== 0) post(from, to, items);
      };
      for (let step = 0; step < 40; step++) {
        const { state, action } = table.match(0);
        if (state.head.revision >= 4 && heads(table) === 1) break;
        const { turn } = table.game(0);
        const mover = table.match(turn);
        const free = !mover.action && !mover.state.localVote && !action;
        if (free && state.head.revision < 4 && heads(table) === 1)
          await table.act(turn);
        else await wait(table, 1_000);
      }
      expect(table.match(0).state.head.revision, 'message ' + nth).toBe(4);
      expect(heads(table), 'message ' + nth).toBe(1);
      expect(table.equivocations()).toEqual([]);
      return left > 0;
    };
    const batch = 8;
    for (let from = 1; ; from += batch) {
      const all = Array.from({ length: batch }, (_, index) => from + index);
      const isOver = await Promise.all(all.map(lose));
      if (!isOver.includes(true)) continue;
      expect(from + isOver.indexOf(true)).toBeGreaterThan(10);
      break;
    }
  }, 60_000);

  test('an answer that never comes is asked for a few times only', async () => {
    const table = await Table.playing(3);
    await table.play(1);
    const post = table.post.bind(table);
    table.post = (from, to, items) => {
      if (from !== 2 && to !== 2) return post(from, to, items);
      table.messages.push({ from, to, items });
    };
    await table.act(1);
    table.messages.length = 0;
    await wait(table, 600_000);
    const asked = table.messages.filter(({ items }) => holds(items, 'SYNC'));
    // Seat 2 owes nothing it knows of. The host waits for its vote, the mover for the result.
    expect(asked.length).toBeGreaterThan(5);
    expect(asked.length).toBeLessThanOrEqual(10);
  });

  test('a player who thinks costs nothing', async () => {
    const table = await Table.playing(3);
    await table.play(2);
    // The table links its seats twice, and the second question of the same moment waits.
    await wait(table, 3_000);
    table.messages.length = 0;
    await wait(table, 600_000);
    expect(table.messages).toEqual([]);
  });

  test('rows of a new epoch may come before its GRANT', async () => {
    const table = await Table.playing(3);
    await table.play(1);
    await table.lose(2);
    await table.goOnWithout(2);
    await table.play(3);
    await table.open(2);
    table.link(2);
    await table.idle();
    table.prove(2);
    await table.idle();
    await wait(table, 5_000);
    expect(table.match(2).state.head).toEqual(table.match(0).state.head);
  });
});

describe('a full disk', () => {
  test('is not asked again and again, and not called healed', async () => {
    const table = await Table.playing(2);
    await table.play(2);
    fullDisk(1);
    table.messages.length = 0;
    await table.act(0);
    expect(table.match(1).problem).toBe('storage');
    for (let step = 0; step < 60; step++) {
      await wait(table, 5_000);
      expect(table.match(1).problem, 'step ' + step).toBe('storage');
    }
    expect(count(table, 1, 'SYNC')).toBe(0);
    // The host cannot know why the vote is missing. It asks a few times.
    expect(count(table, 0, 'SYNC')).toBeLessThanOrEqual(5);
    vi.restoreAllMocks();
    await table.match(1).retry();
    await table.idle();
    expect(table.match(1).problem).toBeNull();
    expect(heads(table)).toBe(1);
    expect(table.match(1).state.head.revision).toBe(3);
  });
});

describe('a tab that lost its lock without noticing', () => {
  /** The first tab stands still with a vote, while a second one consents to go on without seat 2. */
  async function overtaken(stop: 'before' | 'during') {
    const table = await Table.playing(3);
    const old = table.tabs.get(1)!;
    const options = old.match['options'];
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let arrive!: () => void;
    const arrived = new Promise<void>((resolve) => (arrive = resolve));
    let armed = true;
    const pause = async () => {
      if (!armed) return;
      armed = false;
      arrive();
      await gate;
    };
    if (stop === 'before') {
      const load = options.store.load;
      options.store.load = async (...input) => {
        const saved = await load(...input);
        if (saved?.record.localVote) await pause();
        return saved;
      };
    } else {
      const sign = options.port.sign!;
      (options.port as { sign: typeof sign }).sign = async (bytes) => {
        const signature = await sign(bytes);
        if (text(bytes as Item).includes('"VOTE"')) await pause();
        return signature;
      };
    }
    const move = table.match(0).act({ type: 'roll' });
    await arrived;
    table.profiles[1]!.locks = new Locks();
    const next = await table.open(1);
    await next.match.linked(0);
    const { view } = table;
    const since = table.clock.now();
    const match = {
      ...view.match,
      away: [{ seat: 2, since, gone: false, asked: [] }],
      removal: { seat: 2, since },
    };
    const away = { ...view, you: 1, match };
    await next.match.observe({ view: away, online: true });
    await next.match.agree(2);
    const saved = await table.durable(table.profiles[1]!);
    expect(saved!.record.consent).not.toBeNull();
    table.messages.length = 0;
    release();
    await move;
    await table.idle();
    return table;
  }

  test('does not sign after the other one consented', async () => {
    const table = await overtaken('before');
    expect(table.violations).toEqual([]);
    expect(count(table, 1, 'VOTE')).toBe(0);
  });

  test('does not send what it was signing at that moment', async () => {
    const table = await overtaken('during');
    expect(count(table, 1, 'VOTE')).toBe(0);
  });
});

describe('a hostile guest', () => {
  test('cannot fill the memory with BASE signatures', async () => {
    const table = await Table.playing(3);
    const items = await Promise.all(
      Array.from({ length: 40 }, async (_, index) => {
        const hash = digest('a').slice(0, -2) + (index + 16).toString(16);
        return encodeWire(
          await signBody(portOf(table, 1), {
            kind: 'BASE',
            room: 'ROOM',
            start: table.start,
            epoch: 2,
            seat: 1,
            grant: hash,
            tip: { revision: 1, hash },
          } as Body<'BASE'>),
        );
      }),
    );
    table.post(1, 0, items);
    await table.idle();
    expect(table.match(0)['bases'].size).toBeLessThanOrEqual(1);
    await table.play(2);
  });

  test('cannot blame the host for an entry it made itself', async () => {
    const table = await Table.playing(2);
    const entry = await signBody(portOf(table, 1), {
      kind: 'ENTRY',
      room: 'ROOM',
      start: table.start,
      epoch: 1,
      revision: 1,
      previous: table.start,
      seat: 1,
      at: table.clock.now(),
      actor: null,
      input: null,
      event: digest('a'),
      result: null,
    } as Body<'ENTRY'>);
    const wire = encodeWire({ kind: 'PROPOSAL', entry, action: null });
    const detail = canonicalBytes({ detail: { die: 3 } });
    // Both the present form of a proposal and a plain one with a note behind it.
    table.post(1, 0, [enter(wire, detail), wire, detail]);
    await table.idle();
    expect(table.match(0).problem).toBeNull();
    await table.play(2);
  });

  test('gets the log once for many questions, and an honest one is answered', async () => {
    const table = await Table.playing(2);
    await table.play(8);
    const sync = encodeWire({
      kind: 'SYNC',
      room: 'ROOM',
      start: table.start,
      epoch: 1,
      tip: { revision: 0, hash: table.start as never },
    });
    await wait(table, 10_000);
    table.messages.length = 0;
    for (let times = 0; times < 50; times++) table.post(1, 0, [sync]);
    await table.idle();
    await wait(table, 10_000);
    const rows = table.messages
      .filter(({ from }) => from === 0)
      .flatMap(({ items }) => items)
      .filter((item) => holds([item], 'PROPOSAL'));
    expect(rows.length).toBeGreaterThanOrEqual(8);
    expect(rows.length).toBeLessThanOrEqual(16);
  });

  test('evidence that comes again is kept once', async () => {
    const table = await Table.playing(3);
    await table.lose(2);
    // Only seat 0 agrees, so the GRANT for it is not there yet. This one is of an epoch far ahead.
    await table.goOnWithout(2);
    const grant = table['proofs'][0]!;
    const fresh = await Table.playing(3);
    for (let times = 0; times < 30; times++) await fresh.match(1).proof(grant);
    expect(fresh.match(1)['evidence'].length).toBeLessThanOrEqual(1);
  });
});

/** A proposal and its detail as one item. Written out here so that the format stays what it is. */
function enter(proposal: Item, detail: Item): Item {
  const item = new Uint8Array(5 + proposal.length + detail.length);
  const view = new DataView(item.buffer);
  item[0] = 1;
  view.setUint16(1, proposal.length);
  item.set(proposal, 3);
  view.setUint16(3 + proposal.length, detail.length);
  item.set(detail, 5 + proposal.length);
  return item;
}

describe('deadlines after a reload', () => {
  test('of a pause that the room does not know about', async () => {
    const table = await Table.playing(2);
    table.online = false;
    table.show();
    await table.play(1);
    table.kill(1);
    await table.idle();
    await wait(table, 100_000);
    await table.reload(0);
    await wait(table, ABSENCE_MS - 100_000 + 5_000);
    expect(table.match(0).state.endReason).toBe('timeout');
  });

  test('of a change of members that does not finish', async () => {
    const table = await Table.playing(3);
    await table.play(1);
    const post = table.post.bind(table);
    table.post = (from, to, items) => {
      if (from !== 1 || !holds(items, 'BASE')) post(from, to, items);
    };
    await table.lose(2);
    await table.goOnWithout(2);
    expect(table.match(0).state.phase).toBe('recovering');
    await wait(table, 100_000);
    await table.reload(0);
    expect(table.match(0).state.phase).toBe('recovering');
    await wait(table, ABSENCE_MS - 100_000 + 5_000);
    expect(table.match(0).state.endReason).toBe('timeout');
  });
});

test('a visitor who is not in the START gets no message at all', async () => {
  const table = await Table.playing(2);
  const asked: number[] = [];
  const game = table.match(0)['options'].game as { detail: Game['detail'] };
  game.detail = (secret, seat) => {
    asked.push(seat);
    return secret;
  };
  await table.match(0).linked(2);
  await table.play(3);
  await table.match(0).items(2, [
    encodeWire({
      kind: 'SYNC',
      room: 'ROOM',
      start: table.start,
      epoch: 1,
      tip: { revision: 0, hash: table.start as never },
    }),
  ]);
  await table.idle();
  expect(table.messages.filter(({ to }) => to === 2)).toEqual([]);
  expect(new Set(asked)).toEqual(new Set([0, 1]));
});
