import type { Json, Options } from '@masa/game-sdk';
import type { Game, Position, Decision } from '@masa/network';
import type { Start } from '@masa/lobby';
import type { Body } from '@masa/protocol';
import type { Storage } from '@masa/storage';
import {
  chairs,
  isDealt,
  readSettings,
  rotate,
  terms,
  supports,
} from './rules';
import type { Action, GameId, View, Projection } from './rules';

export type Intent = Body<'ACTION'> | null;
export type Proposal = Body<'ENTRY'>;
export type Submission = { payload: Json; opening?: Json };
export type Table = {
  readonly game: GameId;
  readonly start: Start;
  /** By seat of the rules. Bots have the highest numbers that no player of the room has. */
  readonly order: readonly number[];
  /** Those of `order` that the dealer plays. */
  readonly bots: readonly number[];
  readonly me: number;
  readonly first: number;
  /** The house rules that every seat has signed. */
  readonly options: Options;
  readonly storage: Storage;
};
const roomSeats = 8;
/** Who sits where: the dealer first, and two people opposite each other. */
function seatsAt(game: GameId, people: readonly number[]) {
  const empty = chairs(game, people.length) - people.length;
  const bots = Array.from({ length: roomSeats }, (_, i) => roomSeats - 1 - i)
    .filter((seat) => !people.includes(seat))
    .slice(0, empty);
  const [first, second] = people;
  return {
    bots,
    order:
      empty === 2
        ? [first!, bots[0]!, second!, bots[1]!]
        : [...people, ...bots],
  };
}
export function tableOf(
  start: Start,
  me: number,
  seats: readonly number[],
  storage: Storage,
): Table | null {
  const { game, authority, settings } = start;
  if (!supports(game, seats.length) || !seats.includes(authority)) return null;
  const chosen = readSettings(game, settings);
  if (!chosen || chosen.first >= chairs(game, seats.length)) return null;
  const { first, options } = chosen;
  const expected = terms(game, first, options);
  if (
    start.rules !== expected.rules ||
    start.information !== expected.information
  )
    return null;
  const { order, bots } = seatsAt(
    game,
    rotate(seats, seats.indexOf(authority)),
  );
  return {
    game,
    me,
    start,
    first,
    options,
    storage,
    order: isDealt(game) ? order : rotate(order, first),
    bots,
  };
}
export abstract class Port implements Game {
  view: View | null = null;
  events: Projection[] = [];
  /** Chess only: every event since the match began. A reload replays them all. */
  readonly past: Projection[] = [];
  /** The revision that `view` and `events` show. The match's own one can be ahead for a moment. */
  revision = 0;
  constructor(readonly table: Table) {}
  get seat() {
    return this.table.order.indexOf(this.table.me);
  }
  /** A move that this device owes without a choice of its player. */
  get automatic(): Action | null {
    return null;
  }
  get waiting() {
    return false;
  }
  async submit(_at: Position, action: Action): Promise<Submission | null> {
    if (action.type === 'remove-seat') return null;
    return { payload: action };
  }
  abstract decide(
    at: Position,
    action: Intent,
    opening?: Json,
  ): Promise<Decision | null>;
  abstract detail(secret: Json, seat: number): Json;
  abstract check(
    at: Position,
    entry: Proposal,
    action: Intent,
    detail: Json,
  ): Promise<boolean>;
  abstract apply(
    at: Position,
    entry: Proposal,
    action: Intent,
    secret: Json,
  ): Promise<void>;
}
