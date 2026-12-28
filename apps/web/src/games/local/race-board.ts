import { chooseAction, raceBoard, type RaceState } from '@masa/game-race-board';
import type { MatchFeed } from '../feed';
import { randomBelow } from '../random';
import { playLocally, type LocalOptions } from './local-match';

export const start = (options: LocalOptions): MatchFeed =>
  playLocally(
    {
      module: raceBoard,
      init: () => null,
      facts: (_state, action) =>
        action.type === 'roll' ? 1 + randomBelow(6) : null,
      bot: chooseAction,
      due: (state: RaceState) => (state.end ? [] : [state.turn]),
    },
    options,
  );
