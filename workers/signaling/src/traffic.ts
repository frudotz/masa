import type { ErrorCode } from './messages';
import { dayOf } from './ledger';
import type { Denied } from './ledger';

export type Window = { from: number; used: number };
export const newWindow = (now: number): Window => ({ from: now, used: 0 });

/** Fixed window. False when the limit is passed. */
export function tick(
  window: Window,
  now: number,
  rate: { readonly limit: number; readonly ms: number },
): boolean {
  if (now - window.from >= rate.ms) {
    window.from = now;
    window.used = 0;
  }
  return ++window.used <= rate.limit;
}

/** A refusal of the Budget object, kept so that it is not asked again at every message. */
type Closed = { readonly until: number; readonly answer: Denied };

/**
 * Counters of the whole room. Every socket attachment carries a copy, so they survive
 * hibernation without a row. The row that marks the room as empty takes them over.
 */
export type Traffic = {
  day: number;
  /** Text messages and refused frames today. */
  messages: number;
  /** Relay frames left in the current lease. */
  credit: number;
  /** Optional frames while a lease is live. Never replenished by a renewal. */
  idle: number;
  closed: { room: Closed | null; relay: Closed | null };
  /** By seat number. A new connection goes on with them, a new player starts at zero. */
  seats: Record<number, SeatCount>;
};
type SeatCount = {
  readonly messages: Window;
  readonly strikes: Window;
  readonly writes: Window;
  /** Its use of the room's lifetime cap, see SEAT_SHARE. */
  used: number;
};
export const newSeatCount = (now: number): SeatCount => ({
  messages: newWindow(now),
  strikes: newWindow(now),
  writes: newWindow(now),
  used: 0,
});

export const newTraffic = (now: number): Traffic => ({
  day: dayOf(now),
  messages: 0,
  credit: 0,
  idle: 40,
  closed: { room: null, relay: null },
  seats: {},
});

/** Free quota does not carry over, so neither does credit. */
export function rollOver(traffic: Traffic, now: number): void {
  if (traffic.day === dayOf(now)) return;
  traffic.day = dayOf(now);
  traffic.messages = 0;
  traffic.credit = 0;
}

/** `since` ties the request to one absence. */
export type Ask = { readonly seat: number; readonly since: number };

export type Link = {
  readonly socket: WebSocket;
  readonly seat: number;
  readonly connection: number;
  /** Null until the seat registered. */
  keys: { readonly relay: string | null } | null;
  /** The end of the relay pause that this socket was told about. */
  told: number;
  /** The absent seat this one wants to go on without. Lost with the socket. */
  asks: Ask | null;
};
export type Attachment = (
  | (Omit<Link, 'socket'> & { readonly traffic: Traffic })
  | { readonly knock: string }
  /** Its seat was given up and may belong to somebody else by now. */
  | { readonly gone: true }
) & {
  /** Messages after the close. */
  readonly late?: number;
};

export type Failure = {
  readonly type: 'error';
  readonly code: ErrorCode;
  readonly lane?: 'room' | 'relay';
  readonly reason?: Denied['reason'];
  readonly resetAt?: number;
};
