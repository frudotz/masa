import type { GameModule } from '@masa/game-sdk';
import { intent, validateRoster } from './toy-common';

export type CardId = number;
export const cardIds: readonly CardId[] = Object.freeze(
  Array.from({ length: 18 }, (_, index) => index + 1),
);
const handLimit = 3;
const finish = 40;

export type DrawConfig = { readonly players: readonly string[] };
export type DrawAction =
  { readonly type: 'draw' } | { readonly type: 'play'; readonly card: CardId };
type Play = {
  readonly type: 'played';
  readonly actor: string;
  readonly card: CardId;
};
export type DrawEvent =
  | {
      readonly type: 'drawn';
      readonly actor: string;
      readonly card: CardId;
      readonly replenished: readonly CardId[] | null;
    }
  | Play;
export type DrawViewEvent =
  | {
      readonly type: 'drawn';
      readonly actor: string;
      readonly card: CardId | null;
      readonly recycled: boolean;
    }
  | Play;

type DrawBoard = {
  readonly players: readonly string[];
  readonly turn: number;
  readonly scores: readonly number[];
  readonly winner: string | null;
  readonly discard: readonly CardId[];
};

export type DrawState = DrawBoard & {
  readonly kind: 'full';
  readonly pile: readonly CardId[];
  readonly hands: readonly (readonly CardId[])[];
};

export type DrawView = DrawBoard & {
  readonly kind: 'view';
  readonly viewerSeat: number | null;
  readonly hand: readonly CardId[] | null;
  readonly counts: readonly number[];
  readonly pileCount: number;
};

function isCard(value: unknown): value is CardId {
  return typeof value === 'number' && cardIds.includes(value);
}

function isPermutation(
  value: unknown,
  inventory: readonly CardId[],
): value is readonly CardId[] {
  return (
    Array.isArray(value) &&
    value.length === inventory.length &&
    new Set(value).size === inventory.length &&
    [...value].every(
      (card: unknown) => isCard(card) && inventory.includes(card),
    )
  );
}

function replace<T>(
  items: readonly T[],
  index: number,
  value: T,
): readonly T[] {
  return items.map((item, seat) => (seat === index ? value : item));
}

function nextBoard(
  board: DrawBoard,
  event: Play | { readonly type: 'drawn'; readonly recycled: boolean },
): DrawBoard {
  const turn = (board.turn + 1) % board.players.length;
  if (event.type === 'drawn') {
    return {
      players: board.players,
      turn,
      scores: board.scores,
      winner: board.winner,
      discard: event.recycled ? [] : board.discard,
    };
  }
  const score = board.scores[board.turn]! + (event.card % 2 === 0 ? 2 : 1);
  return {
    players: board.players,
    turn,
    scores: replace(board.scores, board.turn, score),
    winner: score >= finish ? event.actor : null,
    discard: [...board.discard, event.card],
  };
}

function checkTurn(board: DrawBoard, actor: string): void {
  if (board.winner !== null || actor !== board.players[board.turn])
    throw new Error('Invalid draw turn');
}

function reduce(state: DrawState, event: DrawEvent): DrawState {
  checkTurn(state, event.actor);
  const current = state.hands[state.turn]!;
  if (event.type === 'played') {
    if (!current.includes(event.card)) throw new Error('Invalid played card');
    return {
      ...nextBoard(state, event),
      kind: 'full',
      pile: state.pile,
      hands: replace(
        state.hands,
        state.turn,
        current.filter((card) => card !== event.card),
      ),
    };
  }
  const recycled = event.replenished !== null;
  if (
    recycled &&
    (state.pile.length !== 0 ||
      !isPermutation(event.replenished, state.discard))
  ) {
    throw new Error('Invalid recycle inventory');
  }
  const pile = event.replenished ?? state.pile;
  if (
    current.length >= handLimit ||
    !isCard(event.card) ||
    pile[0] !== event.card
  )
    throw new Error('Invalid drawn card');
  return {
    ...nextBoard(state, { type: 'drawn', recycled }),
    kind: 'full',
    pile: pile.slice(1),
    hands: replace(state.hands, state.turn, [...current, event.card]),
  };
}

