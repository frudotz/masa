import { canonical } from '@masa/game-engine';
import { faceCount, isFalseJoker, okey, tileCount } from '@masa/game-okey';
import type {
  OkeyAction,
  OkeyOptions,
  OkeyState,
  OkeyView,
  OkeyViewEvent,
} from '@masa/game-okey';
import { Dealer } from './dealer';

const order = Array.from({ length: tileCount }, (_, tile) => tile);

/** The tiles that a move says its player holds. */
function claimed(action: OkeyAction, indicator: number): number[] {
  if (action.type === 'finish') return [...action.sets.flat(), action.tile];
  if (action.type === 'discard') return [action.tile];
  // Whoever shows the indicator holds its other copy.
  if (action.type === 'show')
    return [(indicator + faceCount) % (2 * faceCount)];
  return [];
}
/** The hand of the seat that moves, as far as the move itself tells it. */
function handFor(size: number, action: OkeyAction, indicator: number) {
  const known = claimed(action, indicator);
  if (action.type === 'finish') return known;
  const hand = Array<number>(size).fill(tileCount - 1);
  hand.splice(0, known.length, ...known);
  return hand;
}

/** The public table that the rules make of this move, whatever lies hidden. */
function expected(view: OkeyView, { action, actor }: OkeyViewEvent) {
  const { table, seat } = view;
  const seen = [...view.hand, table.indicator, ...table.discards.flat()];
  // Nobody else can hold a tile that this player sees elsewhere.
  if (
    actor !== seat &&
    claimed(action, table.indicator).some((tile) => seen.includes(tile))
  )
    return null;
  const hands = table.sizes.map((size, i) => {
    if (i === seat) return view.hand;
    if (i !== actor) return [];
    return handFor(size, action, table.indicator).sort((a, b) => a - b);
  });
  if (action.type === 'finish' && hands[actor]!.length !== table.sizes[actor])
    return null;
  const state: OkeyState = {
    kind: 'full',
    table,
    hands,
    stock: [tileCount - 1],
  };
  const next = okey.decide(
    state,
    action,
    { actor: table.players[actor]! },
    action.type === 'deal' ? order : null,
  );
  return next.ok ? next.value.table : null;
}

/** Okey with a dealer, who also plays the bots in the empty chairs. */
export class Tiles extends Dealer<OkeyView, OkeyViewEvent> {
  protected readonly names = {
    view: 'okey-view',
    openings: 'okey-openings:',
  };

  /** Every tile lies in one place only. */
  protected isSound({ table, hand }: OkeyView) {
    const seen = [...hand, table.indicator, ...table.discards.flat()];
    const { result } = table;
    // The winner may be this player, whose tiles are then on the table already.
    if (result && result.winner !== this.seat) seen.push(...result.sets.flat());
    return (
      !isFalseJoker(table.indicator) &&
      new Set(seen).size === seen.length &&
      seen.every(
        (tile) => Number.isInteger(tile) && tile >= 0 && tile < tileCount,
      )
    );
  }
  protected isDeal({ table }: OkeyView) {
    const { first } = this.table;
    const options = this.table.options as OkeyOptions;
    const { players } = table;
    const fresh = okey.create({ players, first, options }, order).table;
    return (
      canonical(table) === canonical({ ...fresh, indicator: table.indicator })
    );
  }
  protected after(view: OkeyView, event: OkeyViewEvent) {
    return okey.reduceView(view, event, 0);
  }
  protected follows(view: OkeyView, event: OkeyViewEvent) {
    const options = this.table.options as OkeyOptions;
    const { action, actor, drawn, hand, table } = event;
    const dealt = action.type === 'deal';
    const from = view.table.discards[(actor + 3) % 4]?.at(-1);
    const isDrawn =
      action.type === 'take'
        ? drawn === from
        : (drawn !== null) === (action.type === 'draw' && actor === this.seat);
    const next = expected(
      { ...view, table: { ...view.table, options } },
      event,
    );
    return (
      next !== null &&
      isDrawn &&
      (hand !== null) === dealt &&
      canonical(dealt ? { ...next, indicator: table.indicator } : next) ===
        canonical(table)
    );
  }
}
