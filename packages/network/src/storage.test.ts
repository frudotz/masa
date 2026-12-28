import { afterEach, expect, test, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { Database } from '@masa/lobby';
import { matchStore } from './index';
import { agreement, Table } from '../test/table';

afterEach(() => vi.restoreAllMocks());

/** Every write of a match fails as on a full disk, until `restoreAllMocks`. */
function fullDisk() {
  const { put } = IDBObjectStore.prototype;
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
    this: IDBObjectStore,
    ...input
  ) {
    if (this.name === 'matches')
      throw new DOMException('Full', 'QuotaExceededError');
    return put.apply(this, input);
  });
}

test('a full disk stops the match without a signature, and space heals it', async () => {
  const table = await Table.playing(2);
  await table.play(2);
  const signed = table.signed.length;
  fullDisk();
  // The player hears of it: the move is refused, and it was never stored, signed or sent.
  expect(await table.act(0)).toBe(false);
  expect(table.match(0).problem).toBe('storage');
  for (let second = 0; second < 10; second++) {
    table.clock.advance(1_000);
    await table.idle();
    expect(table.match(0).problem).toBe('storage');
  }
  expect(table.signed).toHaveLength(signed);
  vi.restoreAllMocks();
  await table.match(0).retry();
  await table.idle();
  expect(table.match(0).problem).toBeNull();
  await table.play(2);
  const [host, guest] = agreement(table);
  expect({ ...host, seat: 0 }).toEqual({ ...guest, seat: 0 });
  expect(table.violations).toEqual([]);
  expect(table.equivocations()).toEqual([]);
});

test('a database that does not open rejects, and the next call tries again', async () => {
  const factory = new IDBFactory();
  const open = vi.spyOn(factory, 'open').mockImplementationOnce(() => {
    const request = {} as IDBOpenDBRequest;
    const error = new DOMException('No', 'UnknownError');
    Object.assign(request, { error });
    queueMicrotask(() => request.onerror?.(new Event('error')));
    return request;
  });
  const store = matchStore(new Database(factory));
  await expect(store.load('START', 0)).rejects.toThrow('No');
  await expect(store.load('START', 0)).resolves.toBeNull();
  expect(open).toHaveBeenCalledTimes(2);
});