function reduceView(view: DrawView, event: DrawViewEvent): DrawView {
  checkTurn(view, event.actor);
  const ownTurn = view.viewerSeat === view.turn;
  const count = view.counts[view.turn]!;
  if (event.type === 'played') {
    if (
      !isCard(event.card) ||
      count === 0 ||
      (ownTurn && !view.hand?.includes(event.card))
    ) {
      throw new Error('Invalid projected play');
    }
    return {
      ...view,
      ...nextBoard(view, event),
      counts: replace(view.counts, view.turn, count - 1),
      hand: ownTurn
        ? view.hand!.filter((card) => card !== event.card)
        : view.hand,
    };
  }
  const pileCount = event.recycled ? view.discard.length : view.pileCount;
  if (
    count >= handLimit ||
    pileCount === 0 ||
    event.recycled !== (view.pileCount === 0) ||
    (ownTurn ? !isCard(event.card) : event.card !== null)
  ) {
    throw new Error('Invalid projected draw');
  }
  return {
    ...view,
    ...nextBoard(view, event),
    counts: replace(view.counts, view.turn, count + 1),
    hand: ownTurn ? [...view.hand!, event.card!] : view.hand,
    pileCount: pileCount - 1,
  };
}

export const toyDraw: GameModule<
  DrawState,
  DrawAction,
  DrawEvent,
  DrawView,
  DrawViewEvent,
  DrawConfig,
  readonly CardId[]
> = {
  manifest: { id: 'toy-draw', version: 1, information: 'hidden' },

  create(config, facts) {
    validateRoster(config.players, 6);
    if (!isPermutation(facts, cardIds)) throw new Error('Invalid initial deck');
    return {
      kind: 'full',
      players: [...config.players],
      turn: 0,
      scores: config.players.map(() => 0),
      winner: null,
      discard: [],
      pile: [...facts],
      hands: config.players.map(() => []),
    };
  },

  hasPlayer: (state, actor) => state.players.includes(actor),

  validate(state, input, { actor }) {
    const action = intent(input);
    const fields = Object.keys(action).length;
    if (state.winner !== null) return { ok: false, code: 'match-ended' };
    if (state.players[state.turn] !== actor)
      return { ok: false, code: 'not-your-turn' };
    const hand = state.hands[state.turn]!;
    if (action.type === 'draw' && fields === 1) {
      if (
        hand.length >= handLimit ||
        state.pile.length + state.discard.length === 0
      ) {
        return { ok: false, code: 'illegal-action' };
      }
      return { ok: true, value: { type: 'draw' } };
    }
    if (action.type === 'play' && fields === 2 && isCard(action.card)) {
      if (!hand.includes(action.card))
        return { ok: false, code: 'illegal-action' };
      return { ok: true, value: { type: 'play', card: action.card } };
    }
    return { ok: false, code: 'invalid-action' };
  },

  decide(state, action, { actor }, facts) {
    if (action.type === 'play') {
      if (facts !== null) return { ok: false, code: 'invalid-facts' };
      return { ok: true, value: { type: 'played', actor, card: action.card } };
    }
    if (state.pile.length > 0 && facts === null) {
      return {
        ok: true,
        value: {
          type: 'drawn',
          actor,
          card: state.pile[0]!,
          replenished: null,
        },
      };
    }
    if (
      state.pile.length === 0 &&
      isPermutation(facts, state.discard) &&
      facts.length > 0
    ) {
      return {
        ok: true,
        value: {
          type: 'drawn',
          actor,
          card: facts[0]!,
          replenished: [...facts],
        },
      };
    }
    return { ok: false, code: 'invalid-facts' };
  },

  reduce,

  project(state, viewer) {
    const seat =
      viewer.kind === 'player' ? state.players.indexOf(viewer.playerId) : -1;
    return {
      kind: 'view',
      players: state.players,
      turn: state.turn,
      scores: state.scores,
      winner: state.winner,
      discard: state.discard,
      viewerSeat: seat === -1 ? null : seat,
      hand: state.hands[seat] ?? null,
      counts: state.hands.map((hand) => hand.length),
      pileCount: state.pile.length,
    };
  },

  projectEvent(event, viewer) {
    if (event.type === 'played')
      return { type: 'played', actor: event.actor, card: event.card };
    return {
      type: 'drawn',
      actor: event.actor,
      card:
        viewer.kind === 'player' && viewer.playerId === event.actor
          ? event.card
          : null,
      recycled: event.replenished !== null,
    };
  },

  reduceView,
  result: (state) =>
    state.winner === null ? null : { winners: [state.winner] },
};
