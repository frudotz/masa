const VERSION = 2;
export type StoreName = 'seats' | 'matches' | 'log' | 'secrets' | 'votes';

/**
 * One IndexedDB database for credentials and matches. The browser evicts an origin's storage as a
 * whole, so a seat that still has its key also still has everything it signed with that key.
 */
export class Database {
  private connection: Promise<IDBDatabase> | null = null;

  constructor(
    private readonly factory: IDBFactory,
    private readonly name = 'masa',
  ) {}

  /**
   * Resolves only when the transaction is complete. A request that succeeded can still be undone:
   * by an abort, a full disk or a closing browser. `work` queues requests and returns a function
   * that reads their results.
   */
  async transact<T>(
    stores: readonly StoreName[],
    mode: 'readonly' | 'readwrite',
    work: (transaction: IDBTransaction) => () => T,
  ): Promise<T> {
    const database = await this.open();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction([...stores], mode, {
        durability: mode === 'readwrite' ? 'strict' : 'default',
      });
      const result = work(transaction);
      transaction.oncomplete = () => resolve(result());
      transaction.onabort = () =>
        reject(
          transaction.error ??
            new DOMException('Transaction aborted', 'AbortError'),
        );
    });
  }

  async close(): Promise<void> {
    const { connection } = this;
    this.connection = null;
    (await connection?.catch(() => null))?.close();
  }

  private open(): Promise<IDBDatabase> {
    const connection = (this.connection ??= new Promise((resolve, reject) => {
      const request = this.factory.open(this.name, VERSION);
      request.onupgradeneeded = ({ oldVersion }) => {
        const database = request.result;
        database.createObjectStore('votes', {
          keyPath: ['room', 'match', 'roster'],
        });
        if (oldVersion > 0) return;
        database.createObjectStore('seats', { keyPath: 'room' });
        database
          .createObjectStore('matches', { keyPath: 'start' })
          .createIndex('room', 'room');
        database.createObjectStore('log', { keyPath: ['start', 'revision'] });
        database.createObjectStore('secrets', {
          keyPath: ['start', 'revision', 'hash'],
        });
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const database = request.result;
        // The next transaction opens a new connection.
        const forget = () => {
          if (this.connection === connection) this.connection = null;
        };
        database.onclose = forget;
        database.onversionchange = () => {
          database.close();
          forget();
        };
        resolve(database);
      };
    }));
    connection.catch(() => {
      if (this.connection === connection) this.connection = null;
    });
    return connection;
  }
}
