import type { MessageKey } from '@masa/i18n';
import type { GameUi } from '../games/types';
import {
  backgammonQuestions,
  batakQuestions,
  colorCardsQuestions,
  okey101Questions,
  fleetQuestions,
  okeyQuestions,
  pistiQuestions,
  raceQuestions,
  type RuleQuestion,
} from './questions';

export type HiddenInfoModel = 'open' | 'per-player-commit' | 'trusted-dealer';

export interface SupportedModes {
  readonly online: boolean;
  readonly bots: boolean;
  /** Several people on this device. With secrets, a cover asks to hand the device over. */
  readonly hotseat: boolean;
}

export interface GameManifest {
  readonly gameId: string;
  readonly nameKey: MessageKey;
  readonly rulesVersion: string;
  readonly minPlayers: number;
  readonly maxPlayers: number;
  readonly supportedModes: SupportedModes;
  readonly hiddenInformation: HiddenInfoModel;
  /**
   * How many chairs a table of this game can have. Bots take those that stay empty, also in a room.
   * Without it everybody who comes gets a chair.
   */
  readonly chairs?: readonly number[];
  /** What players can choose before a match. Most games are played in one way only. */
  readonly questions?: readonly RuleQuestion[];
  /** Whether the rules know `offer-draw`. Every game knows `resign`. */
  readonly drawOffers: boolean;
  /** Board, rules and texts of one game, in a chunk of their own. */
  readonly loadUi: () => Promise<GameUi>;
}

const open = {
  rulesVersion: '1',
  supportedModes: { online: true, bots: true, hotseat: true },
  hiddenInformation: 'open',
} as const;
const hidden = {
  rulesVersion: '1',
  supportedModes: { online: true, bots: true, hotseat: false },
  drawOffers: false,
} as const;

/** In the order in which they lie on the table at home. */
export const GAME_CATALOG: readonly GameManifest[] = [
  {
    ...open,
    gameId: 'race-board',
    nameKey: 'gameRaceBoardName',
    minPlayers: 2,
    maxPlayers: 4,
    drawOffers: false,
    questions: raceQuestions,
    loadUi: async () => (await import('../games/race-board/ui')).ui,
  },
  {
    ...open,
    gameId: 'backgammon',
    nameKey: 'gameBackgammonName',
    minPlayers: 2,
    maxPlayers: 2,
    drawOffers: false,
    questions: backgammonQuestions,
    loadUi: async () => (await import('../games/backgammon/ui')).ui,
  },
  {
    ...hidden,
    gameId: 'fleet',
    nameKey: 'gameFleetName',
    minPlayers: 2,
    maxPlayers: 2,
    hiddenInformation: 'per-player-commit',
    questions: fleetQuestions,
    loadUi: async () => (await import('../games/fleet/ui')).ui,
  },
  {
    ...open,
    gameId: 'chess',
    nameKey: 'gameChessName',
    minPlayers: 2,
    maxPlayers: 2,
    drawOffers: true,
    loadUi: async () => (await import('../games/chess/ui')).ui,
  },
  {
    ...hidden,
    gameId: 'color-cards',
    nameKey: 'gameColorCardsName',
    minPlayers: 2,
    maxPlayers: 6,
    hiddenInformation: 'trusted-dealer',
    questions: colorCardsQuestions,
    loadUi: async () => (await import('../games/color-cards/ui')).ui,
  },
  {
    ...open,
    gameId: 'checkers',
    nameKey: 'gameCheckersName',
    minPlayers: 2,
    maxPlayers: 2,
    drawOffers: true,
    loadUi: async () => (await import('../games/checkers/ui')).ui,
  },
  {
    ...hidden,
    gameId: 'okey',
    nameKey: 'gameOkeyName',
    minPlayers: 4,
    maxPlayers: 4,
    supportedModes: { online: true, bots: true, hotseat: true },
    hiddenInformation: 'trusted-dealer',
    chairs: [4],
    questions: okeyQuestions,
    loadUi: async () => (await import('../games/okey/ui')).ui,
  },
  {
    ...hidden,
    gameId: 'okey-101',
    nameKey: 'gameOkey101Name',
    minPlayers: 4,
    maxPlayers: 4,
    supportedModes: { online: true, bots: true, hotseat: true },
    hiddenInformation: 'trusted-dealer',
    chairs: [4],
    questions: okey101Questions,
    loadUi: async () => (await import('../games/okey-101/ui')).ui,
  },
  {
    ...hidden,
    gameId: 'batak',
    nameKey: 'gameBatakName',
    minPlayers: 4,
    maxPlayers: 4,
    supportedModes: { online: true, bots: true, hotseat: true },
    hiddenInformation: 'trusted-dealer',
    chairs: [4],
    questions: batakQuestions,
    loadUi: async () => (await import('../games/batak/ui')).ui,
  },
  {
    ...hidden,
    gameId: 'pisti',
    nameKey: 'gamePistiName',
    minPlayers: 2,
    maxPlayers: 4,
    supportedModes: { online: true, bots: true, hotseat: true },
    hiddenInformation: 'trusted-dealer',
    chairs: [2, 4],
    questions: pistiQuestions,
    loadUi: async () => (await import('../games/pisti/ui')).ui,
  },
];

/** How many people have to come before a room can start. */
export const peopleNeeded = ({ chairs, minPlayers }: GameManifest) =>
  chairs ? 2 : minPlayers;
/** How many chairs stand at the table for so many people. */
export const chairsFor = ({ chairs }: GameManifest, people: number) =>
  chairs?.find((count) => count >= people) ?? people;

/** Tiles are shuffled and stand on a rack, cards are dealt into a hand. */
export const hasTiles = (gameId: string) => gameId.startsWith('okey');

export function getGameById(gameId: string): GameManifest | undefined {
  return GAME_CATALOG.find((game) => game.gameId === gameId);
}
