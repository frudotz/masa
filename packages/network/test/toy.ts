import { Authority, ENGINE_VERSION } from '@masa/game-engine';
import type { ActionRequest, AuthorityEntry, Sha256 } from '@masa/game-engine';
import type { GameModule, Json } from '@masa/game-sdk';
import { eventDigest } from '@masa/protocol';
import type { Body } from '@masa/protocol';
import { toyRace } from '@masa/test-fixtures';
import type { RaceConfig, RaceEvent, RaceState } from '@masa/test-fixtures';
import type { Decision, Game, Position } from '../src/match';

type Skip = { readonly type: 'skipped'; readonly seat: number };
type ToyEvent = RaceEvent | Skip;
type ToyAction = { readonly type: string };

/** The race of the fixtures, plus a skipped turn for a seat that is out of the match. */
const race: GameModule<
  RaceState,
  ToyAction,
  ToyEvent,
  ReturnType<typeof toyRace.project>,
  ToyEvent,
  RaceConfig,
  null
> = {
  ...toyRace,
  validate(state, input, context) {
    if ((input as { type?: string } | null)?.type !== 'skip')
      return toyRace.validate(state, input, context);
    return state.players[state.turn] === context.actor
      ? { ok: true, value: { type: 'skip' } }
      : { ok: false, code: 'not-your-turn' };
  },
  decide: (state, action, context, facts) =>
    action.type === 'skip'
      ? { ok: true, value: { type: 'skipped', seat: state.turn } }
      : toyRace.decide(state, { type: 'roll' }, context, facts),
  reduce: (state, event, at) =>
    event.type === 'skipped'
      ? { ...state, turn: (state.turn + 1) % state.players.length }
      : toyRace.reduce(state, event, at),
  projectEvent: (event) => event,
  reduceView: (view, event, at) =>
    event.type === 'skipped'
      ? { ...view, turn: (view.turn + 1) % view.players.length }
      : toyRace.reduceView(view, event, at),
};

const nameOf = (seat: number) => 'seat-' + seat;

/** An open-information game on the real engine: every seat replays every entry from its facts. */
export class ToyGame implements Game {
  readonly applied: number[] = [];
  private constructor(
    private readonly engine: Awaited<ReturnType<typeof newEngine>>,
    private readonly sha256: Sha256,
    private readonly seats: readonly number[],
    private readonly roll: () => number,
    public state: RaceState,
  ) {}

  static async create(
    sha256: Sha256,
    seats: readonly number[],
    roll: () => number,
  ): Promise<ToyGame> {
    const engine = await newEngine(sha256, seats);
    const { state } = await engine.checkpoint();
    return new ToyGame(engine, sha256, seats, roll, state);
  }

  /** Seat whose turn it is. */
  get turn(): number {
    return this.seats[this.state.turn]!;
  }

  private async entry(
    position: Position,
    action: Body<'ACTION'> | null,
    die: Json,
  ) {
    while (this.engine.position.epoch < position.epoch)
      await this.engine.openEpoch(this.engine.position.epoch + 1);
    // An entry that nobody asked for may only skip a seat that is out.
    if (!action && position.members.includes(this.turn)) return null;
    const { payload, seat } = action ?? {
      payload: { type: 'skip' },
      seat: this.turn,
    };
    if (action && (payload as ToyAction | null)?.type === 'skip') return null;
    const request: ActionRequest = {
      version: ENGINE_VERSION,
      matchId: this.engine.position.matchId,
      epoch: position.epoch,
      expectedRevision: position.revision - 1,
      actionId: position.revision,
      action: payload,
    };
    const prepared = await this.engine.prepare(nameOf(seat), request, () => ({
      at: position.at,
      facts: die,
    }));
    return prepared.ok && !prepared.value.duplicate
      ? prepared.value.entry
      : null;
  }

  private async explain(position: Position, entry: AuthorityEntry<ToyEvent>) {
    const next = race.reduce(this.state, entry.event, entry.head.at);
    const winners = race.result(next)?.winners;
    return {
      event: await eventDigest(
        this.sha256,
        'open',
        position,
        entry.event,
        null,
      ),
      result: winners
        ? { winners: winners.map((name) => Number(name.slice(5))) }
        : null,
    };
  }

  async decide(
    position: Position,
    action: Body<'ACTION'> | null,
    ..._private: [opening?: Json, requested?: number | null]
  ): Promise<Decision | null> {
    void _private;
    const die = action ? this.roll() : null;
    const entry = await this.entry(position, action, die);
    return (
      entry && { ...(await this.explain(position, entry)), secret: { die } }
    );
  }

  detail(secret: Json): Json {
    return secret;
  }

  async check(
    position: Position,
    body: Body<'ENTRY'>,
    action: Body<'ACTION'> | null,
    detail: Json,
  ): Promise<boolean> {
    const die = (detail as { die?: Json } | null)?.die ?? null;
    const entry = await this.entry(position, action, die);
    if (!entry) return false;
    const { event, result } = await this.explain(position, entry);
    return (
      event === body.event &&
      JSON.stringify(result) === JSON.stringify(body.result)
    );
  }

  async apply(
    position: Position,
    _body: Body<'ENTRY'>,
    action: Body<'ACTION'> | null,
    secret: Json,
  ): Promise<void> {
    const entry = await this.entry(
      position,
      action,
      (secret as { die: Json }).die,
    );
    if (!entry) throw new Error('A committed entry must fit');
    await this.engine.applyCertified(entry);
    this.state = (await this.engine.checkpoint()).state;
    this.applied.push(position.revision);
  }
}

function newEngine(sha256: Sha256, seats: readonly number[]) {
  const players = seats.map(nameOf);
  return Authority.create(race, sha256, {
    matchId: 'toy',
    players,
    epoch: 1,
    at: 0,
    config: { players },
    facts: null,
  });
}
