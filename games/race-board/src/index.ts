export {
  cornerOf,
  corners,
  lastHome,
  pawnCount,
  pointOf,
  track,
  trackIndex,
  trackLength,
} from './board';
export type { Corner, Point } from './board';
export { chooseAction } from './bot';
export {
  destination,
  moveTo,
  legalActions,
  optionsOf,
  raceBoard,
  roundLimit,
  sixLimit,
} from './game';
export type {
  EndReason,
  Move,
  RaceAction,
  RaceConfig,
  RaceEvent,
  RaceFacts,
  RaceState,
  RaceView,
  SeatStatus,
} from './game';
export { defaultOptions, raceOptions } from './options';
export type { RaceOptions } from './options';
