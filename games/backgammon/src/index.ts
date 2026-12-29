export { chooseAction } from './bot';
export {
  backgammon,
  betweenGames,
  gameRollLimit,
  legalActions,
  optionsOf,
  throwsPair,
} from './game';
export type {
  BackgammonAction,
  BackgammonConfig,
  BackgammonEnd,
  BackgammonEvent,
  BackgammonFacts,
  BackgammonState,
  BackgammonView,
} from './game';
export { checkerCount, nextSteps, pipCount, playSteps } from './moves';
export type { Dice, Move, Position, Seat, Step } from './moves';
