import { readOptions } from '@masa/game-sdk';
import type { GameModule, Outcome, Viewer } from '@masa/game-sdk';
import {
  applyMove,
  extensions,
  fixedOpening,
  parseMove,
  record,
} from './moves';
import { points } from './sets';
import type { Mode, Move, Openings, Rack, Row } from './moves';
import {
  isFalseJoker,
  isOkey,
  isOrder,
  isTile,
  numberOf,
  okeyFace,
  playsAs,
} from './tiles';
import { defaultOptions, okey101Options } from './options';
import type { Okey101Options } from './options';

export const seats = 4;
export type Okey101Config = {
  readonly players: readonly string[];
  readonly first?: number;
  /** The house rules. */
  readonly options?: Okey101Options;
  /** Another number than the rules offer, for short matches in tests. */
  readonly hands?: number;
};
export type Okey101Action =
  | Move
  | { readonly type: 'draw' | 'resign' | 'deal' }
  | { readonly type: 'discard'; readonly tile: number }
  | { readonly type: 'take'; readonly moves: readonly Move[] };
type HandResult = {
  readonly reason: 'finish' | 'exhausted' | 'all-pairs';
  readonly winner: number | null;
  readonly pairs: boolean;
  readonly okey: boolean;
  readonly direct: boolean;
  readonly points: readonly number[];
};
export type Table = {
  readonly options?: Okey101Options;
  readonly players: readonly string[];
  readonly first: number;
  readonly turn: number;
  readonly turns: number;
  readonly hand: number;
  readonly handLimit: number;
  readonly indicator: number;
  readonly stock: number;
  readonly phase: 'draw' | 'discard' | 'over';
  readonly discards: readonly (readonly number[])[];
  readonly sizes: readonly number[];
  readonly rows: readonly Row[];
  readonly modes: readonly (Mode | null)[];
  /** What the next opening needs where it rises, for everybody alike. */
  readonly openings?: Openings;
  /** The same in pairs, by side (seat % 2): only the other side's openings raise it. */
  readonly teamOpenings?: readonly [Openings, Openings];
  readonly mustDiscard: boolean;
  readonly firstOpening: boolean;
  readonly fines: readonly number[];
  readonly scores: readonly number[];
  readonly result: HandResult | null;
  readonly end: {
    readonly reason: 'hand-limit' | 'resignation';
    readonly winners: readonly number[];
  } | null;
};
export type Okey101State = {
  readonly kind: 'full';
  readonly table: Table;
  readonly hands: readonly (readonly number[])[];
  readonly stock: readonly number[];
};
export type Okey101View = {
  readonly kind: 'view';
  readonly table: Table;
  readonly seat: number | null;
  readonly hand: readonly number[];
};
type Change = {
  readonly table: Table;
  readonly action: Okey101Action;
  readonly actor: number;
};
export type Okey101Event = Change & {
  readonly kind: 'full';
  readonly hand: readonly number[];
  readonly deal: Pick<Okey101State, 'hands' | 'stock'> | null;
};
export type Okey101ViewEvent = Change & {
  readonly kind: 'view';
  readonly hand: readonly number[] | null;
};

const sorted = (hand: readonly number[]) => [...hand].sort((a, b) => a - b);
function opening(
  order: readonly number[],
  first: number,
  options?: Okey101Options,
) {
  let offset = 0;
  const hands = Array.from({ length: seats }, (_, i) =>
    sorted(order.slice(offset, (offset += i === first ? 22 : 21))),
  );
  const rest = order.slice(offset);
  const indicator = rest.find((t) => !isFalseJoker(t))!;
  const stock = rest.filter((t) => t !== indicator);
  return {
    hands,
    stock,
    table: {
      first,
      turn: first,
      turns: 0,
      indicator,
      stock: stock.length,
      phase: 'discard' as const,
      discards: hands.map(() => []),
      sizes: hands.map((h) => h.length),
      rows: [],
      modes: hands.map(() => null),
      mustDiscard: true,
      firstOpening: false,
      ...(options?.rising !== 'yes'
        ? {}
        : options.form === 'pairs'
          ? { teamOpenings: [fixedOpening, fixedOpening] as const }
          : { openings: fixedOpening }),
      fines: hands.map(() => 0),
      result: null,
      end: null,
    },
  };
}
function audience(table: Table, viewer: Viewer) {
  const i =
    viewer.kind === 'spectator' ? -1 : table.players.indexOf(viewer.playerId);
  return i < 0 ? null : i;
}
export const formOf = ({ options }: Pick<Table, 'options'>) =>
  options?.form ?? defaultOptions.form;
