import type { Okey101View } from '@masa/game-okey-101';

/*
 * The score sheet, a line for every hand, as somebody at the table keeps it. The rules only know
 * the totals, so each device writes the lines down for itself. A line that this device has not
 * seen is part of the first one, "Önceki": the totals are always those of the rules.
 */
type Table = Okey101View['table'];

export interface Line {
  readonly hand: number;
  readonly points: readonly number[];
  /** The part of the points that are fines. */
  readonly fines: readonly number[];
  /** All points up to here. They tell the lines of this match from those of another. */
  readonly total: readonly number[];
}
export interface Sheet {
  readonly names: string;
  readonly lines: readonly Line[];
}
const key = 'masa-okey-101-sheet';
const kept = 4;

const isNumbers = (input: unknown): input is number[] =>
  Array.isArray(input) && input.length === 4 && input.every(Number.isInteger);
function isSheet(input: unknown): input is Sheet {
  const { names, lines } = (input ?? {}) as Partial<Sheet>;
  return (
    typeof names === 'string' &&
    Array.isArray(lines) &&
    lines.length <= 100 &&
    lines.every(
      (line: Partial<Line> | null) =>
        Number.isInteger(line?.hand) &&
        isNumbers(line?.points) &&
        isNumbers(line?.fines) &&
        isNumbers(line?.total),
    )
  );
}
function load(): Sheet[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(saved) ? saved.filter(isSheet) : [];
  } catch {
    return [];
  }
}

const none = [0, 0, 0, 0];
const equal = (a: readonly number[], b: readonly number[]) =>
  a.every((value, i) => value === b[i]);

/** The lines that belong to this table, with whatever is missing before them in one. */
export function linesFor(saved: readonly Line[], table: Table): Line[] {
  const { hand, result, fines, scores } = table;
  const counted = result && result.reason !== 'all-pairs' ? result : null;
  const before = counted
    ? scores.map((score, seat) => score - counted.points[seat]!)
    : scores;
  const old = saved.filter((line) => line.hand < hand);
  const lines =
    equal(old.at(-1)?.total ?? none, before) && (old.length > 0 || hand === 1)
      ? old
      : equal(before, none)
        ? []
        : [{ hand: 0, points: before, fines: none, total: before }];
  return counted
    ? [...lines, { hand, points: counted.points, fines, total: scores }]
    : lines;
}

/** The lines for this table. A counted hand is written down on the way. */
export function readSheet(names: readonly string[], table: Table): Line[] {
  const who = names.join('\n');
  const all = load();
  const saved = all.find((sheet) => sheet.names === who)?.lines ?? [];
  const lines = linesFor(saved, table);
  if (table.result)
    try {
      const others = all.filter((other) => other.names !== who);
      const sheets = [{ names: who, lines }, ...others].slice(0, kept);
      localStorage.setItem(key, JSON.stringify(sheets));
    } catch {
      // Without storage the sheet has the sum and the last hand.
    }
  return lines;
}
