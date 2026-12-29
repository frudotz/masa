/*
 * How the tiles stand on the player's own rack. Places are counted in quarters of a tile, because on
 * a phone a row holds eight tiles of 44 px and only three quarters of a tile to keep them apart.
 * Tiles that touch are one group. Nothing here is ever sent. 101 uses the same rack for its 22 tiles,
 * on a phone with a third shelf.
 */

/** A tile, its row (0 is the upper one) and its left edge. */
export type Stand = readonly [tile: number, row: number, x: number];
export type Rack = readonly Stand[];

export const quarters = 4;
/** Row lengths: on a phone held upright, and everywhere else. */
export const narrow = 35;
export const wide = 52;

const inRow = (rack: Rack, row: number): Stand[] =>
  rack.filter((item) => item[1] === row).sort((a, b) => a[2] - b[2]);
const end = (item: Stand) => item[2] + quarters;

/** Touching tiles, from left to right, the upper row first. */
export function groupsOf(rack: Rack): number[][] {
  return [0, 1, 2].flatMap((row) => {
    const groups: number[][] = [];
    let last: Stand | null = null;
    for (const item of inRow(rack, row)) {
      if (last && end(last) === item[2]) groups.at(-1)!.push(item[0]);
      else groups.push([item[0]]);
      last = item;
    }
    return groups;
  });
}

/** A row of tiles, each with the free quarters before it, made to fit into `units`. */
function squeeze(gaps: readonly number[], units: number): number[] {
  const next = [...gaps];
  let over =
    next.reduce((sum, gap) => sum + gap, 0) + next.length * quarters - units;
  // First the space before the row, then wide gaps, and only then what keeps groups apart.
  const lead = Math.min(over, next[0] ?? 0);
  if (lead > 0) {
    next[0]! -= lead;
    over -= lead;
  }
  while (over > 0) {
    const most = Math.max(...next);
    if (most === 0) break;
    next[next.lastIndexOf(most)]!--;
    over--;
  }
  return next;
}

/** Puts a tile between two others of a row. `null` if the row is full. */
function insert(
  rack: Rack,
  tile: number,
  row: number,
  index: number,
  joins: { readonly left: boolean; readonly right: boolean },
  wanted: number,
  units: number,
): Rack | null {
  const rest = rack.filter((item) => item[0] !== tile);
  const others = inRow(rest, row);
  if ((others.length + 1) * quarters > units) return null;
  const before = others.slice(0, index);
  const after = others.slice(index);
  const left = before.at(-1);
  const right = after[0];
  let x = wanted;
  if (joins.left && left) x = end(left);
  else if (joins.right && right) x = right[2] - quarters;
  else {
    if (left) x = Math.max(x, end(left) + 1);
    else if (right) x = Math.min(x, right[2] - quarters - 1);
  }
  const items: { tile: number; x: number; apart: boolean }[] = [];
  const add = (list: readonly Stand[], first: boolean) =>
    list.forEach((item, i) =>
      items.push({
        tile: item[0],
        x: item[2],
        apart: i === 0 ? first : end(list[i - 1]!) !== item[2],
      }),
    );
  add(before, false);
  items.push({ tile, x, apart: !!left && !joins.left });
  add(after, !joins.right);
  // The new tile stays where it is, and its neighbours give way. Groups stay apart.
  const need = (i: number) => quarters + (items[i]!.apart ? 1 : 0);
  for (let i = index + 1; i < items.length; i++)
    items[i]!.x = Math.max(items[i]!.x, items[i - 1]!.x + need(i));
  if (joins.right && right) items[index + 1]!.x = items[index]!.x + quarters;
  for (let i = index - 1; i >= 0; i--)
    items[i]!.x = Math.min(items[i]!.x, items[i + 1]!.x - need(i + 1));
  const shift = Math.max(0, -items[0]!.x);
  const gaps = squeeze(
    items.map((item, i) =>
      i === 0 ? item.x + shift : item.x - items[i - 1]!.x - quarters,
    ),
    units,
  );
  let at = 0;
  return [
    ...rest.filter((item) => item[1] !== row),
    ...items.map((item, i): Stand => {
      at += gaps[i]!;
      const stand: Stand = [item.tile, row, at];
      at += quarters;
      return stand;
    }),
  ];
}

