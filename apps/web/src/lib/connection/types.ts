import type { SeatShape, SeatTone } from '@masa/ui';

export const CONNECTION_MODES = [
  'direct',
  'relay',
  'manual',
  'local',
  'reconnecting',
  'paused',
  'quota-exhausted',
  'relay-disabled',
] as const;

export type ConnectionMode = (typeof CONNECTION_MODES)[number];

export type ConnectionErrorCode =
  | 'room-not-found'
  | 'room-full'
  | 'version-mismatch'
  | 'connection-failed'
  | 'host-lost'
  | 'quota-exhausted'
  | 'offline';

export interface ConnectionSeat {
  readonly id: string;
  readonly name: string;
  readonly role: 'host' | 'guest' | 'bot';
  readonly shape: SeatShape;
  readonly tone: SeatTone;
  readonly ready: boolean;
  readonly connected: boolean;
  readonly isLocal: boolean;
}

export interface QuotaSummary {
  readonly isDemo: boolean;
  readonly resetUtcLabel: string;
  readonly directMatchesStillWork: boolean;
  readonly localGamesStillWork: boolean;
  readonly botsStillWork: boolean;
}

export interface ManualExchangeState {
  readonly offerCode: string | null;
  readonly step: 'idle' | 'offer-ready' | 'connected';
}

export interface MatchResultSummary {
  readonly isDemo: boolean;
  readonly gameId: string;
  readonly outcome: 'winner' | 'draw' | 'ended-early';
  readonly winnerSeatId: string | null;
  readonly scores: Readonly<Record<string, number>>;
}

export interface ConnectionSnapshot {
  readonly isDemo: boolean;
  readonly mode: ConnectionMode;
  readonly roomCode: string | null;
  readonly gameId: string;
  readonly matchStatus: 'idle' | 'lobby' | 'playing' | 'paused' | 'finished';
  readonly seats: readonly ConnectionSeat[];
  readonly waitingForSeatName: string | null;
  readonly quota: QuotaSummary | null;
  readonly manual: ManualExchangeState;
  readonly lastResult: MatchResultSummary | null;
  readonly errorCode: ConnectionErrorCode | null;
}

export interface CreateRoomInput {
  readonly gameId: string;
  readonly playerName: string;
}

export interface JoinByCodeInput {
  readonly code: string;
  readonly playerName: string;
  readonly gameId?: string;
}

export interface JoinByInviteInput {
  readonly roomId: string;
  readonly secret: string;
  readonly playerName: string;
  readonly gameId?: string;
}

export interface ConnectionAdapter {
  readonly isDemo: boolean;
  getSnapshot(): ConnectionSnapshot;
  subscribe(listener: (snapshot: ConnectionSnapshot) => void): () => void;
  createRoom(input: CreateRoomInput): Promise<string>;
  joinByCode(input: JoinByCodeInput): Promise<void>;
  joinByInvite(input: JoinByInviteInput): Promise<void>;
  startLocalMatch(input: CreateRoomInput): void;
  setGame(gameId: string): void;
  setReady(ready: boolean): void;
  addBot(): void;
  removeSeat(seatId: string): void;
  startMatch(): void;
  finishMatch(
    winnerSeatId: string | null,
    scores: Readonly<Record<string, number>>,
    endedEarly?: boolean,
  ): void;
  rematch(): void;
  returnToLobby(): void;
  leaveRoom(): void;
  createManualOffer(): string;
  acceptManualAnswer(answerCode: string): boolean;
  retryConnection(): void;
  simulateMode?(mode: ConnectionMode): void;
  getDemoInviteCredentials?(): {
    readonly roomId: string;
    readonly secret: string;
    readonly gameId: string;
  } | null;
}