/** In pairs the one opposite. */
export const partnerOf = (seat: number) => (seat + 2) % seats;
/** What the next opening of this seat needs, or nothing where the minimum is fixed. */
export const openingsFor = (
  { openings, teamOpenings }: Pick<Table, 'openings' | 'teamOpenings'>,
  seat: number,
) => (teamOpenings ? teamOpenings[seat % 2] : openings);
export function offered(table: Table) {
  return table.discards[(table.turn + 3) % 4]!.at(-1);
}
export function rackOf({ table, hand }: Okey101View, take = false): Rack {
  const openings = openingsFor(table, table.turn);
  return {
    hand: take ? [...hand, offered(table)!] : hand,
    mode: table.modes[table.turn]!,
    rows: table.rows,
    mustDiscard: table.mustDiscard,
    ...(openings ? { openings } : {}),
  };
}
export function fine(rows: readonly Row[], tile: number, wild: number) {
  const f = playsAs(tile, wild);
  return f === null || rows.some((r) => extensions(r, wild).includes(f))
    ? 101
    : 0;
}
/**
 * The seats that lead. In pairs the side with the lower sum, both sides if the sums are equal.
 * `out` has given up: in pairs their partner loses with them.
 */
export function winnersOf(
  table: Pick<Table, 'options'>,
  scores: readonly number[],
  out = -1,
) {
  const paired = formOf(table) === 'pairs';
  const total = (i: number) =>
    paired ? scores[i]! + scores[partnerOf(i)]! : scores[i]!;
  const left = scores
    .map((_, i) => i)
    .filter((i) => i !== out && !(paired && out >= 0 && i === partnerOf(out)));
  const best = Math.min(...left.map(total));
  return left.filter((i) => total(i) === best);
}
function close(
  table: Table,
  hands: Okey101State['hands'],
  winner: number | null,
  tile: number,
): Table {
  const wild = okeyFace(table.indicator);
  const pairs = winner !== null && table.modes[winner] === 'pairs';
  const okey = winner !== null && isOkey(tile, wild);
  const direct = winner !== null && table.firstOpening;
  const factor = (pairs || direct ? 2 : 1) * (okey ? 2 : 1);
  const points = hands.map((hand, i) => {
    const extra = table.fines[i]!;
    if (i === winner) return extra - 101 * factor;
    // The finisher's partner is not charged for the rack. Fines for throws stay.
    if (formOf(table) === 'pairs' && winner !== null && i === partnerOf(winner))
      return extra;
    if (!table.modes[i]) return extra + 202 * factor;
    const multiplier = factor * (table.modes[i] === 'pairs' ? 2 : 1);
    return hand.reduce((sum, t) => {
      const face = playsAs(t, wild);
      return sum + (face === null ? 101 : multiplier * numberOf(face));
    }, extra);
  });
  const scores = table.scores.map((s, i) => s + points[i]!);
  return {
    ...table,
    scores,
    phase: 'over',
    result: {
      reason: winner === null ? 'exhausted' : 'finish',
      winner,
      pairs,
      okey,
      direct,
      points,
    },
    end:
      table.hand === table.handLimit
        ? { reason: 'hand-limit', winners: winnersOf(table, scores) }
        : null,
  };
}

function parse(x: unknown): Okey101Action | null {
  if (
    record(x, 1) &&
    (x.type === 'draw' || x.type === 'deal' || x.type === 'resign')
  )
    return { type: x.type };
  if (record(x, 2)) {
    if (x.type === 'discard' && isTile(x.tile))
      return { type: 'discard', tile: x.tile };
    if (
      x.type === 'take' &&
      Array.isArray(x.moves) &&
      x.moves.length > 0 &&
      x.moves.length <= 44
    ) {
      const moves: Move[] = [];
      for (const item of x.moves) {
        const m = parseMove(item);
        if (!m) return null;
        moves.push(m);
      }
      return { type: 'take', moves };
    }
  }
  return parseMove(x);
}