/**
 * Drops a tile with its left edge at `x`. Close to another tile it joins it, on another tile it
 * pushes in beside it, elsewhere it stands alone. On a full row it changes places.
 */
export function put(
  rack: Rack,
  tile: number,
  row: number,
  x: number,
  units: number,
): Rack {
  const others = inRow(rack, row).filter((item) => item[0] !== tile);
  const at = Math.min(Math.max(x, 0), units - quarters);
  const found = others.findIndex((item) => item[2] > at);
  const index = found < 0 ? others.length : found;
  const left = others[index - 1];
  const right = others[index];
  const toLeft = left ? at - end(left) : Infinity;
  const toRight = right ? right[2] - at - quarters : Infinity;
  const touching = !!left && !!right && end(left) === right[2];
  const near = 1.5;
  // The nearer one, or the one it covers more of.
  const joinsLeft = toLeft <= near && (touching || toLeft <= toRight);
  const joinsRight = toRight <= near && (touching || !joinsLeft);
  const next = insert(
    rack,
    tile,
    row,
    index,
    { left: joinsLeft, right: joinsRight },
    Math.round(at),
    units,
  );
  if (next) return next;
  const other = others.reduce((a, b) =>
    Math.abs(b[2] - at) < Math.abs(a[2] - at) ? b : a,
  );
  return swap(rack, tile, other[0]);
}
function swap(rack: Rack, a: number, b: number): Rack {
  const one = rack.find((item) => item[0] === a);
  const two = rack.find((item) => item[0] === b);
  if (!one || !two) return rack;
  return rack.map((item): Stand => {
    if (item === one) return [a, two[1], two[2]];
    return item === two ? [b, one[1], one[2]] : item;
  });
}

/** Right beside another tile, on the side that was pointed at. */
export function beside(
  rack: Rack,
  tile: number,
  other: number,
  side: 'left' | 'right',
  units: number,
): Rack {
  const goal = rack.find((item) => item[0] === other);
  if (!goal || tile === other) return rack;
  const others = inRow(rack, goal[1]).filter((item) => item[0] !== tile);
  const index = others.indexOf(goal) + (side === 'right' ? 1 : 0);
  const between = joined(others, index);
  const joins = {
    left: side === 'right' || between,
    right: side === 'left' || between,
  };
  return (
    insert(rack, tile, goal[1], index, joins, goal[2], units) ??
    swap(rack, tile, other)
  );
}

/** One place to the left or right, as the arrow keys do: into a group, through it, out of it. */
export function step(
  rack: Rack,
  tile: number,
  by: 1 | -1,
  units: number,
): Rack {
  const own = rack.find((item) => item[0] === tile);
  if (!own) return rack;
  const others = inRow(rack, own[1]).filter((item) => item[0] !== tile);
  type Place = { index: number; left: boolean; right: boolean };
  const places: Place[] = [];
  for (let index = 0; index <= others.length; index++) {
    const left = others[index - 1];
    const right = others[index];
    if (left && right && end(left) === right[2]) {
      places.push({ index, left: true, right: true });
      continue;
    }
    if (left) places.push({ index, left: true, right: false });
    places.push({ index, left: false, right: false });
    if (right) places.push({ index, left: false, right: true });
  }
  const index = others.filter((item) => item[2] < own[2]).length;
  const left = !!others[index - 1] && end(others[index - 1]!) === own[2];
  const right = !!others[index] && end(own) === others[index]![2];
  // Taken out of a group, its two halves close up in the list but still stand apart here.
  const now = places.findIndex((place) => {
    if (place.index !== index) return false;
    if (left && right) return place.left;
    return place.left === left && place.right === right;
  });
  let next = places[now + by];
  if (left && right)
    next =
      by > 0
        ? { index: index + 1, left: true, right: joined(others, index + 1) }
        : { index: index - 1, left: joined(others, index - 1), right: true };
  if (!next) return rack;
  const near = others[next.index - 1];
  const after = others[next.index];
  const wanted = near ? end(near) + 2 : after ? after[2] - quarters - 2 : 0;
  // The gap that the tile leaves closes, so that a group it passes through stays one.
  const closed =
    left && right
      ? rack.map((item): Stand =>
          item[1] === own[1] && item[2] > own[2] && inGroup(rack, own, item)
            ? [item[0], item[1], item[2] - quarters]
            : item,
        )
      : rack;
  return insert(closed, tile, own[1], next.index, next, wanted, units) ?? rack;
}
const joined = (others: readonly Stand[], index: number): boolean => {
  const left = others[index - 1];
  const right = others[index];
  return !!left && !!right && end(left) === right[2];
};
function inGroup(rack: Rack, a: Stand, b: Stand): boolean {
  const group = groupsOf(rack).find((tiles) => tiles.includes(a[0]))!;
  return group.includes(b[0]);
}

