import { DurableObject } from 'cloudflare:workers';
import type { Env } from './env';
import {
  charge,
  closedLedger,
  dayOf,
  denied,
  newLedger,
  parseLedger,
  parseShare,
} from './ledger';
import type { Kind, Ledger, Reservation } from './ledger';

export type CodeEntry = {
  /** SHA-256 of the short code. */
  readonly code: string;
  readonly room: string;
  readonly until: number;
};

/**
 * One object per account. It counts reservations and maps short codes to rooms, because a new
 * room needs both and one call is cheaper than two. It is never asked per message.
 */
export class Budget extends DurableObject<Env> {
  protected now(): number {
    return Date.now();
  }

  private tables(): boolean {
    return (
      this.ctx.storage.sql
        .exec("SELECT 1 FROM sqlite_master WHERE name = 'ledger'")
        .toArray().length > 0
    );
  }

  /**
   * Null: the count is unknown. Only an empty database, the very first use, counts as zero. That
   * zero is stored at once, so that a first call that is refused does not look like a lost count.
   */
  private load(day: number): Ledger | null {
    const { sql } = this.ctx.storage;
    if (!this.tables()) {
      sql.exec(
        'CREATE TABLE codes (code TEXT PRIMARY KEY, room TEXT NOT NULL, until INTEGER NOT NULL) WITHOUT ROWID',
      );
      sql.exec(
        'CREATE TABLE ledger (id INTEGER PRIMARY KEY, body TEXT NOT NULL)',
      );
      const ledger = newLedger(day);
      this.save(ledger);
      return ledger;
    }
    const [row] = sql.exec('SELECT body FROM ledger').toArray();
    try {
      return parseLedger(JSON.parse(String(row?.['body'])));
    } catch {
      return null;
    }
  }

  private save(ledger: Ledger): void {
    this.ctx.storage.sql.exec(
      'INSERT INTO ledger VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET body = excluded.body',
      JSON.stringify(ledger),
    );
  }

  /** False if a live room already has this code. */
  private register({ code, room, until }: CodeEntry): boolean {
    return (
      this.ctx.storage.sql
        .exec(
          `INSERT INTO codes VALUES (?, ?, ?) ON CONFLICT (code) DO UPDATE
           SET room = excluded.room, until = excluded.until WHERE until <= ? RETURNING code`,
          code,
          room,
          until,
          this.now(),
        )
        .toArray().length === 1
    );
  }

  reserve(kind: Kind, network: number | null, entry?: CodeEntry): Reservation {
    const now = this.now();
    const today = dayOf(now);
    return this.ctx.storage.transactionSync((): Reservation => {
      let ledger = this.load(today);
      if (!ledger) {
        this.save(closedLedger(today));
        return denied('unknown', now);
      }
      if (ledger.day > today) return denied('unknown', now);
      if (ledger.day < today) {
        ledger = newLedger(today);
        this.ctx.storage.sql.exec('DELETE FROM codes WHERE until <= ?', now);
      }
      const result = charge(
        ledger,
        kind,
        parseShare(this.env.ACCOUNT_SHARE),
        network,
      );
      if (!result) return denied('daily', now);
      this.save(result.ledger);
      const code =
        entry !== undefined && result.reserved.code && this.register(entry);
      return { ...result.reserved, code };
    });
  }

  resolve(code: string): string | null {
    if (!this.tables()) return null;
    const [row] = this.ctx.storage.sql
      .exec(
        'SELECT room FROM codes WHERE code = ? AND until > ?',
        code,
        this.now(),
      )
      .toArray();
    return row ? String(row['room']) : null;
  }

  replaceCode(old: string | null, entry: CodeEntry): boolean {
    return this.ctx.storage.transactionSync(() => {
      if (!this.tables()) return false;
      if (old !== null)
        this.ctx.storage.sql.exec('DELETE FROM codes WHERE code = ?', old);
      return this.register(entry);
    });
  }
}
