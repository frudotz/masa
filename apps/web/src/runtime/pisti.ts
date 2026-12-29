import { canonical } from '@masa/game-engine';
import {
  cardCount,
  faceUpPiles,
  isJack,
  pisti,
  sideOf,
} from '@masa/game-pisti';
import type {
  PistiOptions,
  PistiState,
  PistiView,
  PistiViewEvent,
} from '@masa/game-pisti';
import { Dealer } from './dealer';

type Table = PistiView['table'];

const order = Array.from({ length: cardCount }, (_, card) => card);
/** Stands for a card that this guest has not seen. No rule asks what it is. */
const unknown = -1;

/** Everything this guest has seen in this hand, wherever it lies now. */
const seen = ({ hand, known, table }: PistiView) => [
  ...hand,
  ...known,
  ...table.faceUp,
];

/** The three cards that were dealt under the turned one, as far as this guest may know them. */
function centreOf(view: PistiView, { revealed, table }: PistiViewEvent) {
  if (view.known.length) return view.known;
  if (revealed.length) return revealed;
  const { result } = table;
  // At the end the heaps are open, and every other card was played face up.
  if (result)
    return [...result.captured.flat(), ...result.leftover].filter(
      (card) => !table.faceUp.includes(card),
    );
  return [unknown, unknown, unknown];
}

/** What the rules make of this move, whatever lies hidden. */
function expected(view: PistiView, event: PistiViewEvent) {
  const { table, seat } = view;
  const { action, actor } = event;
  const centre = centreOf(view, event);
  if (centre.length !== 3) return null;
  // Nobody else can play a card that this guest holds or has seen.
  if (
    action.type === 'play' &&
    actor !== seat &&
    seen(view).includes(action.card)
  )
    return null;
  const hands = table.sizes.map((size, i) => {
    if (i === seat) return view.hand;
    const hand = Array<number>(size).fill(unknown);
    if (i === actor && action.type === 'play' && size > 0)
      hand[0] = action.card;
    return hand;
  });
  const open = faceUpPiles(table);
  const state: PistiState = {
    kind: 'full',
    table,
    hands,
    stock: Array<number>(table.stock).fill(unknown),
    pile: open.centre === null ? [...centre, ...open.pile] : open.pile,
    centreHidden: open.centre === null ? centre : [],
    captured: open.captured.map((cards, side) =>
      side === open.centre ? [...centre, ...cards] : cards,
    ),
    left: [],
    firstCaptor: open.centre,
    revealedCentre: open.centre === null ? [] : centre,
  };
  const next = pisti.decide(
    state,
    action,
    { actor: table.players[actor]! },
    action.type === 'deal' ? order : null,
  );
  return next.ok ? next.value : null;
}

/** A new hand as the rules begin it. Which card was turned is the dealer's word. */
function isOpening(fresh: Table, table: Table) {
  const { pileTop } = table;
  return (
    pileTop !== null &&
    !isJack(pileTop) &&
    canonical({ ...fresh, pileTop, faceUp: [pileTop] }) === canonical(table)
  );
}

/** Pişti with a dealer, who also plays a bot in the empty chair. */
export class Pisti extends Dealer<PistiView, PistiViewEvent> {
  protected readonly names = {
    view: 'pisti-view',
    openings: 'pisti-openings:',
  };

  /** Every card is one of the pack and lies in one place only. */
  protected isSound(view: PistiView) {
    const { known, table } = view;
    const cards = [seen(view)];
    const { result } = table;
    if (result) {
      // The whole pack has been played, and lies open.
      const all = [...result.captured.flat(), ...result.leftover];
      if (all.length !== cardCount) return false;
      cards.push(all);
    }
    return (
      (known.length === 0 || known.length === 3) &&
      cards.every(
        (list) =>
          new Set(list).size === list.length &&
          list.every(
            (card) => Number.isInteger(card) && card >= 0 && card < cardCount,
          ),
      )
    );
  }
  protected isDeal({ known, table }: PistiView) {
    const { first } = this.table;
    const options = this.table.options as PistiOptions;
    const { players } = table;
    return (
      known.length === 0 &&
      isOpening(pisti.create({ players, first, options }, order).table, table)
    );
  }
  protected after(view: PistiView, event: PistiViewEvent) {
    return pisti.reduceView(view, event, 0);
  }
  protected follows(view: PistiView, event: PistiViewEvent) {
    const { action, actor, table, hand } = event;
    const next = expected(view, event);
    if (!next) return false;
    const own = view.seat !== null && sideOf(view.seat) === sideOf(actor);
    const told = own ? next : { captured: [], revealed: [] };
    return (
      event.pisti === next.pisti &&
      canonical(event.captured) === canonical(told.captured) &&
      canonical(event.revealed) === canonical(told.revealed) &&
      (hand !== null) === (next.batch !== null || next.opening !== null) &&
      (action.type === 'deal'
        ? isOpening(next.table, table)
        : canonical(next.table) === canonical(table))
    );
  }
}
