/* Everything a screen can do with a table. Only `createRoom`, `joinRoom` and `resumeRoom` ever
   speak to the room service. */
import { get } from 'svelte/store';
import { getGameById } from '../../catalog/games';
import { runtimeFeed } from '../../games/runtime-feed';
import { closeSession, openSession, session } from '../../games/session';
import type { GameId, Person, Rules, Runtime, Snapshot } from '../../runtime';
import { tLocale } from '../i18n';
import { preferences } from '../preferences/preferences';
import { router } from '../router/router';
import type { NoticeAction } from './status';
import { localRuntime, onlineRuntime, toastController } from './store';

const t = (key: Parameters<typeof tLocale>[1], number?: number) =>
  tLocale(
    get(preferences).locale,
    key,
    number === undefined ? undefined : { number },
  );
const nickname = () => get(preferences).nickname;
let matches = 0;
let roomWork = Promise.resolve();

function inRoomOrder<T>(work: () => Promise<T>): Promise<T> {
  const next = roomWork.then(work);
  roomWork = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

/** The game of an address, or checkers for one that does not exist. */
export const playable = (gameId: string): GameId =>
  getGameById(gameId) ? (gameId as GameId) : 'checkers';

function seatLocally(runtime: Runtime): void {
  const { game, names, bots } = runtime.getSnapshot();
  const shared = bots.filter((bot) => !bot).length > 1;
  openSession({
    key: `local:${++matches}`,
    gameId: game!,
    names,
    shared,
    room: null,
    feed: runtimeFeed(runtime, { shared }),
  });
}

async function startLocal(
  gameId: string,
  people: readonly Person[],
  rules?: Rules,
) {
  const runtime = await localRuntime();
  const game = playable(gameId);
  closeSession();
  await runtime.startLocal(game, people, rules);
  seatLocally(runtime);
  router.navigate(`/table/${game}`);
}

/** A match against bots, without a room. */
export function startBots(
  gameId: string,
  seats = getGameById(gameId)?.minPlayers ?? 2,
  rules?: Rules,
): Promise<void> {
  return startLocal(
    gameId,
    Array.from({ length: seats }, (_, i) =>
      i === 0
        ? { name: nickname() }
        : { name: `Masa Bot ${i}`, bot: true as const },
    ),
    rules,
  );
}

/** A match for `players` people on this device, and bots in the chairs that are left. */
export function startShared(
  gameId: string,
  players: number,
  bots = 0,
  rules?: Rules,
): Promise<void> {
  const people: Person[] = Array.from({ length: players }, (_, i) => ({
    name: i === 0 ? nickname() : t('roomSecondPlayer', i + 1),
  }));
  const others: Person[] = Array.from({ length: bots }, (_, i) => ({
    name: `Masa Bot ${i + 1}`,
    bot: true,
  }));
  // Two people sit opposite each other.
  if (players === 2 && bots === 2) people.splice(1, 0, others.shift()!);
  return startLocal(gameId, [...people, ...others], rules);
}

/** Whether an unfinished match of this game lies on this device. */
export async function savedMatch(gameId: string): Promise<boolean> {
  const runtime = await localRuntime();
  if (!runtime.getSnapshot().view) await runtime.restoreLocal();
  const { game, view, result } = runtime.getSnapshot();
  return game === gameId && !!view && !result;
}

/** The table's address was opened: the saved match goes on, or a new one against a bot. */
export async function enterLocalTable(gameId: string): Promise<void> {
  if (!(await savedMatch(gameId))) return startBots(gameId);
  const runtime = await localRuntime();
  seatLocally(runtime);
}

/** The same people, the same game, once more. The other one starts. */
export async function replayLocal(): Promise<void> {
  const runtime = await localRuntime();
  closeSession();
  if (await runtime.rematch()) return;
  seatLocally(runtime);
  router.navigate(`/table/${runtime.getSnapshot().game}`);
}

export async function leaveLocal(): Promise<void> {
  closeSession();
  router.navigate('/');
  await (await localRuntime()).leave();
}

// --- Rooms ------------------------------------------------------------------------------------

/** Leaves another room first, so that its seat is free. */
async function freeFor(room: string | null): Promise<Runtime> {
  const runtime = await onlineRuntime();
  const now = runtime.getSnapshot().room?.room;
  if (now && now !== room) {
    if (get(session)?.room) closeSession();
    await runtime.leave();
  }
  return runtime;
}

function entering(
  room: string | null,
  work: (runtime: Runtime) => Promise<unknown>,
) {
  const origin = get(router).current;
  const stillHere = () => get(router).current === origin;
  return inRoomOrder(async () => {
    if (!stillHere()) return;
    const runtime = await freeFor(room);
    if (!stillHere()) return;
    try {
      await work(runtime);
    } catch (error) {
      await runtime.leave().catch(() => undefined);
      throw error;
    }
    if (!stillHere()) {
      await runtime.leave();
      return;
    }
    router.navigate(`/room/${runtime.getSnapshot().room!.room}`);
  });
}

export async function createRoom(gameId: string, rules?: Rules): Promise<void> {
  await entering(null, (runtime) =>
    runtime.createRoom(gameId as GameId, nickname(), rules),
  );
}

export async function joinRoom(
  input: { readonly playerName: string } & (
    | { readonly roomId: string; readonly secret: string }
    | { readonly code: string }
  ),
): Promise<void> {
  await entering('roomId' in input ? input.roomId : null, (runtime) =>
    'code' in input ? runtime.joinByCode(input) : runtime.joinByInvite(input),
  );
}

/** After a reload: the same seat again. False if this browser has none in that room. */
export async function resumeRoom(room: string): Promise<boolean> {
  const origin = get(router).current;
  return inRoomOrder(async () => {
    if (get(router).current !== origin) return false;
    const runtime = await onlineRuntime();
    if (get(router).current !== origin) return false;
    if (runtime.getSnapshot().room?.room === room) return true;
    if (get(session)?.room) closeSession();
    return runtime.resume(room);
  });
}

/** Puts the running match of the room on the table. */
export async function seatOnline(snapshot: Snapshot): Promise<void> {
  const room = snapshot.room?.room;
  const start = snapshot.room?.match?.start;
  if (!room || !start || !snapshot.view || !snapshot.game) return;
  if (get(session)?.key === start) return;
  const runtime = await onlineRuntime();
  if (get(session)?.key === start) return;
  const { current } = get(router);
  const latest = runtime.getSnapshot();
  if (
    current.screen !== 'table' ||
    current.room !== room ||
    current.gameId !== snapshot.game ||
    latest.room?.match?.start !== start
  )
    return;
  openSession({
    key: start,
    gameId: snapshot.game,
    names: latest.names.map((name) => name || t('unnamedPlayer')),
    shared: false,
    room,
    feed: runtimeFeed(runtime, { shared: false, match: start }),
  });
}

export async function leaveRoom(): Promise<void> {
  if (get(session)?.room) closeSession();
  router.navigate('/');
  await inRoomOrder(async () => (await onlineRuntime()).leave());
}

/** Where "my room" leads, or null without one. */
export function roomPath(snapshot: Snapshot | null): string | null {
  const room = snapshot?.room;
  return room?.room && room.service?.state !== 'stopped'
    ? `/room/${room.room}`
    : null;
}

/** Runs an action on the room and tells the player if it could not be done. */
export async function inRoom(
  work: (runtime: Runtime) => unknown,
): Promise<void> {
  try {
    await work(await onlineRuntime());
  } catch {
    toastController.push(t('actStorage'), 'warn');
  }
}

/** The same for what the room itself has to do. It cannot while this device has no connection to it. */
export const askRoom = (work: (runtime: Runtime) => boolean): Promise<void> =>
  inRoom((runtime) => {
    if (!work(runtime)) toastController.push(t('actNotHeard'), 'warn');
  });

/** What the buttons of a connection note do. */
export async function noticeAction(action: NoticeAction): Promise<void> {
  if (action === 'reload') return window.location.reload();
  if (action === 'leave') return leaveRoom();
  if (action === 'home') {
    closeSession();
    router.navigate('/');
    return;
  }
  await inRoom((runtime) => {
    const room = runtime.getSnapshot().room;
    if (action === 'room') {
      if (room?.room) router.navigate(`/room/${room.room}`);
    } else if (action === 'retry') runtime.retryConnection();
    else if (action === 'continue') runtime.continueWithoutSeat();
    else if (action === 'take-back')
      return inRoomOrder(async () => {
        if (runtime.getSnapshot().room === room && room?.room)
          await runtime.resume(room.room);
      });
    else {
      const seat =
        action === 'remove'
          ? room?.match?.stalled?.seats[0]
          : room?.waitingForSeat;
      if (seat != null && !runtime.removeSeat(seat))
        toastController.push(t('actNotHeard'), 'warn');
    }
  });
}
