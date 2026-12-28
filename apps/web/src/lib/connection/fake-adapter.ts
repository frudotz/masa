import { SEAT_SHAPES, SEAT_TONES } from '@masa/ui';
import { getGameById } from '../../catalog/games';
import type {
  ConnectionAdapter,
  ConnectionMode,
  ConnectionSeat,
  ConnectionSnapshot,
  CreateRoomInput,
  JoinByCodeInput,
  JoinByInviteInput,
} from './types';

const DEMO_ROOM_CODE = 'M4SA7K2P';
const DEMO_INVITE_SECRET = 'demo9f2k8p3x7v4n6q';

const QUOTA_SUMMARY = {
  isDemo: true,
  resetUtcLabel: '00:00 UTC',
  directMatchesStillWork: true,
  localGamesStillWork: true,
  botsStillWork: true,
} as const;

function makeSeat(
  index: number,
  options: {
    id: string;
    name: string;
    role: 'host' | 'guest' | 'bot';
    ready: boolean;
    connected: boolean;
    isLocal: boolean;
  },
): ConnectionSeat {
  const shape = SEAT_SHAPES[index % SEAT_SHAPES.length] ?? 'circle';
  const tone = SEAT_TONES[index % SEAT_TONES.length] ?? 'amber';
  return {
    ...options,
    shape,
    tone,
  };
}

/**
 * Local fake ConnectionAdapter for P-05 UI shell development and testing.
 * Makes zero network calls, zero timers/polling, and marks every snapshot with `isDemo: true`.
 */
