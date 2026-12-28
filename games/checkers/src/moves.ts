/**
 * Turkish draughts movement. Square 0 is a1, 7 is h1, 63 is h8. The board is 64 characters:
 * 'w'/'b' men, 'W'/'B' kings, '.' empty.
 */
export type Seat = 0 | 1;
/** Every square the piece stands on, from the start to the last landing. */
export type Path = readonly number[];

export const startBoard =
  '.'.repeat(8) +
  'w'.repeat(16) +
  '.'.repeat(16) +
  'b'.repeat(16) +
  '.'.repeat(8);

/** Steps are square offsets; opposite directions are negatives of each other. */
const directions = [1, -1, 8, -8] as const;

function step(square: number, direction: number): number {
  if (direction === 1) return square % 8 === 7 ? -1 : square + 1;
  if (direction === -1) return square % 8 === 0 ? -1 : square - 1;
  const next = square + direction;
  return next < 0 || next > 63 ? -1 : next;
}

export function owner(piece: string): number {
  if (piece === '.') return -1;
  return piece === 'w' || piece === 'W' ? 0 : 1;
}

function isKing(piece: string): boolean {
  return piece === 'W' || piece === 'B';
}

/** Men never go backwards. */
function allowed(piece: string): readonly number[] {
  if (isKing(piece)) return directions;
  const backwards = piece === 'w' ? -8 : 8;
  return directions.filter((direction) => direction !== backwards);
}

/**
 * Every complete capture chain of one piece. The board has the moving piece lifted off its start,
 * and each captured piece is removed at once, so later jumps may cross the freed squares.
 */
function chains(
  board: string[],
  piece: string,
  path: number[],
  last: number,
  found: Path[],
): void {
  const from = path[path.length - 1]!;
  let extended = false;
  for (const direction of allowed(piece)) {
    if (direction === -last) continue;
    let target = step(from, direction);
    if (isKing(piece))
      while (target >= 0 && board[target] === '.')
        target = step(target, direction);
    if (target < 0 || owner(board[target]!) !== 1 - owner(piece)) continue;
    const captured = board[target]!;
    board[target] = '.';
    let landing = step(target, direction);
    while (landing >= 0 && board[landing] === '.') {
      extended = true;
      path.push(landing);
      chains(board, piece, path, direction, found);
      path.pop();
      if (!isKing(piece)) break;
      landing = step(landing, direction);
    }
    board[target] = captured;
  }
  if (!extended && path.length > 1) found.push([...path]);
}

/** Number of captured pieces equals the number of jumps in a path. */
export function legalPaths(board: string, turn: Seat): Path[] {
  const squares = board.split('');
  const captures: Path[] = [];
  squares.forEach((piece, from) => {
    if (owner(piece) !== turn) return;
    squares[from] = '.';
    chains(squares, piece, [from], 0, captures);
    squares[from] = piece;
  });
  if (captures.length > 0) {
    const most = captures.reduce((max, path) => Math.max(max, path.length), 0);
    return captures.filter((path) => path.length === most);
  }

  const quiet: Path[] = [];
  squares.forEach((piece, from) => {
    if (owner(piece) !== turn) return;
    for (const direction of allowed(piece)) {
      let to = step(from, direction);
      while (to >= 0 && squares[to] === '.') {
        quiet.push([from, to]);
        if (!isKing(piece)) break;
        to = step(to, direction);
      }
    }
  });
  return quiet;
}

/** Apply a path that `legalPaths` returned. A man ending on the far row becomes a king. */
export function play(board: string, path: Path) {
  const squares = board.split('');
  const from = path[0]!;
  let piece = squares[from]!;
  squares[from] = '.';
  let captured = 0;
  for (let index = 1; index < path.length; index++) {
    const start = path[index - 1]!;
    const stop = path[index]!;
    const sameRank = Math.floor(start / 8) === Math.floor(stop / 8);
    const direction = (sameRank ? 1 : 8) * Math.sign(stop - start);
    for (let at = start + direction; at !== stop; at += direction) {
      if (squares[at] === '.') continue;
      squares[at] = '.';
      captured++;
    }
  }
  const to = path[path.length - 1]!;
  const forwardStep = !isKing(piece) && Math.abs(to - from) >= 8;
  if (piece === 'w' && to >= 56) piece = 'W';
  if (piece === 'b' && to < 8) piece = 'B';
  squares[to] = piece;
  return { board: squares.join(''), captured, forwardStep };
}
