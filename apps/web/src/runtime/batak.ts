import { canonical } from '@masa/game-engine';
import {
  batak,
  cardCount,
  suitOf,
  legalCards,
  openSeat,
  partnerOf,
  type BatakOptions,
  type BatakView,
  type BatakViewEvent,
} from '@masa/game-batak';
import { Dealer } from './dealer';

const pack = Array.from({ length: cardCount }, (_, i) => i);

/** Could the remaining cards still be distributed among the other chairs?
 * The obligations in legalCards are all pairwise: one alternative in the hand
 * suffices to forbid a play (follow, raise, trump or avoid leading trump).
 * That excludes it from every later play by that person, too. */
export function possibleHands({ hand, seat, table }: BatakView) {
  const { played, sizes, trump } = table;
  // In pairs one hand lies open. Its own player has to find exactly the cards they hold.
  const shown = openSeat(table);
  const open = shown === seat ? [] : (table.open ?? []);
  if (
    shown !== null &&
    (table.open!.length !== sizes[shown] ||
      (shown === seat && canonical(table.open) !== canonical(hand)))
  )
    return false;
  const seen = new Set([...hand, ...open, ...played.map((p) => p.card)]);
  if (
    seen.size !== hand.length + open.length + played.length ||
    [...seen].some((c) => !pack.includes(c))
  )
    return false;
  if (!played.length) return true;
  const others = sizes
    .map((_, i) => i)
    .filter((i) => i !== seat && i !== shown);
  const hidden = pack.filter((c) => !seen.has(c));
  const exclusions = hidden.map(() => 0);
  let broken = false;
  for (const [i, { seat: actor, card }] of played.entries()) {
    if (others.includes(actor)) {
      const trick = played.slice(i - (i % 4), i);
      const allowed = (other: number) =>
        legalCards([card, other], trick, trump!, broken).includes(card);
      if (played.slice(i + 1).some((p) => p.seat === actor && !allowed(p.card)))
        return false;
      hidden.forEach((other, j) => {
        if (!allowed(other)) exclusions[j] = exclusions[j]! | (1 << actor);
      });
    }
    if (!broken) broken = suitOf(card) === trump;
  }
  // Hall's condition on the hands that nobody sees. Each subset must be able to fill all its places.
  for (let subset = 1; subset < 1 << others.length; subset++) {
    let mask = 0,
      places = 0;
    others.forEach((actor, i) => {
      if (subset & (1 << i)) {
        mask |= 1 << actor;
        places += sizes[actor]!;
      }
    });
    if (
      exclusions.filter((excluded) => (excluded & mask) !== mask).length <
      places
    )
      return false;
  }
  return true;
}

export class Batak extends Dealer<BatakView, BatakViewEvent> {
  protected readonly names = {
    view: 'batak-view',
    openings: 'batak-openings:',
  };
  protected isSound(view: BatakView) {
    return (
      view.table.sizes.length === 4 &&
      view.table.played.length <= cardCount &&
      possibleHands(view)
    );
  }
  protected isDeal({ table }: BatakView) {
    const fresh = batak.create(
      {
        players: table.players,
        first: this.table.first,
        options: this.table.options as BatakOptions,
      },
      pack,
    );
    return canonical(fresh.table) === canonical(table);
  }
  protected after(view: BatakView, event: BatakViewEvent) {
    return batak.reduceView(view, event, 0);
  }
  protected follows({ table, seat, hand }: BatakView, event: BatakViewEvent) {
    const { action, actor } = event;
    // Only our own hand is known. possibleHands checks all alternatives for the other seats, and
    // that a hand laid open can be the one that was dealt.
    const hands = table.players.map((_, i) =>
      i === seat
        ? hand
        : i === actor && action.type === 'play'
          ? [action.card]
          : i === partnerOf(actor) && action.type === 'trump'
            ? (event.table.open ?? [])
            : [],
    );
    const next = batak.decide(
      { kind: 'full', table, hands },
      action,
      { actor: table.players[actor]! },
      action.type === 'deal' ? pack : null,
    );
    return (
      next.ok &&
      next.value.actor === actor &&
      (event.hand !== null) === (next.value.opening !== null) &&
      canonical(next.value.table) === canonical(event.table)
    );
  }
}