export function createFakeConnectionAdapter(): ConnectionAdapter {
  let botCounter = 1;
  // Kept strictly in closure memory, never logged.
  let heldInviteSecret: string | null = null;

  let state: ConnectionSnapshot = {
    isDemo: true,
    mode: 'direct',
    roomCode: null,
    gameId: 'color-cards',
    matchStatus: 'idle',
    seats: [],
    waitingForSeatName: null,
    quota: null,
    manual: { offerCode: null, step: 'idle' },
    lastResult: null,
    errorCode: null,
  };

  const listeners = new Set<(snapshot: ConnectionSnapshot) => void>();

  function emit(next: ConnectionSnapshot): void {
    state = next;
    for (const listener of listeners) {
      listener(state);
    }
  }

  function currentMaxPlayers(gameId: string): number {
    return getGameById(gameId)?.maxPlayers ?? 4;
  }

  function sanitizeName(raw: string, fallback: string): string {
    const trimmed = raw.trim().slice(0, 24);
    return trimmed || fallback;
  }

  return {
    isDemo: true,

    getSnapshot(): ConnectionSnapshot {
      return state;
    },

    subscribe(listener: (snapshot: ConnectionSnapshot) => void): () => void {
      listeners.add(listener);
      listener(state);
      return () => {
        listeners.delete(listener);
      };
    },

    async createRoom(input: CreateRoomInput): Promise<string> {
      const code = DEMO_ROOM_CODE;
      heldInviteSecret = DEMO_INVITE_SECRET;
      const hostName = sanitizeName(input.playerName, 'Kurucu');
      const seats: ConnectionSeat[] = [
        makeSeat(0, {
          id: 'seat-local',
          name: hostName,
          role: 'host',
          ready: true,
          connected: true,
          isLocal: true,
        }),
        makeSeat(1, {
          id: 'seat-demo-guest',
          name: 'Deniz (Demo)',
          role: 'guest',
          ready: true,
          connected: true,
          isLocal: false,
        }),
      ];

      emit({
        isDemo: true,
        mode: 'direct',
        roomCode: code,
        gameId: getGameById(input.gameId)?.gameId ?? 'color-cards',
        matchStatus: 'lobby',
        seats,
        waitingForSeatName: null,
        quota: null,
        manual: { offerCode: null, step: 'idle' },
        lastResult: null,
        errorCode: null,
      });
      return code;
    },

    async joinByCode(input: JoinByCodeInput): Promise<void> {
      const code = input.code.trim().toUpperCase();
      const guestName = sanitizeName(input.playerName, 'Misafir');
      const gameId =
        input.gameId && getGameById(input.gameId)
          ? input.gameId
          : 'color-cards';

      const seats: ConnectionSeat[] = [
        makeSeat(0, {
          id: 'seat-demo-host',
          name: 'Ece (Demo)',
          role: 'host',
          ready: true,
          connected: true,
          isLocal: false,
        }),
        makeSeat(1, {
          id: 'seat-local',
          name: guestName,
          role: 'guest',
          ready: false,
          connected: true,
          isLocal: true,
        }),
      ];

      emit({
        isDemo: true,
        mode: 'direct',
        roomCode: code,
        gameId,
        matchStatus: 'lobby',
        seats,
        waitingForSeatName: null,
        quota: null,
        manual: { offerCode: null, step: 'idle' },
        lastResult: null,
        errorCode: null,
      });
    },

    async joinByInvite(input: JoinByInviteInput): Promise<void> {
      // Keep invite secret strictly in private memory; never copy into snapshot or logs.
      heldInviteSecret = input.secret;
      const guestName = sanitizeName(input.playerName, 'Misafir');
      const gameId =
        input.gameId && getGameById(input.gameId)
          ? input.gameId
          : 'color-cards';

      const seats: ConnectionSeat[] = [
        makeSeat(0, {
          id: 'seat-demo-host',
          name: 'Ece (Demo)',
          role: 'host',
          ready: true,
          connected: true,
          isLocal: false,
        }),
        makeSeat(1, {
          id: 'seat-local',
          name: guestName,
          role: 'guest',
          ready: false,
          connected: true,
          isLocal: true,
        }),
      ];

      emit({
        isDemo: true,
        mode: 'direct',
        roomCode: input.roomId.toUpperCase(),
        gameId,
        matchStatus: 'lobby',
        seats,
        waitingForSeatName: null,
        quota: null,
        manual: { offerCode: null, step: 'idle' },
        lastResult: null,
        errorCode: null,
      });
    },

    startLocalMatch(input: CreateRoomInput): void {
      heldInviteSecret = null;
      const gameId = getGameById(input.gameId)?.gameId ?? 'checkers';
      const playerName = sanitizeName(input.playerName, 'Oyuncu');
      const seats: ConnectionSeat[] = [
        makeSeat(0, {
          id: 'seat-local',
          name: playerName,
          role: 'host',
          ready: true,
          connected: true,
          isLocal: true,
        }),
        makeSeat(1, {
          id: 'seat-bot-local',
          name: 'Masa Bot 1',
          role: 'bot',
          ready: true,
          connected: true,
          isLocal: false,
        }),
      ];

      emit({
        isDemo: true,
        mode: 'local',
        roomCode: null,
        gameId,
        matchStatus: 'playing',
        seats,
        waitingForSeatName: null,
        quota: null,
        manual: { offerCode: null, step: 'idle' },
        lastResult: null,
        errorCode: null,
      });
    },

    setGame(gameId: string): void {
      const manifest = getGameById(gameId);
      if (!manifest) return;
      const trimmedSeats = state.seats.slice(0, manifest.maxPlayers);
      emit({
        ...state,
        gameId: manifest.gameId,
        seats: trimmedSeats,
      });
    },

    setReady(ready: boolean): void {
      emit({
        ...state,
        seats: state.seats.map((seat) =>
          seat.isLocal ? { ...seat, ready } : seat,
        ),
      });
    },

    addBot(): void {
      const maxPlayers = currentMaxPlayers(state.gameId);
      if (state.seats.length >= maxPlayers) return;
      const idx = state.seats.length;
      const botSeat = makeSeat(idx, {
        id: `seat-bot-${botCounter++}`,
        name: `Masa Bot ${idx}`,
        role: 'bot',
        ready: true,
        connected: true,
        isLocal: false,
      });
      emit({
        ...state,
        seats: [...state.seats, botSeat],
      });
    },

    removeSeat(seatId: string): void {
      const target = state.seats.find((seat) => seat.id === seatId);
      if (!target || target.isLocal) return;
      emit({
        ...state,
        seats: state.seats.filter((seat) => seat.id !== seatId),
      });
    },

    startMatch(): void {
      emit({
        ...state,
        matchStatus: state.mode === 'paused' ? 'paused' : 'playing',
        lastResult: null,
      });
    },

    finishMatch(
      winnerSeatId: string | null,
      scores: Readonly<Record<string, number>>,
      endedEarly = false,
    ): void {
      emit({
        ...state,
        matchStatus: 'finished',
        waitingForSeatName: null,
        lastResult: {
          isDemo: true,
          gameId: state.gameId,
          outcome: endedEarly
            ? 'ended-early'
            : winnerSeatId
              ? 'winner'
              : 'draw',
          winnerSeatId,
          scores,
        },
      });
    },

    rematch(): void {
      emit({
        ...state,
        matchStatus: 'playing',
        mode: state.mode === 'paused' ? 'direct' : state.mode,
        waitingForSeatName: null,
        lastResult: null,
      });
    },

    returnToLobby(): void {
      emit({
        ...state,
        matchStatus: 'lobby',
        waitingForSeatName: null,
      });
    },

    leaveRoom(): void {
      heldInviteSecret = null;
      emit({
        isDemo: true,
        mode: 'direct',
        roomCode: null,
        gameId: state.gameId,
        matchStatus: 'idle',
        seats: [],
        waitingForSeatName: null,
        quota: null,
        manual: { offerCode: null, step: 'idle' },
        lastResult: null,
        errorCode: null,
      });
    },

    createManualOffer(): string {
      const code = `MASA-DEMO-OFFER-V1-${state.roomCode ?? 'LOCAL'}`;
      emit({
        ...state,
        mode: 'manual',
        manual: { offerCode: code, step: 'offer-ready' },
      });
      return code;
    },

    acceptManualAnswer(answerCode: string): boolean {
      if (answerCode.trim().length < 6) return false;
      emit({
        ...state,
        mode: 'manual',
        manual: { offerCode: state.manual.offerCode, step: 'connected' },
      });
      return true;
    },

    retryConnection(): void {
      emit({
        ...state,
        mode: state.roomCode ? 'direct' : 'local',
        waitingForSeatName: null,
        quota: null,
        errorCode: null,
        seats: state.seats.map((seat) => ({ ...seat, connected: true })),
        matchStatus:
          state.matchStatus === 'paused' ? 'playing' : state.matchStatus,
      });
    },

    simulateMode(mode: ConnectionMode): void {
      const remoteSeat = state.seats.find((seat) => !seat.isLocal);
      const waitingName =
        mode === 'paused' ? (remoteSeat?.name ?? 'Deniz (Demo)') : null;
      const updatedSeats = state.seats.map((seat) => {
        if (mode === 'paused' && remoteSeat && seat.id === remoteSeat.id) {
          return { ...seat, connected: false };
        }
        return { ...seat, connected: true };
      });

      emit({
        ...state,
        mode,
        seats: updatedSeats,
        waitingForSeatName: waitingName,
        quota: mode === 'quota-exhausted' ? QUOTA_SUMMARY : null,
        matchStatus:
          mode === 'paused' && state.matchStatus === 'playing'
            ? 'paused'
            : state.matchStatus === 'paused' && mode !== 'paused'
              ? 'playing'
              : state.matchStatus,
        errorCode: mode === 'quota-exhausted' ? 'quota-exhausted' : null,
      });
    },

    getDemoInviteCredentials() {
      if (!state.roomCode) return null;
      return {
        roomId: state.roomCode,
        secret: heldInviteSecret ?? DEMO_INVITE_SECRET,
        gameId: state.gameId,
      };
    },
  } as ConnectionAdapter;
}
