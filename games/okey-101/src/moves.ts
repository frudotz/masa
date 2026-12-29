import { isTile, isOkey, playsAs, numberOf, colourOf } from './tiles';
import { points, validMeld } from './sets';
import type { Meld } from './sets';

export type Mode = 'sets' | 'pairs';
export type Row = Meld & { readonly owner: number };
export type Move =
  | { readonly type: 'lay'; readonly melds: readonly Meld[] }
  | {
      readonly type: 'add';
      readonly row: number;
      readonly tile: number;
      readonly face: number;
    }
  | {
      readonly type: 'swap';
      readonly row: number;
      readonly tile: number;
      readonly joker: number;
    };
export type Rack = {
  readonly rows: readonly Row[];
  readonly hand: readonly number[];
  readonly mode: Mode | null;
  readonly mustDiscard: boolean;
  readonly openings?: Openings;
};

export type Openings = Readonly<Record<Mode, number>>;
export const fixedOpening: Openings = { sets: 101, pairs: 5 };
export const openingMinimums = ({
  openings,
}: {
  readonly openings?: Openings | undefined;
}) => openings ?? fixedOpening;

export function canOpenSets(
  rack: Rack,
  score: number,
  remaining: number,
): boolean {
  const minimum = openingMinimums(rack).sets;
  return score >= minimum || (minimum === fixedOpening.sets && remaining === 1);
}

export function record(x: unknown, n: number): x is Record<string, unknown> {
  return (
    typeof x === 'object' &&
    x !== null &&
    Object.getPrototypeOf(x) === Object.prototype &&
    Object.keys(x).length === n
  );
}
function list(x: unknown): x is number[] {
  return Array.isArray(x) && x.length <= 13 && [...x].every(isTile);
}
export function parseMove(x: unknown): Move | null {
  if (
    record(x, 2) &&
    x.type === 'lay' &&
    Array.isArray(x.melds) &&
    x.melds.length > 0 &&
    x.melds.length <= 10
  ) {
    const melds: Meld[] = [];
    for (const m of x.melds) {
      if (!record(m, 2) || !list(m.tiles) || !list(m.faces)) return null;
      melds.push({ tiles: [...m.tiles], faces: [...m.faces] });
    }
    return { type: 'lay', melds };
  }
  if (!record(x, 4) || !isTile(x.row) || !isTile(x.tile)) return null;
  const { type, row, tile } = x;
  if (type === 'add' && isTile(x.face) && x.face < 52)
    return { type, row, tile, face: x.face };
  if (type === 'swap' && isTile(x.joker))
    return { type, row, tile, joker: x.joker };
  return null;
}

const group = (row: Row) => numberOf(row.faces[0]!) === numberOf(row.faces[1]!);
export function extensions(row: Row, wild: number): number[] {
  const { faces, tiles } = row;
  if (faces.length === 2) return [];
  const first = faces[0]!;
  if (group(row)) {
    if (faces.length === 4) return [];
    // A three-colour group with an okey has no fixed missing colour yet.
    return [0, 13, 26, 39]
      .map((base) => base + (first % 13))
      .filter(
        (f) => !faces.some((v, i) => v === f && !isOkey(tiles[i]!, wild)),
      );
  }
  return [first - 1, faces.at(-1)! + 1].filter(
    (f) => f >= 0 && f < 52 && colourOf(f) === colourOf(first),
  );
}

export function applyMove(
  rack: Rack,
  move: Move,
  owner: number,
  wild: number,
): Rack | null {
  const { hand, mode } = rack;
  if (rack.mustDiscard) return null;
  const rows = [...rack.rows];
  if (move.type === 'lay') {
    const { melds } = move;
    const paired = melds[0]!.tiles.length === 2;
    if (
      !melds.every(
        (m) => validMeld(m, wild) && (m.tiles.length === 2) === paired,
      )
    )
      return null;
    const used = melds.flatMap((m) => m.tiles);
    if (
      used.length >= hand.length ||
      new Set(used).size !== used.length ||
      !used.every((t) => hand.includes(t))
    )
      return null;
    const rest = hand.filter((t) => !used.includes(t));
    const score = melds.reduce((sum, meld) => sum + points(meld), 0);
    const low = !mode && !paired && score < openingMinimums(rack).sets;
    if (low && !canOpenSets(rack, score, rest.length)) return null;
    if (!mode && paired && melds.length < openingMinimums(rack).pairs)
      return null;
    if (mode === 'pairs' && !paired) return null;
    if (mode === 'sets' && paired && !rows.some((r) => r.tiles.length === 2))
      return null;
    rows.push(...melds.map((m) => ({ ...m, owner })));
    return {
      ...rack,
      rows,
      hand: rest,
      mode: mode ?? (paired ? 'pairs' : 'sets'),
      mustDiscard: low,
    };
  }
  const { tile, row } = move;
  const target = rows[row];
  if (!mode || !target || !hand.includes(tile)) return null;
  const rest = hand.filter((t) => t !== tile);
  const face = playsAs(tile, wild);
  if (move.type === 'swap') {
    const i = target.tiles.indexOf(move.joker);
    if (
      i < 0 ||
      !isOkey(move.joker, wild) ||
      face !== target.faces[i] ||
      (target.tiles.length === 3 && group(target))
    )
      return null;
    rows[row] = { ...target, tiles: target.tiles.with(i, tile) };
    rest.push(move.joker);
    rest.sort((a, b) => a - b);
  } else {
    const f = move.face;
    if (
      !rest.length ||
      (face !== null && face !== f) ||
      !extensions(target, wild).includes(f)
    )
      return null;
    const faces = [...target.faces],
      tiles = [...target.tiles];
    const clash = faces.indexOf(f);
    if (clash >= 0)
      faces[clash] = extensions(target, wild).find(
        (other) => !faces.includes(other),
      )!;
    if (!group(target) && f < faces[0]!) {
      faces.unshift(f);
      tiles.unshift(tile);
    } else {
      faces.push(f);
      tiles.push(tile);
    }
    rows[row] = { owner: target.owner, faces, tiles };
  }
  return { ...rack, rows, hand: rest };
}
