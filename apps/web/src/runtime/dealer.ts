import { canonical, hash } from '@masa/game-engine';
import type { Json } from '@masa/game-sdk';
import type { Decision, Position } from '@masa/network';
import { eventDigest, sealAction } from '@masa/protocol';
import { think } from './think';
import { Port } from './port';
import type { Intent, Proposal } from './port';
import { Engine, dealFacts, name, player, salt, sha, shuffle } from './rules';
import type { Action, Entry, View } from './rules';

/** What the views of the dealt games have in common. */
type Seen = View & {
  readonly kind: 'view';
  readonly seat: number | null;
  readonly hand: readonly number[];
  readonly table: {
    readonly players: readonly string[];
    readonly sizes: readonly number[];
    readonly turn: number;
    readonly end: { readonly winners: readonly number[] } | null;
  };
};
type Happened = {
  readonly kind: 'view';
  readonly actor: number;
  readonly action: Action;
};
type Delivery<V, E> = {
  view: V;
  event: E | null;
  digest: string;
  /** Opens the certified event. Everybody at the table gets the same one. */
  common: string;
};
type Private<V, E> = {
  deal: readonly number[] | null;
  entry: Entry | null;
  deliveries: readonly Delivery<V, E>[];
};
/** Openings of the moves this seat signed for its newest revision. */
type Openings = {
  readonly revision: number;
  readonly moves: Readonly<Record<string, Action>>;
};
/** Moves that nobody may ask for, and that a bot never makes. */
const ownUse = ['remove-seat'];
const peopleOnly = ['deal', 'resign'];

/**
 * What the entry certifies: the move and the table that everybody sees. All votes cover it, so
 * the dealer cannot show two guests different tables. The salt keeps it from outsiders.
 */
export function certified(
  at: Position,
  { table }: Seen,
  event: Happened | null,
  common: string,
) {
  const happened = event && [event.actor, event.action];
  const value = [happened, table] as unknown as Json;
  return eventDigest(sha, 'hidden', at, value, common);
}

/**
 * A game with a trusted dealer. Only the dealer instantiates a full engine, and the deal itself is
 * certified revision one. Everybody else gets their own view and checks what can be checked.
 */
export abstract class Dealer<V extends Seen, E extends Happened> extends Port {
  private dealer: Engine | null = null;
  declare view: V | null;
  /** Hash domain and storage key. */
  protected abstract readonly names: {
    readonly view: string;
    readonly openings: string;
  };

  /** Tiles or cards that can lie in this hand next to what everybody sees. */
  protected abstract isSound(view: V): boolean;
  protected abstract isDeal(view: V): boolean;
  protected abstract after(view: V, event: E): V;
  /**
   * The part of the rules that a guest can check: what everybody sees has to follow from the move.
   * The dealer is trusted for what lies hidden, and for nothing else.
   */
  protected abstract follows(
    view: V,
    event: E,
    removed: number | null,
  ): boolean;
  /** The seat that a verified epoch has just taken out, if the game goes on without it. */
  protected departure(at: Position): number | null {
    void at;
    return null;
  }
  /** The form in which the rules repeat a move in its event. */
  protected tidy(action: Action): Action {
    return action;
  }

  private digest(at: Position, seat: number, view: V, event: E | null) {
    const value = [at.start, at.revision, seat, view, event];
    return hash(sha, this.names.view, value as unknown as Json);
  }

  override async submit(at: Position, action: Action) {
    if (ownUse.includes(action.type)) return null;
    const move = this.tidy(action);
    const opening = { action: move, salt: salt() };
    const payload = await sealAction(sha, at, move, opening.salt);
    // Before the signature, and apart from the pending move: a refused one is still signed.
    await this.table.storage.update<Openings>(
      this.names.openings + at.start,
      (old) => ({
        revision: at.revision,
        moves: {
          ...(old?.revision === at.revision ? old.moves : {}),
          [payload.sealed]: move,
        },
      }),
    );
    return { payload, opening };
  }

  /** A bot sees its own hand only, like a player in its place. */
  private async botEntry(engine: Engine, at: Position) {
    const { order, bots } = this.table;
    const { turn, end } = (engine.project(null) as V).table;
    const id = order[turn]!;
    if (end || !bots.includes(id)) return null;
    const move = await think(engine.project(id), turn);
    if (!move || peopleOnly.includes(move.type)) return null;
    return engine.prepare(
      id,
      move,
      at.at,
      at.epoch,
      dealFacts(engine.state, move),
    );
  }

