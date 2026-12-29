import { cards, strength, suitOf, suits } from './cards';
import type { Suit } from './cards';
import {
  beats,
  formOf,
  handSeat,
  legalActions,
  openSeat,
  partnerOf,
  tricksOf,
  winningPlay,
} from './game';
import type { BatakAction, BatakView } from './game';

/** What an unseen partner adds to a bid. Measured, see docs/rules/batak.md. */
const partnerTricks = 2;

function estimate(hand: readonly number[], fixed?: Suit) {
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
  const trumps = groups.find((g) => g.suit === fixed) ?? longest;
  const length = trumps.ranks.length;
  return {
    suit: trumps.suit,
    count:
      length === 13
        ? 13
        : honors + Math.max(fixed ? 0 : -3, length - 3) + length * 0.05,
  };
}

/** Pure decisions from the current projection, including public plays in this hand. */
export function chooseAction(view: BatakView): BatakAction | null {
  const { hand, seat, table } = view;
  const moves = legalActions(view);
  if (!moves.length || seat === null) return null;
  if (moves.length === 1) return moves[0]!;
  if (table.phase === 'bidding' || table.phase === 'trump') {
    if (table.declared) {
      const count = Math.floor(estimate(hand, 'spades').count);
      return { type: 'bid', bid: Math.min(13, Math.max(1, count)) };
    }
    const pairs = formOf(table) === 'pairs';
    const { suit, count: own } = estimate(hand);
    const count = own + (pairs ? partnerTricks : 0);
    // Outbidding the partner only makes the same contract dearer.
    if (pairs && table.phase === 'bidding' && table.bidder === partnerOf(seat))
      return { type: 'pass' };
    if (table.phase === 'trump') return { type: 'trump', suit };
    return (
      moves.find((m) => m.type === 'bid' && m.bid <= count) ?? { type: 'pass' }
    );
  }
  const trump = table.trump!;
  const { bidder, declared } = table;
  const pairs = formOf(table) === 'pairs';
  // The hand that is played from: with a contract in pairs it can be the partner's open one.
  const from = handSeat(table);
  const held = from === openSeat(table) ? table.open! : hand;
  const isFriend = (i: number) =>
    i === from || (pairs && i === partnerOf(from));
  const declaring = bidder === null || isFriend(bidder);
  const pending = declared
    ? table.tricks[seat]! < declared[seat]!
    : tricksOf(table, bidder!) < table.bid;
  const known = seat === bidder ? (table.open ?? []) : [];
  const seen = new Set([...hand, ...known, ...table.played.map((p) => p.card)]);
  const unseen = cards.filter((c) => !seen.has(c.id));
  const liveTrumps = unseen.some((c) => c.suit === trump);
  const winner = table.trick.length ? winningPlay(table.trick, trump) : null;
  const behind = table.players
    .map((_, i) => i)
    .filter((i) => !isFriend(i) && !table.trick.some((p) => p.seat === i));
  const higherThan = (card: number) =>
    unseen.filter(
      (c) => c.suit === suitOf(card) && strength(c.id) > strength(card),
    ).length;
  // The partner's trick needs no help once nobody can take it.
  const isOurs =
    !!winner &&
    winner.seat !== from &&
    isFriend(winner.seat) &&
    (!behind.length || !higherThan(winner.card));
  let best: BatakAction | null = null;
  let high = -Infinity;
  for (const move of moves) {
    if (move.type !== 'play') continue;
    const card = move.card;
    const suit = suitOf(card);
    const rank = strength(card);
    const isTrump = suit === trump;
    const wins = !isOurs && (!winner || beats(card, winner.card, trump));
    const higher = higherThan(card);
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
          bidder !== null &&
          !declaring &&
          pending &&
          table.voids[bidder]!.includes(suit) &&
          !table.voids[bidder]!.includes(trump) &&
          liveTrumps
        )
          score -= 25;
        if (held.filter((c) => suitOf(c) === suit).length === 1 && !isTrump)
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
