/* What a snapshot of the runtime means for a player. Pure, so that every state can be tested. */
import type { MessageKey } from '@masa/i18n';
import type { RoomErrorCode, StartError } from '@masa/network';
import { hasTiles } from '../../catalog/games';
import type { Answer, Snapshot } from '../../runtime';

export type NoticeAction =
  | 'room'
  | 'retry'
  | 'take-back'
  | 'home'
  | 'leave'
  | 'remove'
  | 'continue'
  | 'end'
  | 'reload';

export interface Notice {
  /** Stable name, also for tests. */
  readonly id: string;
  readonly title: MessageKey;
  readonly body: MessageKey | null;
  readonly params: Readonly<Record<string, string | number>>;
  readonly actions: readonly NoticeAction[];
}

type Parts = Partial<Omit<Notice, 'id' | 'title'>>;
const notice = (id: string, title: MessageKey, parts: Parts = {}): Notice => ({
  id,
  title,
  body: null,
  params: {},
  actions: [],
  ...parts,
});

const nameOf = (snapshot: Snapshot, seat: number | null | undefined) =>
  snapshot.room?.seats.find((item) => item.seat === seat)?.name ?? '';

/** Where this visitor stands with a room that has not seated it yet. */
export function doorState(
  snapshot: Snapshot,
): 'waiting' | 'refused' | 'unanswered' | null {
  const { room } = snapshot;
  if (!room) return null;
  if (room.knockUntil !== null) return 'waiting';
  const { service } = room;
  if (service?.state !== 'stopped') return null;
  if (service.reason === 'unanswered') return 'unanswered';
  return service.reason === 'removed' && room.seats.length === 0
    ? 'refused'
    : null;
}

/** The end of the daily quota, from the room or from the relay. */
function resetAt(snapshot: Snapshot): number | null {
  const { service, obstacle } = snapshot.room ?? {};
  if (obstacle && 'resetAt' in obstacle) return obstacle.resetAt;
  return service && 'resetAt' in service ? service.resetAt : null;
}

function usedUp(snapshot: Snapshot): boolean {
  const { service, obstacle } = snapshot.room ?? {};
  return (
    obstacle?.reason === 'used-up' ||
    (!!service && 'reason' in service && service.reason === 'used-up')
  );
}

// Signing clears match.removal before the other players have all agreed.
export type Consent = { start: string; seat: number } | null;

export function consentAfter(snapshot: Snapshot, previous: Consent): Consent {
  const room = snapshot.room;
  if (room?.matchStatus !== 'paused' || !room.match) return null;
  const { start, removal } = room.match;
  if (removal) return removal.chosen ? { start, seat: removal.seat } : null;
  return previous &&
    previous.start === start &&
    (room.waitingForSeat === null || previous.seat === room.waitingForSeat)
    ? previous
    : null;
}

function awayNotice(
  snapshot: Snapshot,
  time: (at: number) => string,
  consent: Consent,
): Notice | null {
  const room = snapshot.room!;
  const seat = room.waitingForSeat ?? consent?.seat ?? null;
  if (seat === null || room.matchStatus === 'finished') return null;
  const me = room.seats.find((item) => item.isLocal);
  const gone = room.seats.find((item) => item.seat === seat);
  const removal = room.match?.removal;
  const deadline = room.match?.deadline ?? null;
  const actions: NoticeAction[] = ['retry'];
  let body: MessageKey = 'connPausedDetail';
  const params: Record<string, string> = { player: nameOf(snapshot, seat) };
  if (me?.seat === seat)
    return notice('own-loss', 'connOwnLoss', {
      body: 'connOwnLossDetail',
      actions: ['retry', 'leave'],
    });
  const tiles = !!snapshot.game && hasTiles(snapshot.game);
  const cards =
    snapshot.game === 'color-cards' ||
    snapshot.game === 'pisti' ||
    snapshot.game === 'batak';
  if (cards && gone?.role === 'host') body = 'connDealerAway';
  else if (tiles && gone?.role === 'host') body = 'connTileDealerAway';
  else if (tiles && deadline !== null) {
    // Nobody can play on with three, so there is nothing to agree on.
    body = 'connFourAway';
    params['time'] = time(deadline);
    if (me?.role === 'host' && !removal) actions.push('end');
  } else if (
    (snapshot.game === 'pisti' || snapshot.game === 'batak') &&
    deadline !== null
  ) {
    // A hand cannot be played on without somebody, with two people as with four chairs.
    body = 'connDeadline';
    params['time'] = time(deadline);
    if (me?.role === 'host' && !removal) actions.push('end');
  } else if (consent) body = 'connRemovalWait';
  else if (removal) {
    if (removal.chosen) body = 'connRemovalWait';
    else if (removal.asked) body = 'connRemovalAsked';
    else if (!removal.possible) {
      body = 'connRemovalLater';
      params['time'] = time(removal.from);
    } else body = 'connRemovalChoice';
    if (removal.possible && !removal.chosen) actions.push('continue');
  } else {
    if (deadline !== null) {
      body = 'connDeadline';
      params['time'] = time(deadline);
    }
    if (me?.role === 'host') actions.push('end');
  }
  actions.push('leave');
  return notice(
    'away',
    params['player'] ? 'connPausedLabel' : 'connPausedSomeone',
    { body, params, actions },
  );
}

