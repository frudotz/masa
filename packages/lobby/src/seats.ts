import type { Database } from './database';

/** Everything a browser needs to take its seat again. Never leaves the device. */
export type SeatRecord = {
  readonly room: string;
  /** Resume token the room service knows, and the one that replaces it at the next resume. */
  readonly current: string;
  readonly next: string;
  /** Non-extractable P-256 pair for this room session. */
  readonly keys: CryptoKeyPair;
  readonly signingKey: string;
  /** Signing key of the room, pinned at first sight. */
  readonly roomKey: string | null;
  readonly savedAt: number;
  /** The code this visitor came with, if any. */
  readonly code?: string;
};

export interface SeatStore {
  get(room: string): Promise<SeatRecord | null>;
  /** The seat that was used last. */
  latest(): Promise<SeatRecord | null>;
  put(record: SeatRecord): Promise<void>;
  /** Forgets the seat with its key, votes and logs. Only if the room says that it is over. */
  delete(room: string): Promise<void>;
}

export function seatStore(database: Database): SeatStore {
  const all = () =>
    database.transact(['seats'], 'readonly', (transaction) => {
      const request: IDBRequest<SeatRecord[]> = transaction
        .objectStore('seats')
        .getAll();
      return () => request.result;
    });
  return {
    async get(room) {
      return (await all()).find((record) => record.room === room) ?? null;
    },
    async latest() {
      const records = await all();
      return records.sort((a, b) => b.savedAt - a.savedAt)[0] ?? null;
    },
    put: (record) =>
      database.transact(['seats'], 'readwrite', (transaction) => {
        transaction.objectStore('seats').put(record);
        return () => undefined;
      }),
    delete: (room) =>
      database.transact(
        ['seats', 'matches', 'log', 'secrets', 'votes'],
        'readwrite',
        (transaction) => {
          transaction.objectStore('seats').delete(room);
          transaction
            .objectStore('votes')
            .delete(IDBKeyRange.bound([room], [room, []]));
          const matches = transaction.objectStore('matches');
          const starts = matches.index('room').getAllKeys(room);
          starts.onsuccess = () => {
            for (const start of starts.result as string[]) {
              matches.delete(start);
              const rows = IDBKeyRange.bound([start], [start, []]);
              transaction.objectStore('log').delete(rows);
              transaction.objectStore('secrets').delete(rows);
            }
          };
          return () => undefined;
        },
      ),
  };
}
