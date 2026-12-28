import { cards, points } from './cards';
import { legalActions } from './game';
import type { CardView, CardAction } from './game';

export function chooseAction(view: CardView): CardAction | null {
  let best: CardAction | null = null;
  let high = -Infinity;
  for (const action of legalActions(view)) {
    if (action.type === 'catch') return action;
    if (action.type !== 'play') return best ?? action;
    const { colour, rank } = cards[action.card]!;
    const support = view.hand.filter(
      (id) =>
        id !== action.card && cards[id]!.colour === (colour ?? action.colour),
    ).length;
    const score =
      4 * support +
      (rank === 'wild' ? -5 : rank === 'draw-four' ? 0 : points([action.card]));
    if (score > high) {
      high = score;
      best = action;
    }
  }
  return best;
}
