import type { MessageKey } from '@masa/i18n';
import type { Component } from 'svelte';

export type HiddenInfoModel = 'open' | 'per-player-commit' | 'trusted-dealer';

export interface SupportedModes {
  readonly online: boolean;
  readonly bots: boolean;
  readonly hotseat: boolean;
}

export interface GameSlotProps {
  readonly gameId: string;
  readonly gameTitle: string;
  readonly seats: readonly {
    readonly id: string;
    readonly name: string;
    readonly isLocal: boolean;
    readonly role: 'host' | 'guest' | 'bot';
  }[];
  readonly disabled?: boolean;
  readonly onFinish: (
    winnerSeatId: string | null,
    scores: Readonly<Record<string, number>>,
  ) => void;
}

export interface GameManifest {
  readonly gameId: string;
  readonly nameKey: MessageKey;
  readonly descriptionKey: MessageKey;
  readonly rulesVersion: string;
  readonly minPlayers: number;
  readonly maxPlayers: number;
  readonly supportedModes: SupportedModes;
  readonly hiddenInformation: HiddenInfoModel;
  readonly emblemKind: 'ring' | 'grid' | 'crown' | 'radar' | 'prism';
  readonly loadSlot: () => Promise<{ default: Component<GameSlotProps> }>;
}

const loadDemoSlot = (): Promise<{ default: Component<GameSlotProps> }> =>
  import('../slots/DemoTableSlot.svelte');

export const GAME_CATALOG: readonly GameManifest[] = [
  {
    gameId: 'race-board',
    nameKey: 'gameRaceBoardName',
    descriptionKey: 'gameRaceBoardDesc',
    rulesVersion: '0.1.0',
    minPlayers: 2,
    maxPlayers: 4,
    supportedModes: { online: true, bots: true, hotseat: true },
    hiddenInformation: 'open',
    emblemKind: 'ring',
    loadSlot: loadDemoSlot,
  },
  {
    gameId: 'checkers',
    nameKey: 'gameCheckersName',
    descriptionKey: 'gameCheckersDesc',
    rulesVersion: '0.1.0',
    minPlayers: 2,
    maxPlayers: 2,
    supportedModes: { online: true, bots: true, hotseat: true },
    hiddenInformation: 'open',
    emblemKind: 'grid',
    loadSlot: loadDemoSlot,
  },
  {
    gameId: 'chess',
    nameKey: 'gameChessName',
    descriptionKey: 'gameChessDesc',
    rulesVersion: '0.1.0',
    minPlayers: 2,
    maxPlayers: 2,
    supportedModes: { online: true, bots: true, hotseat: true },
    hiddenInformation: 'open',
    emblemKind: 'crown',
    loadSlot: loadDemoSlot,
  },
  {
    gameId: 'fleet',
    nameKey: 'gameFleetName',
    descriptionKey: 'gameFleetDesc',
    rulesVersion: '0.1.0',
    minPlayers: 2,
    maxPlayers: 2,
    supportedModes: { online: true, bots: true, hotseat: false },
    hiddenInformation: 'per-player-commit',
    emblemKind: 'radar',
    loadSlot: loadDemoSlot,
  },
  {
    gameId: 'color-cards',
    nameKey: 'gameColorCardsName',
    descriptionKey: 'gameColorCardsDesc',
    rulesVersion: '0.1.0',
    minPlayers: 2,
    maxPlayers: 6,
    supportedModes: { online: true, bots: true, hotseat: false },
    hiddenInformation: 'trusted-dealer',
    emblemKind: 'prism',
    loadSlot: loadDemoSlot,
  },
] as const;

export function getGameById(gameId: string): GameManifest | undefined {
  return GAME_CATALOG.find((game) => game.gameId === gameId);
}
