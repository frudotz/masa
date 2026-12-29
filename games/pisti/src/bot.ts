import { cardPoints, isJack, rankOf } from './cards';
import { legalActions, sideOf } from './game';
import type { PistiAction, PistiView } from './game';

/** Cards of each rank this player has not seen (index 1..13). */
function unseenRanks(view: PistiView): { unseen: number[]; unknown: number } {
  const seen = new Array<number>(14).fill(0);
  const all = new Set<number>();
  for (const card of [...view.hand, ...view.table.faceUp, ...view.known]) {
    if (all.has(card)) continue;
    all.add(card);
    seen[rankOf(card)]!++;
  }
  const unseen = seen.map((count) => Math.max(0, 4 - count));
  return { unseen, unknown: 52 - all.size };
}

/**
 * Rough chance the next player holds at least one unseen card of `rank`.
 * Only the next player can turn a dump into a capture on the very next play, and that is always
 * an opponent: a partner sits opposite and finds another card on top.
 */
function nextHolds(
  view: PistiView,
  rank: number,
  unseen: number[],
  unknown: number,
): number {
  const { table, seat } = view;
  if (seat === null || unknown <= 0) return 0;
  const next = (seat + 1) % table.players.length;
  const size = table.sizes[next]!;
  if (size === 0) return 0;
  return Math.min(1, (unseen[rank]! * size) / unknown);
}

function pileValue(view: PistiView): number {
  const { table } = view;
  if (table.pileSize === 0 || table.pileTop === null) return 0;
  // The top card is known; cards under it average the deck's point density.
  return cardPoints(table.pileTop) + (table.pileSize - 1) * (13 / 52);
}

/** Decides from the player's own view alone. No memory between calls. */
export function chooseAction(view: PistiView): PistiAction | null {
  const { table, hand, seat } = view;
  if (seat === null || table.end) return null;
  if (table.phase === 'over') return { type: 'deal' };
  if (!hand.length) return null;
  const { unseen, unknown } = unseenRanks(view);
  const pilePoints = pileValue(view);
  const cardsToPlay =
    table.stock === 0 &&
    table.sizes.every((size, i) => i === seat || size === 0)
      ? hand.length === 1
      : false;
  let best: PistiAction | null = null;
  let high = -Infinity;
  for (const action of legalActions(view)) {
    if (action.type !== 'play') return action;
    const card = action.card;
    const rank = rankOf(card);
    const jack = isJack(card);
    const top = table.pileTop;
    const captures =
      table.pileSize > 0 && top !== null && (jack || rank === rankOf(top));
    let score: number;
    if (captures) {
      let bonus = 0;
      if (table.pileSize === 1) {
        if (jack && rankOf(top) === 11) bonus = 20;
        else if (!jack) bonus = 10;
      }
      score =
        bonus + pilePoints + cardPoints(card) + (table.pileSize + 1) * 0.7 + 1;
      // A jack spent on a small pile is a jack unavailable later.
      if (jack)
        score -=
          table.pileSize <= 1 && bonus < 20 ? 5 : table.pileSize === 2 ? 2 : 0;
    } else if (cardsToPlay) {
      // Last card of the hand: nobody can answer it.
      score = -cardPoints(card) * 0.1;
    } else {
      score = 0;
      const exposed =
        pilePoints + cardPoints(card) + (table.pileSize + 1) * 0.7;
      // The next player matching this rank takes the whole pile.
      const matchRisk = nextHolds(view, rank, unseen, unknown);
      score -= matchRisk * exposed * 1.5;
      // A pişti is the expensive case: we leave a single card standing.
      if (table.pileSize === 0) score -= matchRisk * 10;
      // Any jack the next player holds also takes what we expose.
      const jackRisk = nextHolds(view, 11, unseen, unknown);
      score -= jackRisk * exposed * 0.8;
      if (jack && table.pileSize === 0) score -= jackRisk * 20;
      // Point cards are worth keeping while what we play can be taken.
      score -= cardPoints(card) * (0.4 + matchRisk);
      // A rank whose other copies are all seen cannot be matched.
      if (unseen[rank] === 0 && !jack) score += 4;
      // What nobody takes any more goes to the side that captured last.
      if (table.stock === 0 && table.lastCaptor !== null)
        score +=
          cardPoints(card) *
          (1 - Math.min(1, matchRisk + jackRisk)) *
          (table.lastCaptor === sideOf(seat) ? 1 : -1);
      // A jack on an empty pile only waits to be taken; keep it for a capture.
      if (jack && table.pileSize === 0) score -= 8;
    }
    if (score > high) {
      high = score;
      best = action;
    }
  }
  return best;
}
