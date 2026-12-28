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
  closed: { room: Closed | null; relay: Closed | null };
  window: Window;
  /** Per seat number, so that a new connection does not start at zero. */
  strikes: Record<number, Window>;
};

export const newTraffic = (now: number): Traffic => ({
  day: dayOf(now),
  messages: 0,
  credit: 0,
  closed: { room: null, relay: null },
  window: newWindow(now),
  strikes: {},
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
  window: Window;
  /** The absent seat this one wants to go on without. Lost with the socket. */
  asks: Ask | null;
};
export type Attachment =
  | (Omit<Link, 'socket'> & { readonly traffic: Traffic })
  | { readonly knock: string };

export type Failure = {
  readonly type: 'error';
  readonly code: ErrorCode;
  readonly lane?: 'room' | 'relay';
  readonly reason?: Denied['reason'];
  readonly resetAt?: number;
};