  async decide(
    at: Position,
    action: Intent,
    opening?: Json,
  ): Promise<Decision | null> {
    const { game, order, first, options, start } = this.table;
    let entry: Entry | null = null;
    let deal: number[] | null = null;
    let engine = this.dealer;
    const removed = this.departure(at);
    if (!engine) {
      if (action || at.revision !== 1) return null;
      deal = shuffle(game);
      engine = await Engine.create(
        game,
        start.match,
        order,
        first,
        options,
        deal,
      );
    } else if (removed !== null) {
      if (action || opening !== undefined) return null;
      entry = await engine.prepare(
        start.authority,
        { type: 'remove-seat', seat: removed },
        at.at,
        at.epoch,
        { removed },
      );
    } else if (!action) {
      entry = await this.botEntry(engine, at);
    } else {
      if (!opening) return null;
      const data = opening as { action: Action; salt: string };
      if (
        typeof data.salt !== 'string' ||
        !/^[0-9a-f]{64}$/.test(data.salt) ||
        !data.action ||
        ownUse.includes(data.action.type)
      )
        return null;
      // Unlike the signed payload, the opening may hold values that have no canonical form.
      const sealed = await sealAction(sha, at, data.action, data.salt).catch(
        () => null,
      );
      if (!sealed || canonical(sealed) !== canonical(action.payload))
        return null;
      const checked = engine.rules.validate(engine.state, data.action, {
        actor: name(action.seat),
      });
      if (!checked.ok) return null;
      entry = await engine.prepare(
        action.seat,
        data.action,
        at.at,
        at.epoch,
        dealFacts(engine.state, checked.value as Action),
      );
    }
    if (!entry && !deal) return null;
    const next = entry ? engine.next(entry) : engine.state;
    const common = salt();
    const deliveries = await Promise.all(
      order.map(async (seat) => {
        const view = engine.rules.project(next, player(seat)) as V;
        const event = entry
          ? (engine.rules.projectEvent(
              entry.event,
              player(seat),
            ) as unknown as E)
          : null;
        return {
          view,
          event,
          digest: await this.digest(at, seat, view, event),
          common,
        };
      }),
    );
    const secret: Private<V, E> = { entry, deal, deliveries };
    return {
      event: await certified(
        at,
        deliveries[0]!.view,
        deliveries[0]!.event,
        common,
      ),
      result: engine.result(next),
      secret: secret as unknown as Json,
    };
  }

  detail(secret: Json, seat: number): Json {
    const { deliveries } = secret as unknown as Private<V, E>;
    return deliveries[this.table.order.indexOf(seat)] as unknown as Json;
  }
  /** The dealer opens this seat's sealed move to nobody else, so only this seat can object. */
  private async isOwnMove(at: Position, action: Intent, event: E) {
    if (action?.seat !== this.table.me) return true;
    const saved = await this.table.storage.update<Openings>(
      this.names.openings + at.start,
    );
    const { sealed } = action.payload as { sealed: string };
    const own = saved?.revision === at.revision && saved.moves[sealed];
    return !!own && canonical(own) === canonical(event.action);
  }
  /** Whether the seat in the event is the one that this entry can stand for. */
  private isActor(at: Position, action: Intent, event: E): boolean {
    const { order, bots } = this.table;
    const removed = this.departure(at);
    const { actor, action: move } = event;
    if (removed !== null)
      return (
        !action &&
        actor === 0 &&
        move.type === 'remove-seat' &&
        move.seat === removed
      );
    if (ownUse.includes(move.type)) return false;
    if (action) return order[actor] === action.seat;
    return bots.includes(order[actor]!) && !peopleOnly.includes(move.type);
  }

  async check(at: Position, entry: Proposal, action: Intent, detail: Json) {
    try {
      const delivery = detail as unknown as Delivery<V, E>;
      const { view, event, digest } = delivery;
      const { order, me } = this.table;
      const { table, hand } = view;
      if (
        view.kind !== 'view' ||
        view.seat !== this.seat ||
        canonical(table.players) !== canonical(order.map(name)) ||
        !Array.isArray(hand) ||
        hand.length !== table.sizes[this.seat] ||
        new Set(hand).size !== hand.length ||
        order[table.turn] === undefined ||
        !this.isSound(view) ||
        (await this.digest(at, me, view, event)) !== digest ||
        (await certified(at, view, event, delivery.common)) !== entry.event
      )
        return false;
      if (!this.view)
        return (
          at.revision === 1 &&
          !action &&
          event === null &&
          entry.result === null &&
          this.isDeal(view)
        );
      if (
        !event ||
        event.kind !== 'view' ||
        !this.isActor(at, action, event) ||
        canonical(this.after(this.view, event)) !== canonical(view) ||
        !this.follows(this.view, event, this.departure(at)) ||
        !(await this.isOwnMove(at, action, event))
      )
        return false;
      const winners = table.end?.winners
        .map((i) => order[i]!)
        .sort((a, b) => a - b);
      return (
        canonical(entry.result) === canonical(winners ? { winners } : null)
      );
    } catch {
      return false;
    }
  }
  async apply(at: Position, _entry: Proposal, _action: Intent, secret: Json) {
    const { game, order, first, options, start, me } = this.table;
    let detail = secret;
    if (me === start.authority) {
      const { deal, entry } = secret as unknown as Private<V, E>;
      if (deal)
        this.dealer = await Engine.create(
          game,
          start.match,
          order,
          first,
          options,
          deal,
        );
      else await this.dealer!.apply(entry!);
      detail = this.detail(secret, me);
    }
    const { view, event } = detail as unknown as Delivery<V, E>;
    this.view = view;
    this.events = event ? [event as unknown as (typeof this.events)[0]] : [];
    this.revision = at.revision;
  }
}
