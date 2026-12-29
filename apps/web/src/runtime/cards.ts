import { canonical, hash } from '@masa/game-engine';
import type { Json } from '@masa/game-sdk';
import { cards, colorCards, needsShuffle } from '@masa/game-color-cards';
import type {
  CardAction,
  CardFacts,
  CardState,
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

/** Openings of the moves this seat signed for its newest revision. */
type Openings = {
  readonly revision: number;
  readonly moves: Readonly<Record<string, CardAction>>;
};
const openingsKey = (start: string) => 'card-openings:' + start;
const deck = cards.map(({ id }) => id);

/**
 * The part of the rules that a guest can check: what everybody sees has to follow from the move.
 * Hidden cards are replaced by cards that allow it, so the dealer is trusted for those only.
 */
function follows(
  view: CardView,
  event: CardViewEvent,
  removed: number | null,
): boolean {
  const { table, seat } = view;
  const { action, actor, recipient } = event;
  const player = table.players[actor];
  if (player === undefined || seat === null) return false;
  const drawn =
    recipient === null
      ? 0
      : event.table.sizes[recipient]! - table.sizes[recipient]!;
  if (!Number.isInteger(drawn) || drawn < 0 || drawn > 4) return false;
  const other = cards.find(
    ({ colour }) => colour !== null && colour !== table.colour,
  )!.id;
  const hands = table.sizes.map((size, i) => {
    if (i === seat) return view.hand;
    const hand = Array<number>(size).fill(other);
    if (i === actor && action.type === 'play' && size > 0)
      hand[size - 1] = action.card;
    return hand;
  });
  let state: CardState = {
    kind: 'full',
    table,
    hands,
    stock: Array<number>(drawn).fill(other),
    discard: [table.top],
  };
  let facts: CardFacts = removed === null ? null : { removed };
  if (needsShuffle(state, action)) {
    // The stock ran out during this move. The old top card is in the new one.
    if (drawn === 0) return false;
    state = { ...state, stock: state.stock.slice(1) };
    facts = deck;
  }
  const next = colorCards.decide(state, action, { actor: player }, facts);
  if (!next.ok) return false;
  const expected = next.value.table;
  const { end } = event.table;
  // Points, and who wins at the turn limit, depend on hidden hands.
  const isSameEnd =
    expected.end && end
      ? expected.end.reason === end.reason &&
        (end.reason === 'limit' ||
          canonical(expected.end.winners) === canonical(end.winners))
      : expected.end === end;
  return (
    isSameEnd &&
    next.value.recipient === recipient &&
    canonical({ ...expected, end: null }) ===
      canonical({ ...event.table, end: null })
  );
}

/** Only the dealer instantiates a full engine. The deal itself is certified revision one. */
export class Cards extends Port {
  private dealer: Engine | null = null;
  declare view: CardView | null;

  /** Only Match's verified, opened epochs can supply this fact. Drain them in grant order. */
  private departure(at: Position): number | null {
    if (!this.view || at.epoch === 1) return null;
    const { order, start } = this.table;
    for (const epoch of at.epochs) {
      if (!epoch.grant || epoch.authority !== start.authority) continue;
      const removed = order.findIndex(
        (seat, i) =>
          !epoch.members.includes(seat) &&
          this.view!.table.status[i] !== 'removed',
      );
      if (removed > 0 && !at.members.includes(order[removed]!)) return removed;
    }
    return null;
  }

  override async submit(at: Position, action: Action) {
    if (action.type === 'remove-seat') return null;
    const { storage } = this.table;
    let move = action as CardAction;
    if (move.type === 'play' && move.announce === false) {
      // The rules leave it out of the event.
      const { announce, ...rest } = move;
      void announce;
      move = rest;
    }
    const opening = { action: move, salt: salt() };
    const payload = await sealAction(sha, at, move, opening.salt);
    // Before the signature, and apart from the pending move: a refused one is still signed.
    await storage.update<Openings>(openingsKey(at.start), (old) => ({
      revision: at.revision,
      moves: {
        ...(old?.revision === at.revision ? old.moves : {}),
        [payload.sealed]: move,
      },
    }));
    return { payload, opening };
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
    const removed = this.departure(at);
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
    } else if (removed !== null) {
      if (action || opening !== undefined) return null;
      entry = await engine.prepare(
        start.authority,
        { type: 'remove-seat', seat: removed },
        at.at,
        at.epoch,
        { removed },
      );
      if (!entry) return null;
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
      // Unlike the signed payload, the opening may hold values that have no canonical form.
      const sealed = await sealAction(sha, at, data.action, data.salt).catch(
        () => null,
      );
      if (!sealed || canonical(sealed) !== canonical(action.payload))
        return null;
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
  /** The dealer opens this seat's sealed move to nobody else, so only this seat can object. */
  private async isOwnMove(at: Position, action: Intent, event: CardViewEvent) {
    if (action?.seat !== this.table.me) return true;
    const saved = await this.table.storage.update<Openings>(
      openingsKey(at.start),
    );
    const { sealed } = action.payload as { sealed: string };
    const own = saved?.revision === at.revision && saved.moves[sealed];
    return !!own && canonical(own) === canonical(event.action);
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
          cards[table.top]?.colour === table.colour &&
          canonical(table) ===
            canonical({
              ...colorCards.create({ players: table.players, first }, deck)
                .table,
              top: table.top,
              colour: table.colour,
            })
        );
      if (!event || event.kind !== 'view') return false;
      const removed = this.departure(at);
      if (removed !== null) {
        if (
          action ||
          event.actor !== 0 ||
          event.action.type !== 'remove-seat' ||
          event.action.seat !== removed
        )
          return false;
      } else if (
        !action ||
        order[event.actor] !== action.seat ||
        event.action.type === 'remove-seat'
      )
        return false;
      if (
        (event.recipient !== this.seat && event.drawn.length !== 0) ||
        canonical(colorCards.reduceView(this.view, event, at.at)) !==
          canonical(view) ||
        !follows(this.view, event, removed) ||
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
    this.revision = at.revision;
  }
}
