/*
 * How the tiles stand on the player's own rack. Places are counted in quarters of a tile, because on
 * a phone a row holds eight tiles of 44 px and only three quarters of a tile to keep them apart.
 * Tiles that touch are one group. Nothing here is ever sent.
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
  return [0, 1].flatMap((row) => {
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

/** A new tile goes to the right end of the emptier row, by itself if there is room. */
export function add(rack: Rack, tile: number, units: number): Rack {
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
  const [upper, lower] = [room(0), room(1)];
  const { row, index, x } = lower.free >= upper.free ? lower : upper;
  const alone = { left: false, right: false };
  const next = insert(rack, tile, row, index, alone, x, units);
  return next ?? [...rack, [tile, row, x]];
}

/** Groups in reading order over both rows, apart where there is room. */
export function flow(
  groups: readonly (readonly number[])[],
  units: number,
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
  // Whole groups only: the split that keeps the first groups on top and the rows most alike.
  let best: { mask: number; cost: number } | null = null;
  for (let mask = 0; mask < 2 ** Math.min(all.length, 12); mask++) {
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
  // No split fits: one group runs on in the lower row, and if need be small ones move together.
  const count = all.flat().length;
  const half = Math.min(Math.floor(units / quarters), Math.ceil(count / 2));
  let from = 0;
  const rows: number[][][] = [[], []];
  for (const group of all) {
    const cut = Math.min(Math.max(half - from, 0), group.length);
    if (cut > 0) rows[0]!.push(group.slice(0, cut));
    if (cut < group.length) rows[1]!.push(group.slice(cut));
    from += group.length;
  }
  return rows.flatMap((list, row) =>
    lay(size(list) <= units ? list : [list.flat()], row),
  );
}

/** The same groups on a rack of another length. */
export function fit(rack: Rack, units: number): Rack {
  return rack.every((item) => end(item) <= units)
    ? rack
    : flow(groupsOf(rack), units);
}

/** The rack after the hand changed: what is gone leaves a gap, what is new comes to the end. */
export function follow(
  rack: Rack,
  hand: readonly number[],
  units: number,
): Rack {
  const held = new Set(rack.map(([tile]) => tile));
  let next: Rack = rack.filter(([tile]) => hand.includes(tile));
  for (const tile of hand)
    if (!held.has(tile)) next = add(fit(next, units), tile, units);
  return next;
}

/* ---- kept on this device ---- */

const key = 'masa-okey-racks';
/** Several people may share the device, and a match in a room can wait beside one here. */
const kept = 8;

function isRack(input: unknown): input is Rack {
  return (
    Array.isArray(input) &&
    input.length <= 15 &&
    input.every(
      (item) =>
        Array.isArray(item) &&
        item.length === 3 &&
        item.every((value) => Number.isInteger(value) && value >= 0) &&
        item[1] <= 1 &&
        item[2] <= wide - quarters,
    )
  );
}
function load(): Rack[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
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

export const recall = (hand: readonly number[]): Rack | null =>
  load().find((rack) => belongs(rack, hand)) ?? null;

export function keep(rack: Rack): void {
  const hand = rack.map(([tile]) => tile);
  const others = load().filter((other) => !belongs(other, hand));
  try {
    localStorage.setItem(key, JSON.stringify([rack, ...others].slice(0, kept)));
  } catch {
    // Without storage the arrangement lasts as long as the page.
  }
}
export function forget(hand: readonly number[]): void {
  try {
    localStorage.setItem(
      key,
      JSON.stringify(load().filter((rack) => !belongs(rack, hand))),
    );
  } catch {
    // Nothing was kept.
  }
}
