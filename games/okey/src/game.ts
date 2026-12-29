import { readOptions } from '@masa/game-sdk';
import type { GameModule, Outcome, Viewer } from '@masa/game-sdk';
import { isWinningLayout, solvePairs, solveSets } from './sets';
import {
  colourOf,
  faceCount,
  isFalseJoker,
  isOkey,
  isOrder,
  okeyFace,
  tileCount,
} from './tiles';
import { defaultOptions, okeyOptions } from './options';
import type { OkeyOptions } from './options';

export const seats = 4;
/** Completed turns after which a hand ends without a winner. */
export const turnLimit = 500;
/** Hands after which the match ends on the current score. */
export const handLimit = 100;

export type OkeyConfig = {
  /** In turn order: each seat discards to the next one. */
  readonly players: readonly string[];
  /** The seat that gets fifteen tiles in the first hand. */
  readonly first?: number;
  /** The house rules. */
  readonly options?: OkeyOptions;
  /** Another number than the rules offer, for short matches in tests. */
  readonly points?: number;
};
export type OkeyAction =
  | { readonly type: 'draw' | 'take' | 'pass' | 'show' | 'deal' | 'resign' }
  | { readonly type: 'discard'; readonly tile: number }
  | {
      readonly type: 'finish';
      readonly tile: number;
      /** The other fourteen tiles, laid out as sets or as seven pairs. */
      readonly sets: readonly (readonly number[])[];
    };
type HandResult = {
  readonly reason: 'finish' | 'exhausted' | 'limit';
  readonly winner: number | null;
  readonly pairs: boolean;
  /** Finished by discarding the okey. */
  readonly okey: boolean;
  readonly sets: readonly (readonly number[])[];
  /** Taken from each of the other players. */
  readonly points: number;
};
type End = {
  readonly reason: 'score' | 'hand-limit' | 'resignation';
  readonly winners: readonly number[];
};
export type Table = {
  readonly options?: OkeyOptions;
  readonly players: readonly string[];
  /** Counts from 1. */
  readonly hand: number;
  readonly first: number;
  readonly phase: 'draw' | 'discard' | 'over';
  readonly turn: number;
  readonly turns: number;
  readonly indicator: number;
  /** Tiles left to draw. */
  readonly stock: number;
  readonly sizes: readonly number[];
  /** By the seat that threw them, oldest first. */
  readonly discards: readonly (readonly number[])[];
  /** Tiles each seat took from its neighbour in this hand. */
  readonly taken: readonly (readonly number[])[];
  readonly scores: readonly number[];
  /** The seat that showed the indicator in this hand. */
  readonly shown: number | null;
  readonly result: HandResult | null;
  readonly end: End | null;
};
export type OkeyState = {
  readonly kind: 'full';
  readonly table: Table;
  readonly hands: readonly (readonly number[])[];
  /** Drawn from the front. */
  readonly stock: readonly number[];
};
export type OkeyView = {
  readonly kind: 'view';
  readonly table: Table;
  readonly seat: number | null;
  readonly hand: readonly number[];
};
type Change = {
  readonly table: Table;
  readonly actor: number;
  readonly action: OkeyAction;
};
export type OkeyEvent = Change & {
  readonly kind: 'full';
  /** The tile the actor received. */
  readonly drawn: number | null;
  readonly deal: Pick<OkeyState, 'hands' | 'stock'> | null;
};
export type OkeyViewEvent = Change & {
  readonly kind: 'view';
  readonly drawn: number | null;
  /** The viewer's new hand after a deal. */
  readonly hand: readonly number[] | null;
};

const left = (seat: number) => (seat + seats - 1) % seats;
const sorted = (hand: readonly number[]) => [...hand].sort((a, b) => a - b);

function deal(order: readonly number[], first: number) {
  let at = 0;
  const hands = Array.from({ length: seats }, (_, seat) => {
    const size = seat === first ? 15 : 14;
    return sorted(order.slice(at, (at += size)));
  });
  const rest = order.slice(at);
  // A false joker cannot be the indicator: the next numbered tile is turned.
  const index = rest.findIndex((tile) => !isFalseJoker(tile));
  return {
    hands,
    indicator: rest[index]!,
    stock: rest.filter((_, i) => i !== index),
  };
}

