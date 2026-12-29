import { cards, strength, suitOf, suits } from './cards';

import { beats, legalActions, winningPlay } from './game';
import type { BatakAction, BatakView } from './game';

function estimate(hand: readonly number[]) {
  const groups = suits.map((suit) => ({
    suit,
    ranks: hand.filter((c) => suitOf(c) === suit).map(strength),
  }));
  let honors = 0;
  for (const { ranks } of groups) {
    if (ranks.includes(14)) honors++;
    if (ranks.length >= 2 && ranks.includes(13)) honors += 0.65;
    if (ranks.length >= 3 && ranks.includes(12)) honors += 0.3;
  }
  const longest = groups.reduce((best, g) =>
    g.ranks.length > best.ranks.length ? g : best,
  );
  const length = longest.ranks.length;
  return {
    suit: longest.suit,
    count: length === 13 ? 13 : honors + length - 3 + length * 0.05,
  };
}

/** Pure decisions from the current projection, including public plays in this hand. */
export function chooseAction(view: BatakView): BatakAction | null {
  const { hand, seat, table } = view;
  const moves = legalActions(view);
  if (!moves.length || seat === null) return null;
  if (moves.length === 1) return moves[0]!;
  if (table.phase === 'bidding' || table.phase === 'trump') {
    const { suit, count } = estimate(hand);
    if (table.phase === 'trump') return { type: 'trump', suit };
    return (
      moves.find((m) => m.type === 'bid' && m.bid <= count) ?? { type: 'pass' }
    );
  }
  const trump = table.trump!;
  const bidder = table.bidder!;
  const declaring = bidder === seat;
  const pending = table.tricks[bidder]! < table.bid;
  const seen = new Set([...hand, ...table.played.map((p) => p.card)]);
  const unseen = cards.filter((c) => !seen.has(c.id));
  const liveTrumps = unseen.some((c) => c.suit === trump);
  const winner = table.trick.length ? winningPlay(table.trick, trump) : null;
  const behind = table.players
    .map((_, i) => i)
    .filter((i) => i !== seat && !table.trick.some((p) => p.seat === i));
  let best: BatakAction | null = null;
  let high = -Infinity;
  for (const move of moves) {
    if (move.type !== 'play') continue;
    const card = move.card;
    const suit = suitOf(card);
    const rank = strength(card);
    const isTrump = suit === trump;
    const wins = !winner || beats(card, winner.card, trump);
    const higher = unseen.filter(
      (c) => c.suit === suit && strength(c.id) > rank,
    ).length;
    const ruff =
      !isTrump &&
      liveTrumps &&
      behind.some(
        (i) =>
          table.voids[i]!.includes(suit) && !table.voids[i]!.includes(trump),
      );
    // Take secure tricks cheaply. Spend more to stop a live contract.
    let score = -rank - (isTrump ? 15 : 0);
    if (wins) {
      const urgent = pending && (declaring || winner?.seat === bidder);
      score += 40;
      if (behind.length && !ruff)
        score +=
          (higher === 0 ? 30 : Math.max(0, 10 - higher * 3)) *
          (urgent ? 1.5 : 1);
      if (ruff) score -= 25;
      if (!winner) {
        if (isTrump && liveTrumps && declaring && pending) score += 25;
        if (
          !declaring &&
          pending &&
          table.voids[bidder]!.includes(suit) &&
          !table.voids[bidder]!.includes(trump) &&
          liveTrumps
        )
          score -= 25;
        if (hand.filter((c) => suitOf(c) === suit).length === 1 && !isTrump)
          score += 5;
      }
    }
    if (score > high) {
      best = move;
      high = score;
    }
  }
  return best;
}
