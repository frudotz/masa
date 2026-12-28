import type { Component } from 'svelte';
import type { I18nKey } from '../lib/i18n.ts';

export interface SupportedModes {
  readonly localBot: boolean;
  readonly localHotseat: boolean;
  readonly online: boolean;
  readonly lateJoin: boolean;
}

export interface GameModuleProps {
  readonly roomCode: string | null;
  readonly mode: string;
}

export interface LazyGameModule {
  readonly gameId: string;
  readonly Component: Component<GameModuleProps>;
}

/**
 * Game manifest contract aligned with docs/MASTER_PLAN.md section 3.4.
 */
export interface GameManifest {
  readonly gameId: string;
  readonly displayNameKey: I18nKey;
  readonly descriptionKey: I18nKey;
  readonly version: string;
  readonly rulesVersion: string;
  readonly minPlayers: number;
  readonly maxPlayers: number;
  readonly supportedModes: SupportedModes;
  readonly hiddenInformation: boolean;
  readonly turnModel: 'strict-turn';
  readonly migrationPolicy: 'checkpoint-transfer' | 'pause-or-abort';
  readonly orientationPreference: 'any' | 'portrait' | 'landscape';
  readonly assetBudget: { readonly maxChunkGzipKiB: number };
  readonly moduleLoader: () => Promise<LazyGameModule>;
}

export const GAME_MANIFESTS: ReadonlyArray<GameManifest> = [
  {
    gameId: 'checkers',
    displayNameKey: 'gameCheckersName',
    descriptionKey: 'gameCheckersDesc',
    version: '0.1.0',
    rulesVersion: '1.0',
    minPlayers: 2,
    maxPlayers: 2,
    supportedModes: {
      localBot: true,
      localHotseat: true,
      online: true,
      lateJoin: false
    },
    hiddenInformation: false,
    turnModel: 'strict-turn',
    migrationPolicy: 'checkpoint-transfer',
    orientationPreference: 'any',
    assetBudget: { maxChunkGzipKiB: 150 },
    moduleLoader: () => import('./checkers/index.ts')
  },
  {
    gameId: 'fleet',
    displayNameKey: 'gameFleetName',
    descriptionKey: 'gameFleetDesc',
    version: '0.1.0',
    rulesVersion: '1.0',
    minPlayers: 2,
    maxPlayers: 2,
    supportedModes: {
      localBot: true,
      localHotseat: false,
      online: true,
      lateJoin: false
    },
    hiddenInformation: true,
    turnModel: 'strict-turn',
    migrationPolicy: 'pause-or-abort',
    orientationPreference: 'any',
    assetBudget: { maxChunkGzipKiB: 150 },
    moduleLoader: () => import('./fleet/index.ts')
  },
  {
    gameId: 'race-board',
    displayNameKey: 'gameRaceName',
    descriptionKey: 'gameRaceDesc',
    version: '0.1.0',
    rulesVersion: '1.0',
    minPlayers: 2,
    maxPlayers: 4,
    supportedModes: {
      localBot: false,
      localHotseat: true,
      online: true,
      lateJoin: false
    },
    hiddenInformation: false,
    turnModel: 'strict-turn',
    migrationPolicy: 'checkpoint-transfer',
    orientationPreference: 'any',
    assetBudget: { maxChunkGzipKiB: 150 },
    moduleLoader: () => import('./race-board/index.ts')
  }
];

export function getManifestById(gameId: string): GameManifest | undefined {
  return GAME_MANIFESTS.find((manifest) => manifest.gameId === gameId);
}
