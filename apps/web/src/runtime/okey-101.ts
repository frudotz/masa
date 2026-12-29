import { canonical } from '@masa/game-engine';
import {
  isFalseJoker,
  isTile,
  numberOf,
  okey101,
  formOf,
  okeyFace,
  partnerOf,
  playsAs,
  winnersOf,
  tiles as everyTile,
} from '@masa/game-okey-101';
import type {
  Move,
  Okey101Action,
  Okey101Options,
  Okey101State,
  Okey101View,
  Okey101ViewEvent,
} from '@masa/game-okey-101';
import { Dealer } from './dealer';

type Table = Okey101View['table'];
/** Tiles that everybody saw going to a rack, and whose rack that is. */
type Racks = ReadonlyMap<number, number>;

/** Stands for a tile that this guest cannot see. It has no number and costs no points. */
const unknown = -1;

const movesOf = (action: Okey101Action): readonly Move[] => {
  if (action.type === 'take') return action.moves;
  return action.type === 'lay' ||
    action.type === 'add' ||
    action.type === 'swap'
    ? [action]
    : [];
};
const placed = (move: Move) =>
  move.type === 'lay' ? move.melds.flatMap(({ tiles }) => tiles) : [move.tile];
const offered = ({ discards, turn }: Table) => discards[(turn + 3) % 4]!.at(-1);

/** The tiles that a move takes from the rack of its player, without those it has just brought there. */
function claimed(table: Table, action: Okey101Action): number[] {
  if (action.type === 'discard') return [action.tile];
  const gained = new Set<number | undefined>(
    action.type === 'take' ? [offered(table)] : [],
  );
  return movesOf(action).flatMap((move) => {
    const own = placed(move).filter((tile) => !gained.delete(tile));
    if (move.type === 'swap') gained.add(move.joker);
    return own;
  });
}
/** What everybody knows about the racks after this move. */
export function track(
  racks: Racks,
  { action, actor }: Okey101ViewEvent,
): Racks {
  if (action.type === 'deal') return new Map();
  const next = new Map(racks);
  if (action.type === 'discard') next.delete(action.tile);
  for (const move of movesOf(action)) {
    for (const tile of placed(move)) next.delete(tile);
    if (move.type === 'swap') next.set(move.joker, actor);
  }
  return next;
}
/** Every tile that this guest sees outside the other racks and the pile. */
const seen = ({ hand, table }: Okey101View) => [
  ...hand,
  table.indicator,
  ...table.discards.flat(),
  ...table.rows.flatMap((row) => row.tiles),
];

/** What the rules make of this move, whatever lies hidden. */
function expected(
  view: Okey101View,
  { action, actor }: Okey101ViewEvent,
  racks: Racks,
) {
  const { table, seat } = view;
  const claims = claimed(table, action);
  if (actor !== seat) {
    // Nobody else can play a tile that this guest holds, or sees elsewhere.
    const elsewhere = new Set(seen(view));
    if (
      claims.length > table.sizes[actor]! ||
      claims.some(
        (tile) => elsewhere.has(tile) || (racks.get(tile) ?? actor) !== actor,
      )
    )
      return null;
  }
  const state: Okey101State = {
    kind: 'full',
    table,
    hands: table.sizes.map((size, i) => {
      if (i === seat) return view.hand;
      const rack = Array<number>(size).fill(unknown);
      if (i === actor) rack.splice(0, claims.length, ...claims);
      return rack;
    }),
    stock: Array<number>(table.stock).fill(unknown),
  };
  const next = okey101.decide(
    state,
    action,
    { actor: table.players[actor]! },
    action.type === 'deal' ? everyTile : null,
  );
  return next.ok ? next.value : null;
}

/** Whether `count` of these tiles, with the fixed ones among them, can cost exactly this much. */
export function canCost(
  charge: number,
  count: number,
  fixed: readonly number[],
  free: readonly number[],
): boolean {
  const left = count - fixed.length;
  const rest = charge - fixed.reduce((sum, cost) => sum + cost, 0);
  if (left < 0 || rest < 0 || !Number.isInteger(rest)) return false;
  // Bit n of sums[k]: some k tiles cost n.
  const sums = Array.from({ length: left + 1 }, (_, k) => (k === 0 ? 1n : 0n));
  for (const cost of free)
    for (let k = left; k > 0; k--) sums[k]! |= sums[k - 1]! << BigInt(cost);
  return ((sums[left]! >> BigInt(rest)) & 1n) === 1n;
}

