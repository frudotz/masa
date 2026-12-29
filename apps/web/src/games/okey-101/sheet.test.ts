import { expect, test } from 'vitest';
import type { Okey101View } from '@masa/game-okey-101';
import { linesFor, type Line } from './sheet';

type Table = Okey101View['table'];
const table = (
  hand: number,
  scores: number[],
  points: number[] | null = null,
  reason = 'finish',
) =>
  ({
    hand,
    scores,
    fines: [0, 101, 0, 0],
    result: points && { points, reason },
  }) as unknown as Table;

test('the sheet has a line for every hand of this match', () => {
  expect(linesFor([], table(1, [0, 0, 0, 0]))).toEqual([]);
  let lines = linesFor(
    [],
    table(1, [-101, 303, 20, 202], [-101, 303, 20, 202]),
  );
  expect(lines.map(({ hand }) => hand)).toEqual([1]);
  expect(linesFor(lines, table(2, [-101, 303, 20, 202]))).toEqual(lines);
  lines = linesFor(lines, table(2, [101, 404, 40, 404], [202, 101, 20, 202]));
  expect(lines.map(({ hand }) => hand)).toEqual([1, 2]);
  // Drawn again from the same result nothing doubles.
  expect(
    linesFor(lines, table(2, [101, 404, 40, 404], [202, 101, 20, 202])),
  ).toEqual(lines);
  // A void hand is no line.
  expect(
    linesFor(lines, table(3, [101, 404, 40, 404], [0, 0, 0, 0], 'all-pairs')),
  ).toEqual(lines);
});

test('what this device has not seen is one sum, and old sheets do not mix in', () => {
  const old: Line[] = [
    { hand: 1, points: [1, 2, 3, 4], fines: [0, 0, 0, 0], total: [1, 2, 3, 4] },
    { hand: 2, points: [1, 2, 3, 4], fines: [0, 0, 0, 0], total: [2, 4, 6, 8] },
  ];
  const first = linesFor(old, table(1, [5, 5, 5, 5], [5, 5, 5, 5]));
  expect(first.map(({ hand }) => hand)).toEqual([1]);
  const third = linesFor(old, table(3, [9, 9, 9, 9], [5, 5, 5, 5]));
  expect(third.map(({ hand, points }) => [hand, points[0]])).toEqual([
    [0, 4],
    [3, 5],
  ]);
  expect(linesFor(old, table(3, [9, 9, 9, 9]))).toMatchObject([
    { hand: 0, points: [9, 9, 9, 9] },
  ]);
  const next = linesFor(third, table(4, [10, 10, 10, 10], [1, 1, 1, 1]));
  expect(next.map(({ hand }) => hand)).toEqual([0, 3, 4]);
});
