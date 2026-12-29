import {
  EMPTY_ROOM_MS,
  RESUMES,
  ROOM_LIFE_MS,
  SEATS,
  TICKET_MS,
} from './limits';
import type { Match } from './match';
import { same } from './secrets';
import type { Traffic, Window } from './traffic';

/** Every credential in here is a SHA-256 hash. */
export type Ticket = { readonly hash: string; readonly until: number };
export type Seat = {
  readonly seat: number;
  readonly name: string;
  resume: string;
  /** Lets a client repeat a resume whose answer it lost. */
  previous: string | null;
  ticket: Ticket | null;
  /** Counts accepted sockets. Only the newest one is valid. */
  connection: number;
  /** Identifies the signing key. A seat number that is used again gets a new session. */
  session: number;
  signingKey: string | null;
  resumes: Window;
  /** HTTP requests of its whole life, without those it made as the owner. */
  entries: number;
};
export type Knock = {
  readonly id: string;
  readonly name: string;
  readonly resume: string;
  readonly until: number;
  ticket: Ticket | null;
  tickets: number;
};
/** Use of the reserved blocks on one UTC day. */
export type Allowance = {
  day: number;
  blocks: number;
  requests: number;
  rows: number;
  /** Blocks of all days. */
  total: number;
};
export type RoomState = {
  readonly id: string;
  readonly created: number;
  /** Group of the network it was created from, which its blocks are counted for. */
  readonly network: number;
  emptySince: number | null;
  /** Signs ROSTER and GRANT of this room only. It never leaves this object. */
  readonly signingKey: JsonWebKey;
  readonly publicKey: string;
  /** Null while a new one is on its way. */
  invite: string | null;
  /** Counts invites, so that a slow registration cannot overwrite a newer one. */
  invites: number;
  /** New seats and knock tickets of this invite. */
  entries: number;
  rotates: Window;
  /** False if the budget allowed a link-only room. */
  readonly codes: boolean;
  code: string | null;
  locked: boolean;
  owner: number;
  sessions: number;
  seats: Seat[];
  knocks: Knock[];
  match: Match;
  scarce: boolean;
  /** Relay leases of the whole life, and the match that got the last one. */
  leases: { used: number; match: string | null };
  /** Set while no socket is open to carry it. */
  traffic: Traffic | null;
  allowance: Allowance;
};

export const expiry = (state: RoomState): number =>
  Math.min(
    state.created + ROOM_LIFE_MS,
    (state.emptySince ?? Infinity) + EMPTY_ROOM_MS,
  );

/** A number that a running match still uses is not given to somebody else. */
export function freeSeat(state: RoomState): number | null {
  const players = state.match.start?.players ?? [];
  for (let seat = 0; seat < SEATS; seat++) {
    if (
      !players.includes(seat) &&
      !state.seats.some((taken) => taken.seat === seat)
    )
      return seat;
  }
  return null;
}

export const newSeat = (
  seat: number,
  name: string,
  resume: string,
  now: number,
): Seat => ({
  seat,
  name,
  resume,
  previous: null,
  ticket: null,
  connection: 0,
  session: 0,
  signingKey: null,
  resumes: { from: now, used: 0 },
  entries: 1,
});

export const newTicket = (hash: string, now: number): Ticket => ({
  hash,
  until: now + TICKET_MS,
});

export const holdsTicket = (
  holder: { readonly ticket: Ticket | null },
  hash: string,
  now: number,
): boolean =>
  holder.ticket !== null &&
  now < holder.ticket.until &&
  same(holder.ticket.hash, hash);

/** The seat with the owner's rights: the wished one if possible, and rather one that is here. */
export function heirOf(
  { seats, owner }: RoomState,
  online: (seat: number) => boolean,
  wish: number | null = null,
): number {
  const left = seats
    .map(({ seat }) => seat)
    .sort(
      (one, other) =>
        Number(other === wish) - Number(one === wish) || one - other,
    );
  return left.find(online) ?? left[0] ?? owner;
}

/** ADR-0004: `rotate` a matching token, `repeat` an answered request, refuse everything else. */
export function matchResume(
  state: RoomState,
  current: string,
  next: string,
): { readonly seat: number; readonly step: 'rotate' | 'repeat' } | null {
  if (same(current, next)) return null;
  for (const { seat, resume, previous } of state.seats) {
    if (same(resume, current)) return { seat, step: 'rotate' };
    if (same(previous, current) && same(resume, next))
      return { seat, step: 'repeat' };
  }
  return null;
}

/** Requests of the owner are the room's, not a part of a guest's share. */
export function countEntry({ owner }: RoomState, seat: Seat): void {
  if (seat.seat !== owner) seat.entries++;
}

/** False when a seat resumes too often. Counts this attempt otherwise. */
export function countResume(seat: Seat, now: number): boolean {
  if (now - seat.resumes.from >= RESUMES.ms)
    seat.resumes = { from: now, used: 0 };
  return ++seat.resumes.used <= RESUMES.limit;
}
