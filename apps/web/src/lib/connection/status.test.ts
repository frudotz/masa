import { expect, test } from 'vitest';
import type { Snapshot } from '../../runtime';
import {
  actMessage,
  brokenOff,
  connectionNotice,
  consentAfter,
  doorState,
  roomErrorMessage,
} from './status';

type Parts = Record<string, unknown>;
const host = { seat: 0, name: 'Ada', role: 'host', isLocal: true };
const guest = { seat: 1, name: 'Can', role: 'guest', isLocal: false };

/** A seated player in a running match, with the given differences. */
function at(room: Parts = {}, rest: Parts = {}): Snapshot {
  return {
    game: 'checkers',
    view: null,
    verdict: null,
    waiting: [],
    ...rest,
    room: {
      room: 'ROOM',
      mode: 'direct',
      matchStatus: 'playing',
      service: { state: 'open' },
      obstacle: null,
      knockUntil: null,
      waitingForSeat: null,
      match: null,
      seats: [host, guest],
      ...room,
    },
  } as unknown as Snapshot;
}
const asGuest = [
  { ...host, isLocal: false },
  { ...guest, isLocal: true },
];
const stopped = (reason: string, resetAt: number | null = null) => ({
  state: 'stopped',
  reason,
  resetAt,
});
const time = (value: number) => `at ${value}`;
const said = (snapshot: Snapshot) => {
  const notice = connectionNotice(snapshot, time);
  return notice && [notice.id, ...notice.actions];
};

test('nothing is said while all is well', () => {
  expect(said(at())).toBeNull();
});

test('every state has its own note with fitting actions', () => {
  expect(said(at({ service: stopped('replaced') }))).toEqual([
    'replaced',
    'take-back',
    'home',
  ]);
  expect(said(at({ service: stopped('removed') }))).toEqual([
    'removed',
    'home',
  ]);
  expect(said(at({ service: stopped('expired') }))).toEqual(['closed', 'home']);
  expect(said(at({ match: { problem: 'store-lost' } }))).toEqual([
    'store-lost',
    'leave',
  ]);
  expect(said(at({ match: { problem: 'entry-refused' } }))).toEqual([
    'entry-refused',
    'leave',
  ]);
  expect(said(at({ match: { problem: 'game-failed' } }))).toEqual([
    'game-failed',
    'reload',
    'leave',
  ]);
  expect(said(at({}, { waiting: ['storage'] }))).toEqual([
    'storage',
    'retry',
    'leave',
  ]);
  expect(said(at({}, { waiting: ['lost-layout'] }))).toEqual(['lost-layout']);
  expect(said(at({ match: { watching: true } }))).toEqual([
    'watching',
    'leave',
  ]);
  expect(said(at({ mode: 'relay-disabled' }))).toEqual([
    'relay-disabled',
    'retry',
  ]);
  expect(said(at({ service: stopped('unreachable') }))).toEqual([
    'unreachable',
    'retry',
  ]);
  expect(said(at({ matchStatus: 'paused' }))).toEqual([
    'paused',
    'retry',
    'leave',
  ]);
  expect(said(at({ mode: 'reconnecting' }))).toEqual(['reconnecting', 'retry']);
  expect(said(at({ mode: 'reconnecting', matchStatus: 'lobby' }))).toEqual([
    'connecting',
    'retry',
  ]);
  expect(said(at({ mode: 'relay' }))).toEqual(['relay']);
});

test('only the host can remove a player whose moves do not arrive', () => {
  const stalled = { stalled: { seats: [1], since: 0 } };
  expect(said(at({ match: stalled }))).toEqual([
    'stalled',
    'retry',
    'remove',
    'leave',
  ]);
  expect(
    said(
      at({
        match: { stalled: { seats: [0], since: 0 } },
        seats: asGuest,
      }),
    ),
  ).toEqual(['stalled', 'retry', 'leave']);
});