function opening(order: readonly number[], first: number) {
  const { hands, indicator, stock } = deal(order, first);
  return {
    hands,
    stock,
    table: {
      first,
      phase: 'discard' as const,
      turn: first,
      turns: 0,
      indicator,
      stock: stock.length,
      sizes: hands.map((hand) => hand.length),
      discards: hands.map(() => []),
      taken: hands.map(() => []),
      shown: null,
      result: null,
    },
  };
}

function audience(table: Table, viewer: Viewer): number | null {
  if (viewer.kind === 'spectator') return null;
  const seat = table.players.indexOf(viewer.playerId);
  return seat < 0 ? null : seat;
}

function project(state: OkeyState, viewer: Viewer): OkeyView {
  const seat = audience(state.table, viewer);
  return {
    kind: 'view',
    table: state.table,
    seat,
    hand: seat === null ? [] : state.hands[seat]!,
  };
}

function canShow({ table, hand, seat }: OkeyView): boolean {
  return (
    seat === table.turn &&
    table.shown === null &&
    // Only in one's first turn, before receiving a tile.
    table.turns < seats &&
    (table.phase === 'draw' || (table.phase === 'discard' && !table.turns)) &&
    hand.some(
      (tile) =>
        !isFalseJoker(tile) && tile % faceCount === table.indicator % faceCount,
    )
  );
}

/** A winning layout of the hand without `tile`. Seven pairs score higher. */
export function layoutFor(
  hand: readonly number[],
  tile: number,
  indicator: number,
): number[][] | null {
  const rest = hand.filter((other) => other !== tile);
  const okey = okeyFace(indicator);
  return solvePairs(rest, okey) ?? solveSets(rest, okey);
}

/** Every decision of the player to move, without resigning. */
export function legalActions(view: OkeyView): OkeyAction[] {
  const { seat, table, hand } = view;
  if (seat === null || table.end) return [];
  if (table.phase === 'over') return [{ type: 'deal' }];
  if (seat !== table.turn) return [];
  const actions: OkeyAction[] = canShow(view) ? [{ type: 'show' }] : [];
  if (table.phase === 'draw') {
    actions.push({ type: table.stock ? 'draw' : 'pass' });
    if (table.discards[left(seat)]!.length) actions.push({ type: 'take' });
    return actions;
  }
  for (const tile of hand) {
    const sets = layoutFor(hand, tile, table.indicator);
    if (sets) actions.push({ type: 'finish', tile, sets });
  }
  for (const tile of hand) actions.push({ type: 'discard', tile });
  return actions;
}

function record(input: unknown): input is Record<string, unknown> {
  return (
    typeof input === 'object' &&
    input !== null &&
    Object.getPrototypeOf(input) === Object.prototype
  );
}

const isTile = (input: unknown): input is number =>
  typeof input === 'number' &&
  Number.isInteger(input) &&
  !Object.is(input, -0) &&
  input >= 0 &&
  input < tileCount;

function isLayout(input: unknown): input is number[][] {
  return (
    Array.isArray(input) &&
    input.length <= 7 &&
    [...input].every(
      (set) => Array.isArray(set) && set.length <= 14 && [...set].every(isTile),
    )
  );
}

