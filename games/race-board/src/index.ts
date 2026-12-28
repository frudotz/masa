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
  legalActions,
  raceBoard,
  roundLimit,
  sixLimit,
  tryLimit,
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