test('somebody away: who, until when, and what the others can do', () => {
  const away = at({ waitingForSeat: 1, match: { deadline: 7 } });
  expect(connectionNotice(away, time)).toMatchObject({
    id: 'away',
    body: 'connDeadline',
    params: { player: 'Can', time: 'at 7' },
    actions: ['retry', 'end', 'leave'],
  });
  const asked = at({
    waitingForSeat: 1,
    match: { removal: { possible: true, asked: true, chosen: false } },
  });
  expect(connectionNotice(asked, time)).toMatchObject({
    body: 'connRemovalAsked',
    actions: ['retry', 'continue', 'leave'],
  });
  const later = at({
    waitingForSeat: 1,
    match: { removal: { possible: false, from: 9 } },
  });
  expect(connectionNotice(later, time)).toMatchObject({
    body: 'connRemovalLater',
    params: { time: 'at 9' },
    actions: ['retry', 'leave'],
  });
  const dealer = at(
    { waitingForSeat: 0, seats: asGuest },
    { game: 'color-cards' },
  );
  expect(connectionNotice(dealer, time)?.body).toBe('connDealerAway');
});

test.each(['okey', 'okey-101'])(
  '%s waits for its fourth player and does not ask to go on without',
  (game) => {
    const removal = { possible: true, asked: false, chosen: false, from: 0 };
    const away = (room: Parts) => connectionNotice(at(room, { game }), time);
    expect(
      away({ waitingForSeat: 1, match: { removal, deadline: 9 } }),
    ).toMatchObject({
      body: 'connFourAway',
      params: { player: 'Can', time: 'at 9' },
      actions: ['retry', 'leave'],
    });
    // With two people the host may end it at once.
    expect(
      away({ waitingForSeat: 1, match: { removal: null, deadline: 9 } }),
    ).toMatchObject({ actions: ['retry', 'end', 'leave'] });
    expect(
      away({ waitingForSeat: 0, seats: asGuest, match: { deadline: 9 } })?.body,
    ).toBe('connTileDealerAway');
  },
);

test('Pişti waits for whoever is away and does not ask to go on without', () => {
  const removal = { possible: true, asked: false, chosen: false, from: 0 };
  const away = (room: Parts) =>
    connectionNotice(at(room, { game: 'pisti' }), time);
  expect(
    away({ waitingForSeat: 1, match: { removal, deadline: 9 } }),
  ).toMatchObject({
    body: 'connDeadline',
    params: { player: 'Can', time: 'at 9' },
    actions: ['retry', 'leave'],
  });
  expect(
    away({ waitingForSeat: 1, match: { removal: null, deadline: 9 } }),
  ).toMatchObject({ actions: ['retry', 'end', 'leave'] });
  expect(
    away({ waitingForSeat: 0, seats: asGuest, match: { deadline: 9 } })?.body,
  ).toBe('connDealerAway');
  const over = { match: { ended: 'left' }, seats: [guest] };
  expect(brokenOff(at(over, { game: 'pisti' }))?.reason).toBe('endDealerLost');
});

test('the quota says when it comes back, a used-up room says so', () => {
  const full = at(
    { mode: 'quota-exhausted', service: stopped('quota', 42) },
    { waiting: ['quota'] },
  );
  expect(connectionNotice(full, time)).toMatchObject({
    id: 'quota',
    params: { time: 'at 42' },
  });
  expect(
    said(at({ obstacle: { reason: 'used-up' } }, { waiting: ['quota'] })),
  ).toEqual(['used-up', 'leave']);
});

test('on this device only a failed write is worth a note', () => {
  const local = { room: null, waiting: ['storage'] } as unknown as Snapshot;
  expect(said(local)).toEqual(['storage', 'retry']);
  expect(said({ room: null, waiting: ['bot'] } as unknown as Snapshot)).toBe(
    null,
  );
});

test('at the door: waiting and refused are not the same as removed', () => {
  expect(doorState(at({ knockUntil: 5, seats: [] }))).toBe('waiting');
  expect(doorState(at({ service: stopped('removed'), seats: [] }))).toBe(
    'refused',
  );
  expect(doorState(at({ service: stopped('removed') }))).toBeNull();
  expect(doorState(at({ service: stopped('unanswered'), seats: [] }))).toBe(
    'unanswered',
  );
});

test('every refusal of a table has a message', () => {
  for (const [code, key] of [
    ['busy', 'actBusy'],
    ['illegal-action', 'tableActionRefused'],
    ['storage', 'actStorage'],
    ['not-playing', 'actNotPlaying'],
    ['match-ended', 'actMatchEnded'],
    ['some-rule-code', 'tableActionRefused'],
    ['toString', 'tableActionRefused'],
  ])
    expect(actMessage(code!)).toBe(key);
});

