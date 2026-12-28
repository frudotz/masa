import type { Reducer } from '@masa/game-sdk';

export function replay<State, Event>(
  reduce: Reducer<State, Event>,
  initialState: State,
  events: readonly Event[],
): State {
  return events.reduce(reduce, initialState);
}

export * from './canonical';
export * from './authority';
