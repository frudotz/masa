import { canonical, hash } from '@masa/game-engine';
import type { Json } from '@masa/game-sdk';
import { colorCards } from '@masa/game-color-cards';
import type {
  CardAction,
  CardView,
  CardViewEvent,
} from '@masa/game-color-cards';
import type { Decision, Position } from '@masa/network';
import { eventDigest, sealAction } from '@masa/protocol';
import { Port } from './port';
import type { Intent, Proposal } from './port';
import { Engine, cardFacts, name, player, salt, sha, shuffle } from './rules';
import type { Action, Entry } from './rules';

type Delivery = { view: CardView; event: CardViewEvent | null; digest: string };
type Private = {
  deal: readonly number[] | null;
  entry: Entry | null;
  deliveries: readonly Delivery[];
  salt: string;
};

/** Only the dealer instantiates a full engine. The deal itself is certified revision one. */
export class Cards extends Port {
  private dealer: Engine | null = null;
  declare view: CardView | null;

  override async submit(at: Position, action: Action) {
    if (action.type === 'remove-seat') return null;
    const opening = { action, salt: salt() };
    return {
      payload: await sealAction(sha, at, action, opening.salt),
      opening,
    };
  }

  async decide(
    at: Position,
    action: Intent,
    opening?: Json,
  ): Promise<Decision | null> {
    const { order, first, start } = this.table;
    let entry: Entry | null = null;
    let deal: number[] | null = null;
    let engine = this.dealer;
    if (!engine) {
      if (action || at.revision !== 1) return null;
      deal = shuffle();
      engine = await Engine.create(
        'color-cards',
        start.match,
        order,
        first,
        deal,
      );
    } else {
      if (!action || !opening || !('table' in engine.state)) return null;
      const data = opening as { action: CardAction; salt: string };
      if (
        typeof data.salt !== 'string' ||
        !/^[0-9a-f]{64}$/.test(data.salt) ||
        !data.action ||
        data.action.type === 'remove-seat'
      )
        return null;
      const sealed = await sealAction(sha, at, data.action, data.salt);
      if (canonical(sealed) !== canonical(action.payload)) return null;
      const checked = colorCards.validate(engine.state, data.action, {
        actor: name(action.seat),
      });
      if (!checked.ok) return null;
      entry = await engine.prepare(
        action.seat,
        data.action,
        at.at,
        at.epoch,
        cardFacts(engine.state, checked.value),
      );
      if (!entry) return null;
    }
    const next = entry ? engine.next(entry) : engine.state;
    if (!('table' in next)) return null;
    const deliveries = await Promise.all(
      order.map(async (seat) => {
        const view = colorCards.project(next, player(seat));
        const event = entry
          ? (engine.rules.projectEvent(
              entry.event,
              player(seat),
            ) as CardViewEvent)
          : null;
        return {
          view,
          event,
          digest: await hash(sha, 'card-view', [
            at.start,
            at.revision,
            seat,
            view,
            event,
          ]),
        };
      }),
    );
    const secret: Private = { entry, deal, deliveries, salt: salt() };
    return {
      event: await eventDigest(
        sha,
        'hidden',
        at,
        entry?.event ?? deal,
        secret.salt,
      ),
      result: engine.result(next),
      secret,
    };
  }

  detail(secret: Json, seat: number): Json {
    return (secret as Private).deliveries[this.table.order.indexOf(seat)]!;
  }
  async check(at: Position, entry: Proposal, action: Intent, detail: Json) {
    try {
      const { view, event, digest } = detail as Delivery;
      const { order, me, first } = this.table;
      const { table, hand } = view;
      if (
        view.kind !== 'view' ||
        view.seat !== this.seat ||
        canonical(table.players) !== canonical(order.map(name)) ||
        !Array.isArray(hand) ||
        hand.length !== table.sizes[this.seat] ||
        new Set(hand).size !== hand.length ||
        !hand.every((id) => Number.isInteger(id) && id >= 0 && id < 108) ||
        hand.includes(table.top) ||
        !order.includes(order[table.turn]!) ||
        (await hash(sha, 'card-view', [
          at.start,
          at.revision,
          me,
          view,
          event,
        ])) !== digest
      )
        return false;
      if (!this.view)
        return (
          at.revision === 1 &&
          !action &&
          event === null &&
          entry.result === null &&
          hand.length === 7 &&
          table.turn === first &&
          !table.end
        );
      if (
        !action ||
        !event ||
        event.kind !== 'view' ||
        order[event.actor] !== action.seat ||
        event.action.type === 'remove-seat' ||
        (event.recipient !== this.seat && event.drawn.length !== 0) ||
        canonical(colorCards.reduceView(this.view, event, at.at)) !==
          canonical(view)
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
  async apply(_at: Position, _entry: Proposal, _action: Intent, secret: Json) {
    const { order, first, start, me } = this.table;
    let detail = secret;
    if (me === start.authority) {
      const { deal, entry } = secret as Private;
      if (deal)
        this.dealer = await Engine.create(
          'color-cards',
          start.match,
          order,
          first,
          deal,
        );
      else await this.dealer!.apply(entry!);
      detail = this.detail(secret, me);
    }
    const { view, event } = detail as Delivery;
    this.view = view;
    this.events = event ? [event] : [];
  }
}