/** A new tile goes to the right end of the emptiest row, by itself if there is room. */
export function add(rack: Rack, tile: number, units: number, rows = 2): Rack {
  const room = (row: number) => {
    const items = inRow(rack, row);
    const last = items.at(-1);
    return {
      row,
      index: items.length,
      free: units - items.length * quarters,
      x: last ? end(last) + quarters : 0,
    };
  };
  const { row, index, x } = Array.from({ length: rows }, (_, i) =>
    room(i),
  ).reduce((a, b) => (b.free >= a.free ? b : a));
  const alone = { left: false, right: false };
  const next = insert(rack, tile, row, index, alone, x, units);
  return next ?? [...rack, [tile, row, x]];
}

/** The shelf of each group on a rack of three, so that none is cut: null if none was found. */
function share(sizes: readonly number[], units: number): number[] | null {
  const need = (list: readonly number[]) =>
    list.reduce((sum, size) => sum + size * quarters + 1, 0) - 1;
  // In reading order, with the fullest shelf as empty as possible.
  let best: { row: number[]; full: number } | null = null;
  for (let one = 0; one <= sizes.length; one++)
    for (let two = one; two <= sizes.length; two++) {
      const full = Math.max(
        need(sizes.slice(0, one)),
        need(sizes.slice(one, two)),
        need(sizes.slice(two)),
      );
      if (full > units || (best && best.full <= full)) continue;
      const row = sizes.map((_, i) => (i < one ? 0 : i < two ? 1 : 2));
      best = { row, full };
    }
  if (best) return best.row;
  // Otherwise the largest first, wherever there is room.
  const free = [units + 1, units + 1, units + 1];
  const row = sizes.map(() => 0);
  for (const i of sizes
    .map((_, index) => index)
    .sort((a, b) => sizes[b]! - sizes[a]! || a - b)) {
    const size = sizes[i]! * quarters + 1;
    const at = free.findIndex((space) => space >= size);
    if (at < 0) return null;
    free[at]! -= size;
    row[i] = at;
  }
  return row;
}

