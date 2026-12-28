/** Browser-local values. A successful request can still abort, so wait for complete. */
export class Storage {
  private connection?: Promise<IDBDatabase>;
  constructor(private readonly factory: IDBFactory = indexedDB) {}

  private open() {
    return (this.connection ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = this.factory.open('masa-runtime', 1);
      request.onupgradeneeded = () =>
        request.result.createObjectStore('values');
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => db.close();
        resolve(db);
      };
      request.onerror = () => reject(request.error);
    }));
  }

  /** A synchronous update runs under the transaction's exclusive lock, also across tabs. */
  async update<T>(
    key: string,
    change?: (old: T | undefined) => T | undefined,
  ): Promise<T | undefined> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('values', change ? 'readwrite' : 'readonly', {
        durability: change ? 'strict' : 'default',
      });
      const store = tx.objectStore('values');
      const read: IDBRequest<T | undefined> = store.get(key);
      let result: T | undefined;
      read.onsuccess = () => {
        result = read.result;
        if (!change) return;
        try {
          result = change(result);
          if (result === undefined) store.delete(key);
          else store.put(result, key);
        } catch (error) {
          tx.abort();
          reject(error);
        }
      };
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error ?? new Error('Storage aborted'));
    });
  }

  /** Exactly one value even if two tabs race, or the first one closes before it signs. */
  async once<T>(key: string, create: () => T): Promise<T> {
    return (await this.update<T>(key, (old) => old ?? create()))!;
  }
}