export function needsShuffle(action: Okey101Action) {
  return action.type === 'deal';
}
function transition(
  state: Okey101State,
  input: unknown,
  id: string,
  facts: unknown,
  validateOnly = false,
): Outcome<Okey101Event> {
  let { table, hands, stock } = state;
  if (table.end) return { ok: false, code: 'match-ended' };
  const actor = table.players.indexOf(id);
  const action = parse(input);
  if (actor < 0 || !action) return { ok: false, code: 'invalid-action' };
  const illegal = { ok: false, code: 'illegal-action' } as const;
  const badFacts = { ok: false, code: 'invalid-facts' } as const;
  const hand = hands[actor]!;
  const wild = okeyFace(table.indicator);
  if (action.type !== 'deal' && facts !== null) return badFacts;
  if (action.type === 'deal') {
    if (table.phase !== 'over') return illegal;
    if (!validateOnly) {
      if (!isOrder(facts)) return badFacts;
      const replay = table.result?.reason === 'all-pairs';
      const next = opening(
        facts,
        replay ? table.first : (table.first + 1) % seats,
        table.options,
      );
      hands = next.hands;
      stock = next.stock;
      table = {
        ...table,
        ...next.table,
        hand: replay ? table.hand : table.hand + 1,
      };
    }
  } else if (action.type === 'resign') {
    table = {
      ...table,
      phase: 'over',
      end: {
        reason: 'resignation',
        winners: winnersOf(table, table.scores, actor),
      },
    };
  } else if (table.phase === 'over') return illegal;
  else if (actor !== table.turn) return { ok: false, code: 'not-your-turn' };
  else if (action.type === 'draw') {
    if (table.phase !== 'draw' || !stock.length) return illegal;
    hands = hands.with(actor, sorted([...hand, stock[0]!]));
    stock = stock.slice(1);
    table = { ...table, phase: 'discard', stock: stock.length };
  } else if (action.type === 'discard') {
    if (table.phase !== 'discard' || !hand.includes(action.tile))
      return illegal;
    const win = hand.length === 1;
    hands = hands.with(
      actor,
      hand.filter((t) => t !== action.tile),
    );
    const discards = table.discards.with(actor, [
      ...table.discards[actor]!,
      action.tile,
    ]);
    const fines = table.fines.with(
      actor,
      table.fines[actor]! + (win ? 0 : fine(table.rows, action.tile, wild)),
    );
    table = {
      ...table,
      discards,
      fines,
      turns: table.turns + 1,
      mustDiscard: false,
    };
    table =
      win || !stock.length
        ? close(table, hands, win ? actor : null, action.tile)
        : {
            ...table,
            phase: 'draw',
            turn: (actor + 1) % seats,
            firstOpening: false,
          };
  } else {
    const take = action.type === 'take';
    if (table.phase !== (take ? 'draw' : 'discard')) return illegal;
    const top = offered(table);
    if (take && top === undefined) return illegal;
    let rack = rackOf({ table, hand, seat: actor, kind: 'view' }, take);
    const moves = action.type === 'take' ? action.moves : [action];
    let { openings, teamOpenings } = table;
    for (const move of moves) {
      if (move.type !== 'lay' && move.type !== 'add' && move.type !== 'swap')
        return illegal;
      const next = applyMove(rack, move, actor, wild);
      if (!next) return illegal;
      if (rack.openings && !rack.mode && move.type === 'lay' && next.mode) {
        const mode = next.mode;
        const value =
          mode === 'pairs'
            ? move.melds.length
            : move.melds.reduce((sum, meld) => sum + points(meld), 0);
        const raised = (bar: Openings) => ({
          ...bar,
          [mode]: Math.max(bar[mode], value + 1),
        });
        if (openings) openings = raised(openings);
        else {
          const other = 1 - (actor % 2);
          teamOpenings = [teamOpenings![0], teamOpenings![1]].map(
            (bar, side) => (side === other ? raised(bar) : bar),
          ) as [Openings, Openings];
        }
      }
      rack = next;
    }
    if (take) {
      if (rack.hand.includes(top!)) return illegal;
      const from = (actor + 3) % 4;
      table = {
        ...table,
        discards: table.discards.with(from, table.discards[from]!.slice(0, -1)),
      };
    }
    hands = hands.with(actor, rack.hand);
    table = {
      ...table,
      phase: 'discard',
      rows: rack.rows,
      ...(openings ? { openings } : {}),
      ...(teamOpenings ? { teamOpenings } : {}),
      modes: table.modes.with(actor, rack.mode),
      mustDiscard: rack.mustDiscard,
      firstOpening: table.firstOpening || !table.rows.length,
    };
  }
  if (table.phase !== 'over' && table.modes.every((mode) => mode === 'pairs')) {
    table = {
      ...table,
      phase: 'over',
      result: {
        reason: 'all-pairs',
        winner: null,
        pairs: false,
        okey: false,
        direct: false,
        points: [0, 0, 0, 0],
      },
    };
  }
  table = { ...table, sizes: hands.map((h) => h.length) };
  return {
    ok: true,
    value: {
      kind: 'full',
      table,
      actor,
      action,
      hand: hands[actor]!,
      deal: action.type === 'deal' ? { hands, stock } : null,
    },
  };
}