function check(
  state: OkeyState,
  input: unknown,
  actor: string,
): Outcome<OkeyAction> {
  const invalid = { ok: false, code: 'invalid-action' } as const;
  const illegal = { ok: false, code: 'illegal-action' } as const;
  const view = project(state, { kind: 'player', playerId: actor });
  const { table, hand, seat } = view;
  if (table.end) return { ok: false, code: 'match-ended' };
  if (seat === null || !record(input)) return invalid;
  const keys = Object.keys(input).length;
  const { type, tile, sets } = input;
  if (type === 'resign')
    return keys === 1 ? { ok: true, value: { type } } : invalid;
  if (type === 'deal') {
    if (keys !== 1) return invalid;
    return table.phase === 'over' ? { ok: true, value: { type } } : illegal;
  }
  if (type === 'draw' || type === 'take' || type === 'pass') {
    if (keys !== 1) return invalid;
    if (table.phase === 'over') return illegal;
    if (seat !== table.turn) return { ok: false, code: 'not-your-turn' };
    if (
      table.phase !== 'draw' ||
      (type === 'draw' && !table.stock) ||
      (type === 'pass' && table.stock) ||
      (type === 'take' && !table.discards[left(seat)]!.length)
    )
      return illegal;
    return { ok: true, value: { type } };
  }
  if (type === 'show') {
    if (keys !== 1) return invalid;
    if (seat !== table.turn) return { ok: false, code: 'not-your-turn' };
    return canShow(view) ? { ok: true, value: { type } } : illegal;
  }
  if (type !== 'discard' && type !== 'finish') return invalid;
  if (keys !== (type === 'discard' ? 2 : 3) || !isTile(tile)) return invalid;
  if (type === 'finish' && !isLayout(sets)) return invalid;
  if (table.phase === 'over') return illegal;
  if (seat !== table.turn) return { ok: false, code: 'not-your-turn' };
  if (table.phase !== 'discard' || !hand.includes(tile)) return illegal;
  if (type === 'discard') return { ok: true, value: { type, tile } };
  const layout = sets as number[][];
  const laid = sorted(layout.flat());
  const rest = hand.filter((other) => other !== tile);
  if (
    laid.length !== rest.length ||
    laid.some((other, i) => other !== rest[i]) ||
    !isWinningLayout(layout, okeyFace(table.indicator))
  )
    return illegal;
  return {
    ok: true,
    value: { type, tile, sets: layout.map((set) => [...set]) },
  };
}

function leaders(scores: readonly number[], out: number | null): number[] {
  const open = scores.map((_, i) => i).filter((i) => i !== out);
  const best = Math.max(...open.map((i) => scores[i]!));
  return open.filter((i) => scores[i] === best);
}

export function doublesForColour({ options, indicator }: Table): boolean {
  const colour = colourOf(indicator % faceCount);
  return options?.colour === 'yes' && (colour === 'red' || colour === 'black');
}

/** Closes the hand, and the match when the score or the hand limit says so. */
function finishHand(table: Table, result: HandResult): Table {
  const scores = table.scores.map((score, i) =>
    result.winner === null || i === result.winner
      ? score
      : score - result.points,
  );
  const reason = scores.some((score) => score <= 0)
    ? ('score' as const)
    : table.hand >= handLimit
      ? ('hand-limit' as const)
      : null;
  return {
    ...table,
    phase: 'over',
    scores,
    result,
    end: reason && { reason, winners: leaders(scores, null) },
  };
}

function withoutWinner(reason: 'exhausted' | 'limit'): HandResult {
  return {
    reason,
    winner: null,
    pairs: false,
    okey: false,
    sets: [],
    points: 0,
  };
}

/** Dealer only, after validation: supply a fresh permutation when true. */
export function needsShuffle(action: OkeyAction): boolean {
  return action.type === 'deal';
}

function decide(
  state: OkeyState,
  action: OkeyAction,
  actor: number,
  facts: unknown,
): Outcome<OkeyEvent> {
  let table = state.table;
  let drawn: number | null = null;
  let dealt: OkeyEvent['deal'] = null;
  if (needsShuffle(action)) {
    if (!isOrder(facts)) return { ok: false, code: 'invalid-facts' };
    const next = opening(facts, (table.first + 1) % seats);
    dealt = { hands: next.hands, stock: next.stock };
    table = { ...table, ...next.table, hand: table.hand + 1 };
  } else if (facts !== null) return { ok: false, code: 'invalid-facts' };
  const sizes = [...table.sizes];
  const discards = [...table.discards];
  if (action.type === 'resign') {
    table = {
      ...table,
      phase: 'over',
      end: { reason: 'resignation', winners: leaders(table.scores, actor) },
    };
  } else if (action.type === 'show') {
    table = {
      ...table,
      shown: actor,
      scores: table.scores.map((score, i) => (i === actor ? score : score - 1)),
    };
  } else if (action.type === 'pass') {
    table = finishHand(table, withoutWinner('exhausted'));
  } else if (action.type === 'draw') {
    drawn = state.stock[0]!;
    sizes[actor] = sizes[actor]! + 1;
    table = { ...table, phase: 'discard', stock: table.stock - 1, sizes };
  } else if (action.type === 'take') {
    const from = left(actor);
    drawn = discards[from]!.at(-1)!;
    discards[from] = discards[from]!.slice(0, -1);
    sizes[actor] = sizes[actor]! + 1;
    const taken = [...table.taken];
    taken[actor] = [...taken[actor]!, drawn];
    table = { ...table, phase: 'discard', sizes, discards, taken };
  } else if (action.type === 'discard' || action.type === 'finish') {
    sizes[actor] = sizes[actor]! - 1;
    discards[actor] = [...discards[actor]!, action.tile];
    table = { ...table, sizes, discards, turns: table.turns + 1 };
    if (action.type === 'finish') {
      const okey = okeyFace(table.indicator);
      const pairs = isWinningLayout(action.sets, okey) === 'pairs';
      const double = isOkey(action.tile, okey);
      table = finishHand(table, {
        reason: 'finish',
        winner: actor,
        pairs,
        okey: double,
        sets: action.sets,
        points:
          (pairs ? 4 : 2) *
          (double ? 2 : 1) *
          (doublesForColour(table) ? 2 : 1),
      });
    } else if (table.turns >= turnLimit) {
      table = finishHand(table, withoutWinner('limit'));
    } else {
      table = { ...table, phase: 'draw', turn: (actor + 1) % seats };
    }
  }
  return {
    ok: true,
    value: { kind: 'full', table, actor, action, drawn, deal: dealt },
  };
}

