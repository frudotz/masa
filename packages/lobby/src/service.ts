/** Messages of the room service, see docs/research/P-03-room-service.md. */
export type RoomView = {
  readonly type: 'room';
  /** Clock of the room service, for the `since` fields below. */
  readonly now: number;
  readonly room: string;
  readonly roomKey: string;
  readonly you: number;
  readonly owner: number;
  /** The seat every other seat connects to. */
  readonly hub: number;
  readonly locked: boolean;
  readonly relay: 'on' | 'scarce' | 'off';
  readonly seats: readonly {
    readonly seat: number;
    readonly name: string;
    readonly connection: number;
    readonly online: boolean;
  }[];
  readonly match: {
    readonly id: string;
    readonly start: string | null;
    readonly epoch: {
      readonly number: number;
      readonly members: readonly number[];
      readonly authority: number;
      readonly open: boolean;
    } | null;
    readonly away: readonly {
      readonly seat: number;
      readonly since: number;
      readonly gone: boolean;
      /** Seats that want to go on without this one. A lost connection ends the wish. */
      readonly asked: readonly number[];
    }[];
    readonly removal: { readonly seat: number; readonly since: number } | null;
    readonly ended: 'timeout' | 'no-agreement' | 'left' | null;
  };
  readonly knocks?: readonly Knock[];
};
export type Knock = {
  readonly id: string;
  readonly name: string;
  readonly until: number;
};
export type Invite = { readonly secret: string; readonly code: string | null };
export type Candidate = {
  readonly candidate: string;
  readonly sdpMid: string | null;
  readonly sdpMLineIndex: number | null;
};
export type Signal =
  | {
      readonly type: 'description';
      readonly kind: 'offer' | 'answer';
      readonly sdp: string;
    }
  | { readonly type: 'candidates'; readonly candidates: readonly Candidate[] };
export type Failure = {
  readonly type: 'error';
  readonly code:
    | 'format'
    | 'refused'
    /** Too many changes. The same may work some minutes later. */
    | 'rate'
    | 'offline'
    | 'key-locked'
    | 'removed'
    | 'epoch'
    | 'relay-off'
    | 'unavailable'
    | 'quota';
  readonly lane?: 'room' | 'relay';
  /** `room`, `seat`: this room or seat used all it may ever use, and only a new room helps. */
  readonly reason?: 'daily' | 'unknown' | 'room' | 'seat';
  readonly resetAt?: number;
};
export type ServerMessage =
  | RoomView
  | (Signal & { readonly from: number })
  | ({ readonly type: 'invite' } & Invite)
  | { readonly type: 'knock'; readonly until: number }
  | Failure;

export type Command =
  | (Signal & { readonly to: number })
  | { readonly type: 'admit'; readonly knock: string; readonly accept: boolean }
  | {
      readonly type: 'kick' | 'missing' | 'remove';
      readonly seat: number;
    }
  | { readonly type: 'lock'; readonly locked: boolean }
  | { readonly type: 'state'; readonly match: string | null }
  | { readonly type: 'rotate' | 'next' | 'leave' | 'return' };

export type RoomErrorCode =
  /** Wrong link or code, full, locked or expired. The service does not say which. */
  | 'refused'
  /** Free daily quota is used up, or its state is unknown. See `resetAt`. */
  | 'quota'
  /** This room, or this seat in it, has used all it may ever use. A new room works. */
  | 'used-up'
  | 'rate'
  | 'format'
  | 'unavailable'
  /** No answer: offline, or the service is down. */
  | 'unreachable'
  /** The browser refused to store credentials, so a seat could not be taken again. */
  | 'storage';

export class RoomError extends Error {
  constructor(
    readonly code: RoomErrorCode,
    readonly resetAt: number | null = null,
  ) {
    super('Room service: ' + code);
    this.name = 'RoomError';
  }
}

const DAY = 86_400_000;
export const isUsedUp = (reason: unknown): boolean =>
  reason === 'room' || reason === 'seat';

/** One HTTP call. The body travels as text/plain, so the browser sends no preflight. */
export async function call<T>(
  fetcher: typeof fetch,
  url: string,
  body: object,
  now: number,
): Promise<T> {
  let response: Response;
  let answer: Record<string, unknown> | null;
  try {
    response = await fetcher(url, {
      method: 'POST',
      body: JSON.stringify(body),
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
    answer = await response.json().catch(() => null);
  } catch {
    throw new RoomError('unreachable');
  }
  if (response.ok && answer) return answer as T;
  const code = answer?.['error'];
  if (code === 'quota')
    throw new RoomError(
      isUsedUp(answer?.['reason']) ? 'used-up' : 'quota',
      Number(answer?.['resetAt']),
    );
  // The Worker always answers in JSON. A bare 429 is the platform's own daily limit (error 1027).
  if (!answer && response.status === 429)
    throw new RoomError('quota', (Math.floor(now / DAY) + 1) * DAY);
  throw new RoomError(
    code === 'refused' || code === 'rate' || code === 'format'
      ? code
      : response.status === 403
        ? 'refused'
        : 'unavailable',
  );
}
