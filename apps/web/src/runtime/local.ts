import type { Storage } from '@masa/storage';
import type { Json } from '@masa/game-sdk';
import {
  cardFacts,
  choose,
  commitFleet,
  Engine,
  fleetFacts,
  layout,
  name,
  player,
  random,
  rotate,
  salt,
  shuffle,
  spectator,
  supports,
  turns,
} from './rules';
import type { Action, GameId, Projection, Result, Save } from './rules';

export type Person = { readonly name: string; readonly bot?: boolean };
type RecordOfPlay = {
  game: GameId;
  people: readonly Person[];
  first: number;
  order: readonly number[];
  tally: readonly number[];
  save: Save;
};
export const localKey = 'local';
export function addWin(tally: readonly number[], result: Result | null) {
  return tally.map(
    (wins, seat) =>
      wins + Number(result?.winners.length === 1 && result.winners[0] === seat),
  );
}

export class Local {
  private shown: number | null = null;
  private event: Projection | null = null;
  private constructor(
    private readonly store: Storage,
    private engine: Engine,
    public record: RecordOfPlay,
  ) {}

  static async start(
    store: Storage,
    game: GameId,
    people: readonly Person[],
    first = 0,
    tally = people.map(() => 0) as readonly number[],
  ) {
    if (!supports(game, people.length))
      throw new RangeError('Unsupported seat count');
    const seats = people.map((_, i) => i);
    const order = game === 'color-cards' ? seats : rotate(seats, first);
    const engine = await Engine.create(
      game,
      salt(),
      order,
      first,
      game === 'color-cards' ? shuffle() : null,
    );
    const record = {
      game,
      people: structuredClone(people),
      order,
      tally,
      first,
      save: await engine.save(),
    };
    await store.update(localKey, () => record);
    return new Local(store, engine, record);
  }
  static async restore(store: Storage) {
    const record = await store.update<RecordOfPlay>(localKey);
    if (!record) return null;
    const { game, save, order, first } = record;
    return new Local(
      store,
      await Engine.create(game, save.head.matchId, order, first, null, save),
      record,
    );
  }
  rematch(game = this.record.game) {
    const { people, first, tally } = this.record;
    return Local.start(
      this.store,
      game,
      people,
      (first + 1) % people.length,
      tally,
    );
  }
  get result() {
    return this.engine.result();
  }
  get actor() {
    const { order } = this.record;
    return order[turns(this.engine.project(null))[0] ?? -1] ?? -1;
  }
  get bot() {
    return !!this.record.people[this.actor]?.bot;
  }
  get hidden() {
    return this.engine.rules.manifest.information === 'hidden';
  }
  get viewer() {
    const humans = this.record.people.flatMap((p, i) => (p.bot ? [] : [i]));
    if (humans.length === 1) return humans[0]!;
    if (this.bot || this.result) return null;
    return !this.hidden || this.shown === this.actor ? this.actor : null;
  }
  get handoff() {
    return this.hidden && this.viewer === null && !this.bot && !this.result;
  }
  reveal() {
    if (this.handoff) this.shown = this.actor;
  }
  get view() {
    return this.engine.project(this.viewer);
  }
  get events() {
    return this.event ? [this.event] : [];
  }
  async move(input?: Action) {
    const { game, save, order, tally } = this.record;
    const actor = this.actor,
      seat = order.indexOf(actor);
    if (this.result || actor === -1 || this.handoff || this.bot !== !input)
      return false;
    let action = input ?? choose(this.engine.project(actor), seat);
    if (!action || action.type === 'remove-seat') return false;
    const { matchId, revision } = save.head;
    const { state } = this.engine;
    let facts: Json = null;
    if ('shots' in state) {
      const secret = action.type === 'place' ? layout(action.layout) : null;
      if (secret)
        action = {
          type: 'commit',
          commitment: await commitFleet(matchId)(
            seat,
            secret.layout,
            secret.salt,
          ),
        };
      else if (action.type === 'commit') return false;
      facts = await fleetFacts(state, matchId, seat, action, secret);
    } else if ('table' in state) {
      const checked = this.engine.rules.validate(state, action, {
        actor: name(actor),
      });
      if (!checked.ok) return false;
      facts = cardFacts(
        state,
        checked.value as Parameters<typeof cardFacts>[1],
      );
    } else if (action.type === 'roll') facts = random(6) + 1;
    const entry = await this.engine.prepare(
      actor,
      action,
      revision + 1,
      1,
      facts,
    );
    if (!entry) return false;
    // The old engine remains usable if the transaction aborts.
    const candidate = await Engine.create(
      game,
      matchId,
      order,
      this.record.first,
      null,
      save,
    );
    await candidate.apply(entry);
    const next = {
      ...this.record,
      save: await candidate.save(),
      tally: addWin(tally, candidate.result()),
    };
    await this.store.update<RecordOfPlay>(localKey, (old) => {
      if (old?.save.checkpointHash !== save.checkpointHash)
        throw new Error('Local match changed');
      return next;
    });
    this.record = next;
    this.engine = candidate;
    if (this.actor !== actor) this.shown = null;
    this.event = candidate.rules.projectEvent(
      entry.event,
      this.viewer === null ? spectator : player(this.viewer),
    );
    return true;
  }
}