/** Groups in reading order over all rows, apart where there is room. */
export function flow(
  groups: readonly (readonly number[])[],
  units: number,
  rows = 2,
): Rack {
  const all = groups.filter(({ length }) => length > 0);
  const size = (list: readonly (readonly number[])[]) =>
    list.reduce((sum, { length }) => sum + length * quarters, 0) +
    Math.max(0, list.length - 1);
  const lay = (list: readonly (readonly number[])[], row: number): Stand[] => {
    const free = units - size(list) + Math.max(0, list.length - 1);
    const gap = Math.min(3, Math.floor(free / Math.max(1, list.length - 1)));
    let x = 0;
    return list.flatMap((group) => {
      const stands = group.map((tile, i): Stand => [
        tile,
        row,
        x + i * quarters,
      ]);
      x += group.length * quarters + gap;
      return stands;
    });
  };
  if (rows > 2) {
    const where = share(
      all.map(({ length }) => length),
      units,
    );
    if (where)
      return Array.from({ length: rows }, (_, row) =>
        lay(
          all.filter((_group, i) => where[i] === row),
          row,
        ),
      ).flat();
  }
  // Whole groups only: the split that keeps the first groups on top and the rows most alike.
  let best: { mask: number; cost: number } | null = null;
  const splits = rows > 2 ? 0 : 2 ** Math.min(all.length, 12);
  for (let mask = 0; mask < splits; mask++) {
    const upper = size(all.filter((_, i) => mask & (1 << i)));
    const lower = size(all.filter((_, i) => !(mask & (1 << i))));
    if (upper > units || lower > units) continue;
    // Groups that leave their reading order cost more than uneven rows.
    let swaps = 0;
    for (let i = 1; i < all.length; i++)
      if (mask & (1 << i) && !(mask & (1 << (i - 1)))) swaps++;
    const cost =
      swaps * 100 + Math.abs(upper - lower) + (upper < lower ? 1 : 0);
    if (!best || cost < best.cost) best = { mask, cost };
  }
  if (best && all.length <= 12) {
    const { mask } = best;
    return [
      ...lay(
        all.filter((_, i) => mask & (1 << i)),
        0,
      ),
      ...lay(
        all.filter((_, i) => !(mask & (1 << i))),
        1,
      ),
    ];
  }
  // No split fits: a group runs on in the next row, and if need be small ones move together.
  const count = all.flat().length;
  const part = Math.min(Math.floor(units / quarters), Math.ceil(count / rows));
  let from = 0;
  const shelves: number[][][] = Array.from({ length: rows }, () => []);
  for (const group of all) {
    for (let at = 0; at < group.length;) {
      const row = Math.min(Math.floor(from / part), rows - 1);
      const cut = row < rows - 1 ? (row + 1) * part - from : group.length;
      const piece = group.slice(at, at + cut);
      shelves[row]!.push(piece);
      at += piece.length;
      from += piece.length;
    }
  }
  return shelves.flatMap((list, row) =>
    lay(size(list) <= units ? list : [list.flat()], row),
  );
}

/**
 * A sorted rack of three shelves or of two long ones: the sets whole, then what is loose. Loose
 * groups stay apart while there is room, and otherwise fill the ends of the shelves.
 */
export function sortOut(
  sets: readonly (readonly number[])[],
  loose: readonly (readonly number[])[],
  units: number,
  rows: number,
): Rack {
  const whole = (groups: readonly (readonly number[])[]): Rack | null => {
    const rack = flow(groups, units, rows);
    return groupsOf(rack).length === groups.length ? rack : null;
  };
  const rest = loose.flat();
  const easy =
    whole([...sets, ...loose]) ?? (rest.length ? whole([...sets, rest]) : null);
  if (easy) return easy;
  // One line of whole sets for each shelf, the largest first.
  const shelves: (readonly number[])[][] = Array.from(
    { length: rows },
    () => [],
  );
  const lead: (readonly number[])[] = shelves.map(() => []);
  const tail: (readonly number[])[] = shelves.map(() => []);
  /** Tiles that still find room beside a gap. */
  const room = (row: number) => {
    const list = [lead[row]!, ...shelves[row]!, tail[row]!].filter(
      ({ length }) => length > 0,
    );
    const used = list.flat().length * quarters + list.length;
    return Math.floor((units - used) / quarters);
  };
  for (const set of sets.toSorted((a, b) => b.length - a.length)) {
    const row = shelves.findIndex((_, at) => room(at) >= set.length);
    if (row >= 0) {
      shelves[row]!.push(set);
      continue;
    }
    // It runs on: flush with the end of one shelf and with the beginning of the next.
    const at = shelves.findIndex(
      (_, k) =>
        k < rows - 1 &&
        !tail[k]!.length &&
        !lead[k + 1]!.length &&
        room(k) > 0 &&
        room(k) + room(k + 1) >= set.length,
    );
    if (at < 0) return flow([...sets, rest], units, rows);
    const cut = Math.min(room(at), set.length - 1);
    tail[at] = set.slice(0, cut);
    lead[at + 1] = set.slice(cut);
  }
  const stands = shelves.flatMap((list, row): Stand[] => {
    const line = [lead[row]!, ...list].filter(({ length }) => length > 0);
    const end = tail[row]!;
    const used = [...line, end].flat().length * quarters;
    const gap = Math.min(2, Math.floor((units - used) / (line.length + 1)));
    let x = 0;
    const next = line.flatMap((group) => {
      const from = x;
      x += group.length * quarters + gap;
      return group.map((tile, i): Stand => [tile, row, from + i * quarters]);
    });
    const start = units - end.length * quarters;
    const part = rest.splice(0, Math.floor((start - x) / quarters));
    // The first shelves of a cut set keep a gap before it.
    part.forEach((tile, i) => next.push([tile, row, x + i * quarters]));
    end.forEach((tile, i) => next.push([tile, row, start + i * quarters]));
    return next;
  });
  return rest.reduce<Rack>(
    (rack, tile) => add(rack, tile, units, rows),
    stands,
  );
}

