import {
  applyMove,
  colourOf,
  extensions,
  isOkey,
  playsAs,
  points,
  validMeld,
  type Meld,
  type Move,
  type Rack,
  type Row,
} from '@masa/game-okey-101';

/*
 * Reads the rack as people do: tiles that stand side by side are a set. The rules module judges
 * every set; nothing here decides what is allowed.
 */

const meldOf = (
  tiles: readonly number[],
  faces: readonly number[],
  wild: number,
): Meld | null => {
  const meld = { tiles, faces };
  return validMeld(meld, wild) ? meld : null;
};

/** The numbers of a run that starts so low that every tile fits where it stands. */
function runOf(tiles: readonly number[], wild: number): Meld | null {
  const known = tiles.findIndex((tile) => playsAs(tile, wild) !== null);
  if (known < 0) return null;
  const first = playsAs(tiles[known]!, wild)! - known;
  return first < 0 || first > 51
    ? null
    : meldOf(
        tiles,
        tiles.map((_, i) => first + i),
        wild,
      );
}
/** A run whose tiles stand in another order: okeys fill the gaps, then the upper end. */
function sortedRun(tiles: readonly number[], wild: number): Meld | null {
  const okeys = tiles.filter((tile) => playsAs(tile, wild) === null);
  const rest = tiles
    .filter((tile) => playsAs(tile, wild) !== null)
    .sort((a, b) => playsAs(a, wild)! - playsAs(b, wild)!);
  const line: number[] = [];
  for (const tile of rest) {
    const last = line.at(-1);
    if (last !== undefined) {
      const face = playsAs(tile, wild)!;
      let next = playsAs(rest[rest.indexOf(tile) - 1]!, wild)! + 1;
      for (; next < face; next++) {
        const okey = okeys.pop();
        if (okey === undefined) return null;
        line.push(okey);
      }
    }
    line.push(tile);
  }
  while (okeys.length) {
    const upper = runOf([...line, okeys[0]!], wild);
    const okey = okeys.pop()!;
    if (upper || line.length < 2) line.push(okey);
    else line.unshift(okey);
  }
  return runOf(line, wild);
}
function groupOf(tiles: readonly number[], wild: number): Meld | null {
  const known = tiles.find((tile) => playsAs(tile, wild) !== null);
  if (known === undefined || tiles.length > 4) return null;
  const number = playsAs(known, wild)! % 13;
  const free = [0, 13, 26, 39]
    .map((base) => base + number)
    .filter((face) => !tiles.some((tile) => playsAs(tile, wild) === face));
  return meldOf(
    tiles,
    tiles.map((tile) => playsAs(tile, wild) ?? free.shift() ?? 0),
    wild,
  );
}
/** The set that these tiles are, in whatever order they stand. */
export function setOf(tiles: readonly number[], wild: number): Meld | null {
  if (tiles.length < 3) return null;
  // The order on the rack comes first: it says for what an okey stands.
  return (
    runOf(tiles, wild) ??
    runOf([...tiles].reverse(), wild) ??
    groupOf(tiles, wild) ??
    sortedRun(tiles, wild)
  );
}
export function pairOf(tiles: readonly number[], wild: number): Meld | null {
  if (tiles.length !== 2) return null;
  const face = playsAs(tiles[0]!, wild) ?? playsAs(tiles[1]!, wild) ?? wild;
  return meldOf(tiles, [face, face], wild);
}

export interface Reading {
  readonly sets: readonly Meld[];
  /** What the sets count towards 101. */
  readonly total: number;
  readonly pairs: readonly Meld[];
}
/** The best way to cut tiles that touch into sets, or into pairs. Fewer and longer sets win a tie. */
function cut(
  tiles: readonly number[],
  read: (part: readonly number[]) => Meld | null,
  longest: number,
): Meld[] {
  type Best = { readonly worth: number; readonly melds: readonly Meld[] };
  const best: Best[] = [{ worth: 0, melds: [] }];
  for (let end = 1; end <= tiles.length; end++) {
    let next = best[end - 1]!;
    for (let from = Math.max(0, end - longest); from < end - 1; from++) {
      const meld = read(tiles.slice(from, end));
      if (!meld) continue;
      const worth = best[from]!.worth + points(meld) * 100 + 99;
      const melds = [...best[from]!.melds, meld];
      if (worth > next.worth + (melds.length - next.melds.length) * 100)
        next = { worth, melds };
    }
    best.push(next);
  }
  return [...best.at(-1)!.melds];
}
export function readRack(
  groups: readonly (readonly number[])[],
  wild: number,
): Reading {
  const sets = groups.flatMap((group) =>
    cut(group, (part) => setOf(part, wild), 13),
  );
  return {
    sets,
    total: sets.reduce((sum, meld) => sum + points(meld), 0),
    pairs: groups.flatMap((group) =>
      cut(group, (part) => pairOf(part, wild), 2),
    ),
  };
}

/* ---- where a tile fits on the table ---- */

export interface Fit {
  readonly row: number;
  readonly move: Move;
  /** At which end of the set, or on which of its tiles, the tile goes. */
  readonly at: 'start' | 'end' | number;
}
const isRun = (row: Row) =>
  colourOf(row.faces[0]!) === colourOf(row.faces[1]!) && row.faces.length > 2;

export function fits(rack: Rack, tile: number, wild: number): Fit[] {
  const face = playsAs(tile, wild);
  const all: Fit[] = [];
  rack.rows.forEach((row, index) => {
    const ends = extensions(row, wild).filter(
      (end) => face === null || end === face,
    );
    // An okey can go to either end of a run; which missing colour it is makes no difference.
    for (const end of isRun(row) ? ends : ends.slice(0, 1))
      all.push({
        row: index,
        at: isRun(row) && end < row.faces[0]! ? 'start' : 'end',
        move: { type: 'add', row: index, tile, face: end },
      });
    row.tiles.forEach((joker, at) => {
      if (isOkey(joker, wild) && row.faces[at] === face)
        all.push({
          row: index,
          at,
          move: { type: 'swap', row: index, tile, joker },
        });
    });
  });
  return all.filter(({ move }) => applyMove(rack, move, 0, wild) !== null);
}

/** A tile by the number and colour that it stands for in a laid set. */
export const standsFor = (row: Row, at: number, wild: number) =>
  isOkey(row.tiles[at]!, wild) ? row.faces[at]! : null;
