import type { Body, Signed } from '@masa/protocol';
import { ABSENCE_MS, AGREEMENT_MS, RETURN_ONLY_MS } from './limits';

type EndReason =
  /** A seat stayed away for 120 s. */
  | 'timeout'
  /** Not every remaining seat consented within 30 s. */
  | 'no-agreement'
  /** A seat left or was kicked, and nobody can go on without it. */
  | 'left';

/** What the room service knows of a match. It never sees moves. */
export type Match = {
  /** Given out by the room, so that nobody accepts the START of an earlier match. */
  id: string;
  start: {
    /** The START_CERTIFICATE as received. It holds the keys that verify later evidence. */
    wire: string;
    hash: string;
    information: 'open' | 'hidden';
    players: readonly number[];
  } | null;
  /** The last epoch whose opening all its members signed. */
  epoch: {
    number: number;
    members: readonly number[];
    authority: number;
    opening: string;
  } | null;
  /** Seats whose loss a member reported. `gone` seats left the room and cannot return. */
  away: { seat: number; since: number; gone: boolean }[];
  /** Once this exists, the way back is closed for `seat` and the others may consent. */
  removal: {
    seat: number;
    since: number;
    consents: Signed<Body<'CONSENT'>>[];
  } | null;
  /** Decided once per epoch. It stays until its BASE evidence arrives. */
  grant: Body<'GRANT'> | null;
  ended: EndReason | null;
};

export const newMatch = (id: string): Match => ({
  id,
  start: null,
  epoch: null,
  away: [],
  removal: null,
  grant: null,
  ended: null,
});

export const running = (match: Match): boolean =>
  match.start !== null && match.ended === null;

/** Members, authority and epoch that messages have to follow now. */
export const roles = (match: Match) =>
  match.grant ? { ...match.grant, number: match.grant.epoch } : match.epoch;

const remaining = (match: Match): readonly number[] =>
  match.epoch?.members.filter((seat) => seat !== match.removal?.seat) ?? [];

/** Deadlines are checked when something happens. There is no timer behind them. */
export function overdue(match: Match, now: number): EndReason | null {
  const { removal, away } = match;
  if (!running(match)) return null;
  if (
    removal &&
    !match.grant &&
    removal.consents.length < remaining(match).length &&
    now - removal.since >= AGREEMENT_MS
  )
    return 'no-agreement';
  return away.some(
    ({ seat, since }) => seat !== removal?.seat && now - since >= ABSENCE_MS,
  )
    ? 'timeout'
    : null;
}

export function canReport(match: Match, by: number, seat: number): boolean {
  const members = match.epoch?.members ?? [];
  return (
    running(match) &&
    by !== seat &&
    members.includes(by) &&
    members.includes(seat) &&
    !match.away.some((item) => item.seat === seat)
  );
}

export type Return = 'back' | 'not-away' | 'removed';
export function canReturn(match: Match, seat: number): Return {
  const members = match.epoch?.members ?? [];
  if (match.removal?.seat === seat || !members.includes(seat)) return 'removed';
  return match.away.some((item) => item.seat === seat) ? 'back' : 'not-away';
}

/** ADR-0003: open information, three or more seats, exactly one away, and an opened epoch. */
export function canRemove(
  match: Match,
  by: number,
  seat: number,
  now: number,
): boolean {
  const [away] = match.away;
  return (
    running(match) &&
    match.start?.information === 'open' &&
    match.epoch !== null &&
    match.epoch.members.length >= 3 &&
    match.epoch.members.includes(by) &&
    by !== seat &&
    match.grant === null &&
    match.removal === null &&
    match.away.length === 1 &&
    away?.seat === seat &&
    (away.gone || now - away.since >= RETURN_ONLY_MS)
  );
}

export function canConsent(match: Match, consent: Body<'CONSENT'>): boolean {
  return (
    running(match) &&
    match.grant === null &&
    match.removal?.seat === consent.removed &&
    match.epoch?.number === consent.epoch &&
    remaining(match).includes(consent.seat) &&
    !match.removal.consents.some(({ body }) => body.seat === consent.seat)
  );
}

/** Null until every remaining seat consented. A second GRANT for one epoch is impossible. */
export function nextGrant(
  match: Match,
  room: string,
  consents: string,
): Body<'GRANT'> | null {
  const { epoch, removal, start } = match;
  const members = remaining(match);
  if (
    !running(match) ||
    !start ||
    !epoch ||
    !removal ||
    match.grant ||
    members.length < 2 ||
    removal.consents.length !== members.length
  )
    return null;
  return {
    kind: 'GRANT',
    room,
    start: start.hash,
    epoch: epoch.number + 1,
    removed: removal.seat,
    members,
    authority: members.includes(epoch.authority)
      ? epoch.authority
      : members[0]!,
    consents,
    previousOpening: epoch.opening,
  };
}

export function openEpoch(match: Match, opening: string): void {
  const { grant } = match;
  if (!grant) return;
  match.epoch = {
    number: grant.epoch,
    members: grant.members,
    authority: grant.authority,
    opening,
  };
  match.away = match.away.filter(({ seat }) => seat !== grant.removed);
  match.removal = null;
  match.grant = null;
}

/** A seat left the room. Its way back closes here, without the 30 s of a mere absence. */
export function loseForGood(match: Match, seat: number, now: number): void {
  const { start, epoch } = match;
  if (!running(match) || !epoch?.members.includes(seat)) return;
  if (match.removal?.seat === seat) return;
  if (start?.information === 'hidden' || epoch.members.length < 3) {
    match.ended = 'left';
    return;
  }
  match.away = [
    ...match.away.filter((item) => item.seat !== seat),
    { seat, since: now, gone: true },
  ];
}