test('why a room could not be entered', () => {
  expect(roomErrorMessage({ code: 'quota', resetAt: 3 })).toEqual({
    key: 'errQuota',
    resetAt: 3,
  });
  expect(roomErrorMessage({ code: 'unreachable' }).key).toBe('errUnreachable');
  expect(roomErrorMessage(new Error('x')).key).toBe('errUnavailable');
  expect(roomErrorMessage({ name: 'SecurityError' }).key).toBe('errStorage');
});

test('how a match ended that the board does not show', () => {
  expect(brokenOff(at({ match: { ended: null } }))).toBeNull();
  expect(brokenOff(at({ match: { ended: 'clash' } }))?.reason).toBe(
    'endByClash',
  );
  expect(brokenOff(at({ match: { ended: 'no-result' } }))?.reason).toBe(
    'endByTimeout',
  );
  expect(brokenOff(at({ match: { ended: 'left' } }))?.reason).toBe('endByLeft');
  expect(
    brokenOff(
      at({ match: { ended: 'left' }, seats: [guest] }, { game: 'color-cards' }),
    )?.reason,
  ).toBe('endDealerLost');
  for (const ended of ['left', 'no-result']) {
    const okey = { game: 'okey' };
    expect(brokenOff(at({ match: { ended } }, okey))?.reason).toBe(
      'endFourLeft',
    );
    expect(
      brokenOff(at({ match: { ended }, seats: [guest] }, okey))?.reason,
    ).toBe('endTileDealerLost');
  }
});

test('a fleet match says nothing until its verdict is there', () => {
  const view = { shots: [], end: { reason: 'left' } };
  expect(brokenOff(at({ match: { ended: 'left' } }, { view }))).toBeNull();
  const judged = at(
    { match: { ended: 'left' } },
    { view, verdict: { status: 'no-result' } },
  );
  expect(brokenOff(judged)?.reason).toBe('endByLeft');
});

test('removal takes precedence over a local end and cards stay private', () => {
  const match = { watching: true, ended: 'no-result' };
  expect(said(at({ match }))).toEqual(['watching', 'leave']);
  const cards = at({ match }, { game: 'color-cards' });
  expect(said(cards)).toEqual(['out', 'room', 'leave']);
  expect(brokenOff(cards)).toBeNull();
});

test('the missing player and the dealer cannot be voted out here', () => {
  const match = { removal: { seat: 1, possible: true } };
  expect(said(at({ waitingForSeat: 1, seats: asGuest, match }))).toEqual([
    'own-loss',
    'retry',
    'leave',
  ]);
  const dealer = at(
    { waitingForSeat: 0, seats: asGuest, match },
    { game: 'color-cards' },
  );
  expect(connectionNotice(dealer, time)).toMatchObject({
    body: 'connDealerAway',
    actions: ['retry', 'leave'],
  });
  const unnamed = at({
    waitingForSeat: 1,
    seats: [host, { ...guest, name: '' }],
    match,
  });
  expect(connectionNotice(unnamed, time)).toMatchObject({
    title: 'connPausedSomeone',
    actions: ['retry', 'continue', 'leave'],
  });
});

test('signed consent lasts only for this pause, match and missing seat', () => {
  const paused = {
    matchStatus: 'paused',
    waitingForSeat: 1,
    match: { start: 'first', removal: null },
  };
  const chosen = at({
    ...paused,
    match: { start: 'first', removal: { seat: 1, chosen: true } },
  });
  const consent = consentAfter(chosen, null);
  for (const waitingForSeat of [1, null]) {
    expect(
      connectionNotice(at({ ...paused, waitingForSeat }), time, consent),
    ).toMatchObject({ body: 'connRemovalWait', actions: ['retry', 'leave'] });
  }
  for (const change of [
    { matchStatus: 'playing' },
    { waitingForSeat: 2 },
    { match: { start: 'second' } },
  ])
    expect(consentAfter(at({ ...paused, ...change }), consent)).toBeNull();
});

test('only disconnected seats outside the card match are ignored', () => {
  const room = {
    mode: 'reconnecting',
    seats: [
      { ...host, connected: true },
      { ...guest, connected: false },
    ],
  };
  const cards = {
    game: 'color-cards',
    order: [1, 0],
    view: { hand: [], table: { status: ['removed', 'playing'] } },
  };
  expect(said(at(room, cards))).toBeNull();
  expect(said(at(room, { ...cards, order: [0, 1] }))).toEqual([
    'reconnecting',
    'retry',
  ]);
});
