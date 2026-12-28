export { chooseAction, chooseShot, placeFleet } from './bot';
export { answerFrom, duty, entryLimit, fleet, matchOf, targets } from './game';
export type {
  Duty,
  FleetAction,
  FleetConfig,
  FleetEvent,
  FleetFacts,
  FleetState,
  FleetView,
  Secret,
} from './game';
export {
  cellName,
  cellsOf,
  isLayout,
  isLegalLayout,
  placements,
  size,
  vessels,
  water,
} from './grid';
export type { Claim, Direction, Layout, Placement, Vessel } from './grid';
export { opens, verifyMatch } from './verdict';
export type {
  CommitmentOf,
  EndReason,
  Fault,
  Match,
  Opening,
  Shot,
  Verdict,
} from './verdict';
