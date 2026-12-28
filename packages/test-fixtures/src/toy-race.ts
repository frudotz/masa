import type { GameModule } from '@masa/game-sdk';
import { intent, validateRoster } from './toy-common';

const finish = 24;

export type RaceConfig = { readonly players: readonly string[] };
type RaceAction = { readonly type: 'roll' };
export type RaceEvent = {
  readonly type: 'rolled';
  readonly seat: number;
  readonly die: number;
};

type RaceBoard = {
  readonly players: readonly string[];
  readonly positions: readonly number[];
  readonly turn: number;
  readonly winner: string | null;
};
export type RaceState = RaceBoard & { readonly kind: 'full' };
export type RaceView = RaceBoard & { readonly kind: 'view' };

function move<T extends RaceBoard>(board: T, event: RaceEvent): T {
  if (
    board.winner !== null ||
    event.type !== 'rolled' ||
    event.seat !== board.turn ||
    !isDie(event.die)
  ) {
    throw new Error('Invalid race event');
  }
  const arrived = board.positions[event.seat]! + event.die;
  const destination = Math.min(finish, arrived + (arrived % 4 === 0 ? 2 : 0));
  return {
    ...board,
    positions: board.positions.map((position, seat) =>
      seat === event.seat ? destination : position,
    ),
    winner: destination === finish ? board.players[event.seat]! : null,
    turn: (event.seat + 1) % board.players.length,
  };
}

function isDie(fact: unknown): fact is number {
  return (
    typeof fact === 'number' && Number.isInteger(fact) && fact >= 1 && fact <= 6
  );
}

export const toyRace: GameModule<
  RaceState,
  RaceAction,
  RaceEvent,
  RaceView,
  RaceEvent,
  RaceConfig,
  null
> = {
  manifest: { id: 'toy-race', version: 1, information: 'open' },

  create(config, facts) {
    validateRoster(config.players, 4);
    if (facts !== null) throw new Error('Invalid race initialization');
    return {
      kind: 'full',
      players: [...config.players],
      positions: config.players.map(() => 0),
      turn: 0,
      winner: null,
    };
  },

  hasPlayer: (state, actor) => state.players.includes(actor),

  validate(state, input, { actor }) {
    const action = intent(input);
    if (action.type !== 'roll' || Object.keys(action).length !== 1)
      return { ok: false, code: 'invalid-action' };
    if (state.winner !== null) return { ok: false, code: 'match-ended' };
    if (state.players[state.turn] !== actor)
      return { ok: false, code: 'not-your-turn' };
    return { ok: true, value: { type: 'roll' } };
  },

  decide(state, _action, _context, facts) {
    if (!isDie(facts)) return { ok: false, code: 'invalid-facts' };
    return {
      ok: true,
      value: { type: 'rolled', seat: state.turn, die: facts },
    };
  },

  reduce: move,
  project: (state) => ({ ...state, kind: 'view' }),
  projectEvent: (event) => event,
  reduceView: move,
  result: (state) =>
    state.winner === null ? null : { winners: [state.winner] },
};