export const okey101: GameModule<
  Okey101State,
  Okey101Action,
  Okey101Event,
  Okey101View,
  Okey101ViewEvent,
  Okey101Config,
  readonly number[]
> = {
  manifest: {
    id: 'okey-101',
    version: 1,
    information: 'hidden',
    options: okey101Options,
  },
  create({ players, first = 0, options: input, hands: override }, order) {
    const options =
      input === undefined
        ? undefined
        : (readOptions(okey101Options, input) as Okey101Options | null);
    const hands =
      override === undefined
        ? (options?.hands ?? defaultOptions.hands)
        : override;
    if (
      options === null ||
      players.length !== seats ||
      new Set(players).size !== seats ||
      ![...players].every(
        (p) => typeof p === 'string' && p.length && p.length <= 128,
      ) ||
      !Number.isInteger(first) ||
      first < 0 ||
      first >= seats ||
      !Number.isInteger(hands) ||
      hands < 1 ||
      hands > 100 ||
      !isOrder(order)
    )
      throw new TypeError('Invalid deal');
    const next = opening(order, first, options);
    return {
      kind: 'full',
      ...next,
      table: {
        ...next.table,
        players: [...players],
        ...(options ? { options } : {}),
        hand: 1,
        handLimit: hands,
        scores: players.map(() => 0),
      },
    };
  },
  hasPlayer: ({ table }, id) => table.players.includes(id),
  validate(state, input, { actor }) {
    const event = transition(state, input, actor, null, true);
    return event.ok ? { ok: true, value: event.value.action } : event;
  },
  decide: (state, input, { actor }, facts) =>
    transition(state, input, actor, facts),
  reduce(state, { table, actor, hand, action, deal }) {
    if (deal) return { kind: 'full', table, ...deal };
    return {
      kind: 'full',
      table,
      hands: state.hands.with(actor, hand),
      stock: action.type === 'draw' ? state.stock.slice(1) : state.stock,
    };
  },
  project({ table, hands }, viewer) {
    const seat = audience(table, viewer);
    return {
      kind: 'view',
      table,
      seat,
      hand: seat === null ? [] : hands[seat]!,
    };
  },
  projectEvent({ table, hand, deal, action, actor }, viewer) {
    const seat = audience(table, viewer);
    return {
      kind: 'view',
      table,
      actor,
      action,
      hand:
        seat === null
          ? null
          : deal
            ? deal.hands[seat]!
            : seat === actor
              ? hand
              : null,
    };
  },
  reduceView: ({ seat, hand }, { table, hand: next }) => ({
    kind: 'view',
    table,
    hand: next ?? hand,
    seat,
  }),
  result: ({ table }) =>
    table.end && { winners: table.end.winners.map((i) => table.players[i]!) },
};