function updateHand(
  hand: readonly number[],
  seat: number,
  { actor, action }: Change,
  drawn: number | null,
): readonly number[] {
  if (seat !== actor) return hand;
  if (action.type === 'discard' || action.type === 'finish')
    return hand.filter((tile) => tile !== action.tile);
  return drawn === null ? hand : sorted([...hand, drawn]);
}

export const okey: GameModule<
  OkeyState,
  OkeyAction,
  OkeyEvent,
  OkeyView,
  OkeyViewEvent,
  OkeyConfig,
  readonly number[]
> = {
  manifest: {
    id: 'okey',
    version: 1,
    information: 'hidden',
    options: okeyOptions,
  },
  create({ players, first = 0, options: input, points: override }, order) {
    const options =
      input === undefined
        ? undefined
        : (readOptions(okeyOptions, input) as OkeyOptions | null);
    const points =
      override === undefined
        ? (options?.points ?? defaultOptions.points)
        : override;
    if (
      options === null ||
      players.length !== seats ||
      new Set(players).size !== seats ||
      ![...players].every(
        (p) => typeof p === 'string' && p.length > 0 && p.length <= 128,
      ) ||
      !Number.isInteger(first) ||
      first < 0 ||
      first >= seats ||
      !Number.isInteger(points) ||
      points < 1 ||
      points > 100 ||
      !isOrder(order)
    )
      throw new TypeError('Invalid deal');
    const { hands, stock, table } = opening(order, first);
    return {
      kind: 'full',
      hands,
      stock,
      table: {
        ...table,
        players: [...players],
        ...(options ? { options } : {}),
        hand: 1,
        scores: players.map(() => points),
        end: null,
      },
    };
  },
  hasPlayer: ({ table }, id) => table.players.includes(id),
  validate: (state, input, { actor }) => check(state, input, actor),
  decide(state, input, { actor }, facts) {
    const checked = check(state, input, actor);
    return checked.ok
      ? decide(state, checked.value, state.table.players.indexOf(actor), facts)
      : checked;
  },
  reduce(state, event) {
    const { table, action, drawn, deal } = event;
    if (deal) return { kind: 'full', table, ...deal };
    return {
      kind: 'full',
      table,
      stock: action.type === 'draw' ? state.stock.slice(1) : state.stock,
      hands: state.hands.map((hand, i) => updateHand(hand, i, event, drawn)),
    };
  },
  project,
  projectEvent({ table, actor, action, drawn, deal }, viewer) {
    const seat = audience(table, viewer);
    return {
      kind: 'view',
      table,
      actor,
      action,
      // A taken tile was face up, so everybody may know it.
      drawn: action.type === 'take' || seat === actor ? drawn : null,
      hand: deal ? (seat === null ? [] : deal.hands[seat]!) : null,
    };
  },
  reduceView({ seat, hand }, event) {
    return {
      kind: 'view',
      table: event.table,
      seat,
      hand:
        event.hand ??
        (seat === null ? [] : updateHand(hand, seat, event, event.drawn)),
    };
  },
  result: ({ table }) =>
    table.end && { winners: table.end.winners.map((i) => table.players[i]!) },
};
