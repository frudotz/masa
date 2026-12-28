export { chooseAction, chooseShot, placeFleet } from './bot';
export { answerFrom, duty, entryLimit, fleet, targets } from './game';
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
  island,
  isLegalLayout,
  placements,
  size,
  vessels,
  water,
} from './grid';
export type { Claim, Layout, Placement, Vessel } from './grid';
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