/** The one thing a seated player has to know now, or nothing. */
export function connectionNotice(
  snapshot: Snapshot,
  time: (at: number) => string,
  consent: Consent = null,
): Notice | null {
  const { room, waiting } = snapshot;
  // On this device only a failed write is worth a word.
  if (!room)
    return waiting.includes('storage')
      ? notice('storage', 'connStorageTitle', {
          body: 'connStorageBody',
          actions: ['retry'],
        })
      : null;
  if (!room.room || doorState(snapshot)) return null;
  const { service, match } = room;
  if (service?.state === 'stopped') {
    if (service.reason === 'replaced')
      return notice('replaced', 'connReplacedTitle', {
        body: 'connReplacedBody',
        actions: ['take-back', 'home'],
      });
    if (service.reason === 'removed')
      return notice('removed', 'connRemovedTitle', {
        body: 'connRemovedBody',
        actions: ['home'],
      });
    if (service.reason === 'expired' || service.reason === 'left')
      return notice('closed', 'connClosedTitle', {
        body: 'connClosedBody',
        actions: ['home'],
      });
  }
  if (match?.problem === 'store-lost')
    return notice('store-lost', 'connStoreLostTitle', {
      body: 'connStoreLostBody',
      actions: ['leave'],
    });
  if (match?.problem === 'entry-refused')
    return notice('entry-refused', 'connRefusedEntryTitle', {
      body: 'connRefusedEntryBody',
      actions: ['leave'],
    });
  if (match?.problem === 'game-failed')
    return notice('game-failed', 'connGameFailedTitle', {
      body: 'connGameFailedBody',
      actions: ['reload', 'leave'],
    });
  if (waiting.includes('storage'))
    return notice('storage', 'connStorageTitle', {
      body: 'connStorageBody',
      actions: ['retry', 'leave'],
    });
  if (waiting.includes('lost-layout'))
    return notice('lost-layout', 'connLostLayoutTitle', {
      body: 'connLostLayoutBody',
    });
  if (match?.watching && snapshot.game === 'color-cards')
    return notice('out', 'connOutTitle', {
      body: 'connOutBody',
      actions: ['room', 'leave'],
    });
  if (match?.watching)
    return notice('watching', 'connWatchingTitle', {
      body: 'connWatchingBody',
      actions: ['leave'],
    });
  if (match?.ended) return null;
  if (match?.stalled) {
    const me = room.seats.find((item) => item.isLocal);
    const { seats } = match.stalled;
    const canRemove = me?.role === 'host' && seats[0] !== me.seat;
    return notice('stalled', 'connStalledLabel', {
      body: canRemove ? 'connStalledDetail' : 'connStalledGuestDetail',
      params: {
        player: seats
          .map((seat) => nameOf(snapshot, seat))
          .filter(Boolean)
          .join(', '),
      },
      actions: canRemove ? ['retry', 'remove', 'leave'] : ['retry', 'leave'],
    });
  }
  const away = awayNotice(snapshot, time, consentAfter(snapshot, consent));
  if (away) return away;
  if (waiting.includes('quota')) {
    if (usedUp(snapshot))
      return notice('used-up', 'connUsedUpTitle', {
        body: 'connUsedUpBody',
        actions: ['leave'],
      });
    const at = resetAt(snapshot);
    return notice('quota', 'connQuotaLabel', {
      body: 'connQuotaDetail',
      params: { time: at === null ? '00:00 UTC' : time(at) },
    });
  }
  if (room.mode === 'relay-disabled')
    return notice('relay-disabled', 'connRelayDisabledLabel', {
      body: 'connRelayDisabledDetail',
      actions: ['retry'],
    });
  if (service?.state === 'stopped')
    return notice('unreachable', 'connLostServiceTitle', {
      body: 'connLostServiceBody',
      actions: ['retry'],
    });
  if (room.matchStatus === 'paused')
    return notice('paused', 'connPausedSomeone', {
      actions: ['retry', 'leave'],
    });
  // The dealer still has room links to seats that no longer play.
  if (
    room.mode === 'reconnecting' &&
    room.matchStatus === 'playing' &&
    snapshot.view &&
    'hand' in snapshot.view &&
    'status' in snapshot.view.table
  ) {
    const { status } = snapshot.view.table;
    const offline = room.seats.filter((seat) => !seat.connected);
    if (
      offline.length &&
      offline.every(
        ({ seat }) => status[snapshot.order.indexOf(seat)] === 'removed',
      )
    )
      return null;
  }
  if (room.mode === 'reconnecting')
    return room.matchStatus === 'lobby'
      ? notice('connecting', 'connConnectingLabel', { actions: ['retry'] })
      : notice('reconnecting', 'connReconnectingLabel', {
          body: 'connReconnectingDetail',
          actions: ['retry'],
        });
  if (room.mode === 'relay')
    return notice('relay', 'connRelayLabel', { body: 'connRelayDetail' });
  return null;
}