/**
 * What lies together, shelf after shelf. Tiles that end one shelf and begin the next, without room
 * for another between them, belong together too.
 */
export function together(rack: Rack, units: number, rows: number): number[][] {
  const all: number[][] = [];
  let flush = false;
  for (let row = 0; row < rows; row++) {
    const items = inRow(rack, row);
    const groups = groupsOf(items);
    if (flush && items[0]?.[2] === 0) all.at(-1)!.push(...groups.shift()!);
    all.push(...groups);
    const last = items.at(-1);
    flush = !!last && end(last) === units;
  }
  return all;
}

/** The same groups on a rack of another length. */
export function fit(rack: Rack, units: number, rows = 2): Rack {
  return rack.every((item) => end(item) <= units && item[1] < rows)
    ? rack
    : flow(groupsOf(rack), units, rows);
}

/** The rack after the hand changed: what is gone leaves a gap, what is new comes to the end. */
export function follow(
  rack: Rack,
  hand: readonly number[],
  units: number,
  rows = 2,
): Rack {
  const held = new Set(rack.map(([tile]) => tile));
  let next: Rack = rack.filter(([tile]) => hand.includes(tile));
  for (const tile of hand)
    if (!held.has(tile)) next = add(fit(next, units, rows), tile, units, rows);
  return next;
}

/* ---- kept on this device ---- */

const key = 'masa-okey-racks';
export const key101 = 'masa-okey-101-racks';
/** Several people may share the device, and a match in a room can wait beside one here. */
const kept = 8;

function isRack(input: unknown): input is Rack {
  return (
    Array.isArray(input) &&
    input.length <= 22 &&
    input.every(
      (item) =>
        Array.isArray(item) &&
        item.length === 3 &&
        item.every((value) => Number.isInteger(value) && value >= 0) &&
        item[1] <= 2 &&
        item[2] <= 60 - quarters,
    )
  );
}
function load(where: string): Rack[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(where) ?? '[]');
    return Array.isArray(saved) ? saved.filter(isRack) : [];
  } catch {
    return [];
  }
}
/**
 * Every tile exists once, so a rack belongs to a hand if it holds nearly all of it. A new deal or
 * another match never does.
 */
export const belongs = (rack: Rack, hand: readonly number[]) =>
  hand.length > 0 &&
  rack.filter(([tile]) => hand.includes(tile)).length >= hand.length - 2;

export const recall = (hand: readonly number[], where = key): Rack | null =>
  load(where).find((rack) => belongs(rack, hand)) ?? null;

export function keep(rack: Rack, where = key): void {
  const hand = rack.map(([tile]) => tile);
  const others = load(where).filter((other) => !belongs(other, hand));
  try {
    localStorage.setItem(
      where,
      JSON.stringify([rack, ...others].slice(0, kept)),
    );
  } catch {
    // Without storage the arrangement lasts as long as the page.
  }
}
export function forget(hand: readonly number[], where = key): void {
  try {
    localStorage.setItem(
      where,
      JSON.stringify(load(where).filter((rack) => !belongs(rack, hand))),
    );
  } catch {
    // Nothing was kept.
  }
}
