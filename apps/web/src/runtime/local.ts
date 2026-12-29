import type { Storage } from '@masa/storage';
import type { Json, Options } from '@masa/game-sdk';
import {
  commitFleet,
  chairs,
  dealFacts,
  Engine,
  fleetFacts,
  isDealt,
  isBetween,
  isWon,
  layout,
  legal,
  name,
  optionsFor,
  player,
  rollFacts,
  rotate,
  salt,
  shuffle,
  spectator,
  supports,
  tavlaBreak,
  turns,
} from './rules';
import type { Action, GameId, Projection, Result, Save } from './rules';
import { think } from './think';

export type Person = { readonly name: string; readonly bot?: boolean };
type RecordOfPlay = {
  game: GameId;
  people: readonly Person[];
  first: number;
  /** Missing in a match that was saved before there was a choice. */
  options?: Options;
  order: readonly number[];
  tally: readonly number[];
  save: Save;
  /** Chess only: every event so far, for the move list. Missing in an older save. */
  past?: readonly Projection[];
};
export const localKey = 'local';
export function addWin(
  game: GameId,
  tally: readonly number[],
  result: Result | null,
  options?: Options,
) {
  if (!result || !isWon(game, tally.length, result, options)) return tally;
  return tally.map(
    (wins, seat) => wins + Number(result.winners.includes(seat)),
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
    options = optionsFor(game)!,
    first = 0,
    tally = people.map(() => 0) as readonly number[],
  ) {
    if (
      !supports(game, people.length) ||
      chairs(game, people.length) !== people.length
    )
      throw new RangeError('Unsupported seat count');
    const seats = people.map((_, i) => i);
    const order = isDealt(game) ? seats : rotate(seats, first);
    const engine = await Engine.create(
      game,
      salt(),
      order,
      first,
      options,
      isDealt(game) ? shuffle(game) : null,
    );
    const record = {
      game,
      people: structuredClone(people),
      order,
      tally,
      first,
      options,
      save: await engine.save(),
    };
    await store.update(localKey, () => record);
    return new Local(store, engine, record);
  }
  static async restore(store: Storage) {
    const record = await store.update<RecordOfPlay>(localKey);
    if (!record) return null;
    const { game, save, order, first } = record;
    const options = optionsFor(game, record.options);
    if (!options) return null;
    return new Local(
      store,
      await Engine.create(
        game,
        save.head.matchId,
        order,
        first,
        options,
        null,
        save,
      ),
      { ...record, options },
    );
  }
  /** The same game keeps its rules, another one begins with its own defaults. */
  rematch(game = this.record.game) {
    const { people, first, tally } = this.record;
    return Local.start(
      this.store,
      game,
      people,
      game === this.record.game ? this.options : optionsFor(game)!,
      (first + 1) % people.length,
      tally,
    );
  }
  get options() {
    return this.record.options ?? optionsFor(this.record.game)!;
  }
  get result() {
    return this.engine.result();
  }
  /** A hand is over and the next one waits for somebody to deal. */
  private get between() {
    return isBetween(this.engine.project(null));
  }
  get actor() {
    const { order, people } = this.record;
    // Anybody may deal; it is a person who does, if there is one.
    if (this.between)
      return order.find((id) => !people[id]!.bot) ?? order[0] ?? -1;
    return order[turns(this.engine.project(null))[0] ?? -1] ?? -1;
  }
  get bot() {
    return !this.canAdvanceTavla && !!this.record.people[this.actor]?.bot;
  }
  get hidden() {
    return this.engine.rules.manifest.information === 'hidden';
  }
  get viewer() {
    const humans = this.record.people.flatMap((p, i) => (p.bot ? [] : [i]));
    if (humans.length === 1) return humans[0]!;
    if (this.result) return null;
    if (this.canAdvanceTavla) return humans[0] ?? null;
    if (this.bot) return null;
    if (this.between) return this.actor;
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
  /** The bot that can call a missed last card, which is allowed out of turn. */
  private get catcher() {
    const { game, order, people } = this.record;
    if (game !== 'color-cards' || this.result) return -1;
    return (
      order.find(
        (id, seat) =>
          people[id]?.bot &&
          legal(this.engine.project(id), seat).some(
            ({ type }) => type === 'catch',
          ),
      ) ?? -1
    );
  }
  /** A person confirms that the device can throw the opening die for the next game. */
  get canAdvanceTavla() {
    return !!tavlaBreak(this.engine.project(null));
  }
  /** The bot that moves next, or -1 while only people can do something. */
  get mover() {
    const catcher = this.catcher;
    if (catcher !== -1) return catcher;
    return !this.result && this.bot ? this.actor : -1;
  }
  /** Without an input the next bot moves. Whoever looks at the board may act for their seat. */
  async move(input?: Action) {
    const { game, save, order, tally } = this.record;
    const actor =
        input?.type === 'roll' && this.canAdvanceTavla
          ? this.actor
          : input
            ? this.viewer
            : this.mover,
      seat = actor === null ? -1 : order.indexOf(actor);
    if (this.result || actor === null || actor === -1) return false;
    let action = input ?? (await think(this.engine.project(actor), seat));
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
      facts = dealFacts(state, checked.value as Action);
    } else if (action.type === 'roll') facts = rollFacts(state);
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
      this.options,
      null,
      save,
    );
    await candidate.apply(entry);
    // A list that did not start with the match would number its moves wrongly.
    const past = this.record.past ?? (revision === 0 ? [] : null);
    const next = {
      ...this.record,
      // Chess hides nothing, so the event is the same for everybody.
      ...(game === 'chess' &&
        past && { past: [...past, entry.event as Projection] }),
      save: await candidate.save(),
      tally: addWin(game, tally, candidate.result(), this.options),
    };
    await this.store.update<RecordOfPlay>(localKey, (old) => {
      if (old?.save.checkpointHash !== save.checkpointHash)
        throw new Error('Local match changed');
      return next;
    });
    this.record = next;
    this.engine = candidate;
    if (this.actor !== actor || action.type === 'deal') this.shown = null;
    this.event = candidate.rules.projectEvent(
      entry.event,
      this.viewer === null ? spectator : player(this.viewer),
    );
    return true;
  }
}
