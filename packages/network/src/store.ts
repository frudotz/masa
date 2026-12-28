import type { Database } from '@masa/lobby';
import type { Json } from '@masa/game-sdk';
import type { CommittedEntry, EpochRecord } from '@masa/protocol';

/** A move of this seat that is not committed yet. It is stored before it is signed and sent. */
export type PendingAction = {
  /** Also the action id: one revision holds one action, so a repeated one has one effect. */
  readonly revision: number;
  readonly payload: Json;
};
/** What this seat knows about one entry beyond its signatures: facts, salt, engine entry. */
export type Secret = {
  readonly revision: number;
  readonly hash: string;
  readonly value: Json;
};
export type SavedMatch = {
  readonly start: string;
  readonly room: string;
  /** START certificate as received. */
  readonly certificate: Uint8Array<ArrayBuffer>;
  readonly version: number;
  readonly record: EpochRecord;
  readonly action: PendingAction | null;
};
export type Loaded = SavedMatch & {
  /** Rows after the revision asked for, and secrets of those rows and of open proposals. */
  readonly rows: readonly CommittedEntry[];
  readonly secrets: readonly Secret[];
};
export type Change = {
  readonly record: EpochRecord;
  readonly append: readonly CommittedEntry[];
  readonly secret: Secret | null;
  readonly action: PendingAction | null;
};

export interface MatchStore {
  load(start: string, after: number): Promise<Loaded | null>;
  /** Does nothing if the match is there already. */
  create(match: SavedMatch): Promise<void>;
  /**
   * Compare-and-swap of the record, the new log rows and the secret in one transaction. False if
   * `version` is not the stored one. Any other failure rejects, and then nothing was written.
   */
  save(start: string, version: number, change: Change): Promise<boolean>;
}

export function matchStore(database: Database): MatchStore {
  return {
    load: (start, after) =>
      database.transact(
        ['matches', 'log', 'secrets'],
        'readonly',
        (transaction) => {
          const rows = IDBKeyRange.bound([start, after + 1], [start, []]);
          const match: IDBRequest<SavedMatch | undefined> = transaction
            .objectStore('matches')
            .get(start);
          const log: IDBRequest<{ entry: CommittedEntry }[]> = transaction
            .objectStore('log')
            .getAll(rows);
          const secrets: IDBRequest<Secret[]> = transaction
            .objectStore('secrets')
            .getAll(rows);
          return () =>
            match.result
              ? {
                  ...match.result,
                  rows: log.result.map(({ entry }) => entry),
                  secrets: secrets.result,
                }
              : null;
        },
      ),
    create: (match) =>
      database.transact(['matches'], 'readwrite', (transaction) => {
        const matches = transaction.objectStore('matches');
        const existing = matches.getKey(match.start);
        existing.onsuccess = () => {
          if (existing.result === undefined) matches.add(match);
        };
        return () => undefined;
      }),
    save: (start, version, { record, append, secret, action }) =>
      database.transact(
        ['matches', 'log', 'secrets'],
        'readwrite',
        (transaction) => {
          let swapped = false;
          const matches = transaction.objectStore('matches');
          const current: IDBRequest<SavedMatch | undefined> =
            matches.get(start);
          current.onsuccess = () => {
            if (current.result?.version !== version) return;
            swapped = true;
            matches.put({
              ...current.result,
              version: version + 1,
              record,
              action,
            } satisfies SavedMatch);
            const log = transaction.objectStore('log');
            // `add` fails on an existing row: the log is append-only.
            for (const entry of append)
              log.add({ start, revision: entry.tip.revision, entry });
            if (secret)
              transaction.objectStore('secrets').put({ start, ...secret });
          };
          return () => swapped;
        },
      ),
  };
}
