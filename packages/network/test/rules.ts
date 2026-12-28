import { expect } from 'vitest';
import type { MatchStore } from '../src/index';
import { Table } from './table';
import type { Product } from './table';

/**
 * Rules that must never break. Each check runs against the product and again against builds in
 * which the rule is broken on purpose. There it has to fail.
 */
export type Rule = {
  readonly name: string;
  readonly check: (lib: Product) => Promise<void>;
  readonly broken: readonly {
    readonly file: string;
    readonly find: string;
    readonly replace: string;
  }[][];
};

/** Aborts the `nth` write of a match after its last request has succeeded. */
export function abortWrite(nth: number) {
  const { put } = IDBObjectStore.prototype;
  let left = nth;
  IDBObjectStore.prototype.put = function (...input) {
    const request = put.apply(this, input);
    if (this.name === 'matches' && --left === 0) {
      const { transaction } = this;
      request.addEventListener('success', () => transaction.abort());
    }
    return request;
  };
  return {
    undo: () => {
      IDBObjectStore.prototype.put = put;
    },
    happened: () => left <= 0,
  };
}

const storedBeforeSigned: Rule = {
  name: 'a signature is made only for what is durable',
  async check(lib) {
    let nth = 0;
    let happened = true;
    while (happened) {
      const table = await Table.playing(3, { lib });
      await table.play(1);
      const fault = abortWrite(++nth);
      try {
        await table.act(1);
        happened = fault.happened();
      } finally {
        fault.undo();
      }
      expect(table.violations, 'write ' + nth).toEqual([]);
      const problems = () => [0, 1, 2].map((seat) => table.match(seat).problem);
      expect(problems().includes('storage'), 'write ' + nth).toBe(happened);
      // It repairs itself. Nothing is lost except a move that was never stored.
      table.clock.advance(1_000);
      await table.idle();
      expect(problems()).toEqual([null, null, null]);
      if (table.match(0).state.head.revision === 1) await table.act(1);
      await table.play(1);
      expect(table.violations).toEqual([]);
      expect(table.equivocations()).toEqual([]);
      const heads = [0, 1, 2].map((seat) => table.match(seat).state.head);
      expect(heads).toEqual(heads.map(() => heads[0]));
      expect(heads[0]!.revision).toBe(3);
    }
    expect(nth).toBeGreaterThan(6);
  },
  broken: [
    // Trusts the success of the last request, and what it wanted to write. Each of the two alone is
    // harmless: reading back waits for the transaction, and waiting makes reading back redundant.
    [
      {
        file: 'database.ts',
        find: 'transaction.oncomplete = () => resolve(result());',
        replace: `let requests = 0;
      transaction.addEventListener('success', () => {
        if (mode === 'readwrite' && ++requests === 2) resolve(result());
      });
      transaction.oncomplete = () => resolve(result());`,
      },
      {
        file: 'match.ts',
        find: 'await this.read();\n    return saved;',
        replace: `this.state = state;
    this.action = action;
    this.version++;
    if (secret) this.secrets.set(secret.hash, secret.value);
    return saved;`,
      },
    ],
    // Signed and sent from memory, stored afterwards.
    [
      {
        file: 'match.ts',
        find: 'const saved = await this.options.store.save(',
        replace: `this.state = state;
    this.action = action;
    for (const body of signingIntents(state)) await this.sign(body);
    const saved = await this.options.store.save(`,
      },
    ],
  ],
};

const oneVotePerRevision: Rule = {
  name: 'two tabs of one seat never sign two different things',
  async check(lib) {
    let rolls = 0;
    const table = await Table.playing(2, {
      lib,
      // Each tab of the host would roll another number.
      roll: () => 1 + (rolls++ % 3),
      wrapStore: differentSpeeds(),
    });
    const first = table.tabs.get(0)!;
    const second = await table.open(0);
    await Promise.all([
      first.match.linked(1),
      second.match.linked(1),
      table.match(1).linked(0),
    ]);
    const moves = [first, second].map(({ match }) =>
      match.act({ type: 'roll' }),
    );
    for (const move of moves) table.track(move);
    await table.idle();
    expect(table.equivocations()).toEqual([]);
    expect(table.violations).toEqual([]);
    await first.match.retry();
    await table.idle();
    expect(first.match.state.head).toEqual(second.match.state.head);
    expect(first.match.state.head.revision).toBe(1);
  },
  broken: [
    // Neither the lock nor the compare-and-swap.
    [
      {
        file: 'match.ts',
        find: `const result = await this.options.locks.request(
          'masa-match:' + this.start,`,
        replace: `const result = await (async (_: string, w: () => Promise<Awaited<T>>) => w())(
          '',`,
      },
      {
        file: 'store.ts',
        find: 'if (current.result?.version !== version) return;',
        replace: 'if (!current.result) return;',
      },
    ],
  ],
};

/** Tabs write at different speeds, so that each could sign before it sees the other's draft. */
function differentSpeeds() {
  let tabs = 0;
  return (store: MatchStore): MatchStore => {
    const delay = 4 + 9 * (tabs++ % 3);
    return {
      ...store,
      async save(...input) {
        await new Promise((resolve) => setTimeout(resolve, delay));
        return store.save(...input);
      },
    };
  };
}

export const rules = [storedBeforeSigned, oneVotePerRevision];
