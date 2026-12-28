import { get } from 'svelte/store';
import { getGameById } from '../../catalog/games';
import { closeSession, finishedMatch, openSession } from '../../games/session';
import { tLocale } from '../i18n';
import { preferences } from '../preferences/preferences';
import { router } from '../router/router';
import { roomExtras } from './room-extras';
import { connection } from './store';

const nickname = () => get(preferences).nickname;

/** Sets up a table for this game and goes there. */
export async function openRoom(gameId: string): Promise<void> {
  roomExtras.clear();
  const code = await connection.adapter.createRoom({
    gameId,
    playerName: nickname(),
  });
  router.navigate(`/room/${code}`);
}

/** Starts the match with everybody in the room. */
export async function startRoomMatch(): Promise<void> {
  const { gameId, seats } = connection.adapter.getSnapshot();
  await openSession(gameId, seats, null);
  connection.adapter.startMatch();
  router.navigate(`/table/${gameId}`);
}

/** Starts a match for `players` people on this device. */
export async function startSharedMatch(
  gameId: string,
  players: number,
): Promise<void> {
  const names = Array.from({ length: players }, (_, i) =>
    i === 0
      ? nickname()
      : tLocale(get(preferences).locale, 'roomSecondPlayer', { number: i + 1 }),
  );
  await openSession(gameId, [], names);
  connection.adapter.startLocalMatch({ gameId, playerName: nickname() });
  router.navigate(`/table/${gameId}`);
}

/** A match against bots without a room. */
export async function startBotMatch(gameId: string): Promise<void> {
  const known = getGameById(gameId)?.loadUi ? gameId : 'checkers';
  connection.adapter.startLocalMatch({
    gameId: known,
    playerName: nickname(),
  });
  await openSession(known, connection.adapter.getSnapshot().seats, null);
  router.navigate(`/table/${known}`);
}

/** The same people, the same game, once more. */
export async function playAgain(): Promise<void> {
  const last = get(finishedMatch);
  if (!last) return;
  if (last.shared) {
    await openSession(last.gameId, [], last.names);
  } else {
    await openSession(
      last.gameId,
      connection.adapter.getSnapshot().seats,
      null,
    );
  }
  connection.adapter.rematch();
  router.navigate(`/table/${last.gameId}`);
}

export function leaveTable(): void {
  closeSession();
  roomExtras.clear();
  connection.adapter.leaveRoom();
  router.navigate('/');
}