/**
 * The table after a counted hand. The points of this guest, of the winner, of the winner's partner
 * in pairs and of whoever has not opened follow from the rules. The rack of any other player stays closed, so its points are the
 * dealer's word, as far as the tiles that this guest cannot see allow them.
 */
function counted(
  next: Table,
  { hand, seat, table }: Okey101View,
  racks: Racks,
): Table | null {
  const { result, modes, fines, sizes } = next;
  const points = table.result?.points;
  if (!result || !Array.isArray(points) || points.length !== 4) return null;
  const wild = okeyFace(next.indicator);
  const known = new Set(seen({ kind: 'view', hand, seat, table: next }));
  const factor =
    (result.pairs || result.direct ? 2 : 1) * (result.okey ? 2 : 1);
  const spared =
    formOf(next) === 'pairs' && result.winner !== null
      ? partnerOf(result.winner)
      : null;
  const sound = points.every((value: number, i) => {
    if (i === seat || i === result.winner || i === spared || !modes[i])
      return value === result.points[i];
    // Text and lists would pass a subtraction and join in the sums below.
    if (!Number.isInteger(value)) return false;
    const times = factor * (modes[i] === 'pairs' ? 2 : 1);
    const cost = (tile: number) => {
      const face = playsAs(tile, wild);
      return face === null ? 101 : times * numberOf(face);
    };
    const own = [...racks].flatMap(([tile, rack]) => (rack === i ? tile : []));
    const free = everyTile.filter(
      (tile) => !known.has(tile) && !racks.has(tile),
    );
    return canCost(value - fines[i]!, sizes[i]!, own.map(cost), free.map(cost));
  });
  if (!sound) return null;
  const before = next.scores.map((score, i) => score - result.points[i]!);
  const scores = before.map((score, i) => score + points[i]!);
  return {
    ...next,
    scores,
    result: { ...result, points },
    end: next.end && {
      ...next.end,
      winners: winnersOf(next, scores),
    },
  };
}

/** 101 with a dealer, who also plays the bots in the empty chairs. */
export class Yuzbir extends Dealer<Okey101View, Okey101ViewEvent> {
  protected readonly names = {
    view: 'okey-101-view',
    openings: 'okey-101-openings:',
  };
  private racks: Racks = new Map();

  /** Every tile lies in one place only. */
  protected isSound(view: Okey101View) {
    const all = seen(view);
    return (
      !isFalseJoker(view.table.indicator) &&
      new Set(all).size === all.length &&
      all.every(isTile)
    );
  }
  protected isDeal({ table }: Okey101View) {
    const { first } = this.table;
    const options = this.table.options as Okey101Options;
    const { players } = table;
    const fresh = okey101.create({ players, first, options }, everyTile).table;
    return (
      canonical(table) === canonical({ ...fresh, indicator: table.indicator })
    );
  }
  protected after(view: Okey101View, event: Okey101ViewEvent) {
    return okey101.reduceView(view, event, 0);
  }
  protected follows(view: Okey101View, event: Okey101ViewEvent) {
    const options = this.table.options as Okey101Options;
    const { action, actor, hand, table } = event;
    const { seat } = view;
    const next = expected(
      { ...view, table: { ...view.table, options } },
      event,
      this.racks,
    );
    if (!next || (hand !== null) !== (!!next.deal || actor === seat))
      return false;
    if (next.deal)
      return (
        canonical({ ...next.table, indicator: table.indicator }) ===
        canonical(table)
      );
    if (hand && action.type === 'draw') {
      const fresh = hand.filter((tile) => !view.hand.includes(tile));
      // `isSound` has seen that the new tile lies nowhere else on the table.
      if (
        fresh.length !== 1 ||
        this.racks.has(fresh[0]!) ||
        canonical([...view.hand, fresh[0]!].sort((a, b) => a - b)) !==
          canonical(hand)
      )
        return false;
    } else if (hand && canonical(hand) !== canonical(next.hand)) return false;
    const { result } = next.table;
    // Between two hands the last result still lies there. A resignation does not count it again.
    if (!result || result.reason === 'all-pairs' || action.type === 'resign')
      return canonical(next.table) === canonical(table);
    const own = { ...view, table, hand: hand ?? view.hand };
    const sum = counted(next.table, own, track(this.racks, event));
    return sum !== null && canonical(sum) === canonical(table);
  }
  override async apply(
    ...args: Parameters<Dealer<Okey101View, never>['apply']>
  ) {
    await super.apply(...args);
    const [event] = this.events as unknown as Okey101ViewEvent[];
    this.racks = event ? track(this.racks, event) : new Map();
  }
}