const acts: Readonly<
  Record<Exclude<Answer, 'accepted'> | 'match-ended', MessageKey>
> = {
  busy: 'actBusy',
  'illegal-action': 'tableActionRefused',
  storage: 'actStorage',
  'not-playing': 'actNotPlaying',
  'match-ended': 'actMatchEnded',
};
/** Every code a table can get back from `act`. */
export const actMessage = (code: string): MessageKey =>
  Object.hasOwn(acts, code)
    ? acts[code as keyof typeof acts]
    : 'tableActionRefused';

const starts: Readonly<Record<StartError, MessageKey>> = {
  'not-owner': 'startNotOwner',
  'not-ready': 'startNotReady',
  'match-running': 'startRunning',
};
export const startMessage = (error: StartError): MessageKey => starts[error];

const rooms: Readonly<Record<RoomErrorCode, MessageKey>> = {
  refused: 'errRefused',
  quota: 'errQuota',
  'used-up': 'errUsedUp',
  rate: 'errRate',
  format: 'errFormat',
  unavailable: 'errUnavailable',
  unreachable: 'errUnreachable',
  storage: 'errStorage',
};
/** Why a room could not be created or entered. */
export function roomErrorMessage(error: unknown): {
  readonly key: MessageKey;
  readonly resetAt: number | null;
} {
  const { code, resetAt = null } = (error ?? {}) as {
    code?: string;
    resetAt?: number | null;
  };
  return {
    key:
      code && Object.hasOwn(rooms, code)
        ? rooms[code as RoomErrorCode]
        : // Without IndexedDB nothing of a room can be kept.
          (error as { name?: string } | null)?.name === 'SecurityError'
          ? 'errStorage'
          : 'errUnavailable',
    resetAt,
  };
}

/** How an online match ended that the board itself does not show. */
export function brokenOff(
  snapshot: Snapshot,
): { readonly reason: MessageKey } | null {
  const match = snapshot.room?.match;
  if (!match?.ended || (snapshot.game === 'color-cards' && match.watching))
    return null;
  // The fleet verdict is still being worked out, and it says how the match ended.
  const { view } = snapshot;
  if (view && 'shots' in view && view.end && !snapshot.verdict) return null;
  if (match.ended === 'clash') return { reason: 'endByClash' };
  const hostLeft = !snapshot.room!.seats.some((seat) => seat.role === 'host');
  if (snapshot.game && hasTiles(snapshot.game))
    return { reason: hostLeft ? 'endTileDealerLost' : 'endFourLeft' };
  if (match.ended === 'no-result') return { reason: 'endByTimeout' };
  return {
    reason:
      (snapshot.game === 'color-cards' ||
        snapshot.game === 'pisti' ||
        snapshot.game === 'batak') &&
      hostLeft
        ? 'endDealerLost'
        : 'endByLeft',
  };
}
