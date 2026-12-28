/**
 * Board and movement rules. Square 0 is a1, 7 is h1, 63 is h8. The board is 64 characters:
 * FEN piece letters (upper case is White) and '.' for an empty square.
 */
export type Seat = 0 | 1;
export type Promotion = 'q' | 'r' | 'b' | 'n';
export type Move = {
  readonly from: number;
  readonly to: number;
  readonly promotion?: Promotion;
};
export type Position = {
  readonly board: string;
  readonly turn: Seat;
  /** Bits: 1 White short, 2 White long, 4 Black short, 8 Black long. */
  readonly castling: number;
  /** En passant target square, set only while such a capture is legal; otherwise -1. */
  readonly ep: number;
};

export const startPosition: Position = {
  board: 'RNBQKBNR' + 'PPPPPPPP' + '.'.repeat(32) + 'pppppppp' + 'rnbqkbnr',
  turn: 0,
  castling: 15,
  ep: -1,
};

type Step = readonly [file: number, rank: number];
const straight: readonly Step[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
const diagonal: readonly Step[] = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];
const all: readonly Step[] = [...straight, ...diagonal];
const jumps: readonly Step[] = [
  [1, 2],
  [2, 1],
  [2, -1],
  [1, -2],
  [-1, -2],
  [-2, -1],
  [-2, 1],
  [-1, 2],
];
const promotions: readonly Promotion[] = ['q', 'r', 'b', 'n'];

function offset(square: number, [file, rank]: Step): number {
  const x = (square % 8) + file;
  const y = Math.floor(square / 8) + rank;
  return x < 0 || x > 7 || y < 0 || y > 7 ? -1 : y * 8 + x;
}

/** The seat that owns a piece letter, or -1 for an empty square. */
export function owner(piece: string): number {
  if (piece === '.') return -1;
  return piece < 'a' ? 0 : 1;
}

function letter(seat: Seat, kind: string): string {
  return seat === 0 ? kind.toUpperCase() : kind;
}

function attacked(board: readonly string[], square: number, by: Seat): boolean {
  const has = (from: number, kind: string) =>
    from >= 0 && board[from] === letter(by, kind);
  const back = by === 0 ? -1 : 1;
  if (has(offset(square, [1, back]), 'p')) return true;
  if (has(offset(square, [-1, back]), 'p')) return true;
  if (jumps.some((step) => has(offset(square, step), 'n'))) return true;
  if (all.some((step) => has(offset(square, step), 'k'))) return true;
  return all.some((step, index) => {
    let from = offset(square, step);
    while (from >= 0 && board[from] === '.') from = offset(from, step);
    return has(from, 'q') || has(from, index < 4 ? 'r' : 'b');
  });
}

export function inCheck(position: Position, seat = position.turn): boolean {
  const board = position.board.split('');
  const king = board.indexOf(letter(seat, 'k'));
  return attacked(board, king, seat === 0 ? 1 : 0);
}

function moved(
  { board, turn, ep }: Position,
  { from, to, promotion }: Move,
): string[] {
  const next = board.split('');
  const piece = next[from]!;
  next[from] = '.';
  next[to] = promotion ? letter(turn, promotion) : piece;
  const kind = piece.toLowerCase();
  if (kind === 'p' && to === ep) next[to + (turn === 0 ? -8 : 8)] = '.';
  if (kind === 'k' && Math.abs(to - from) === 2) {
    const rook = to > from ? from + 3 : from - 4;
    next[(from + to) / 2] = next[rook]!;
    next[rook] = '.';
  }
  return next;
}

function pseudoMoves(position: Position): Move[] {
  const { turn, ep } = position;
  const board = position.board.split('');
  const moves: Move[] = [];
  const forward = turn === 0 ? 1 : -1;
  const add = (from: number, to: number) => moves.push({ from, to });
  const addPawn = (from: number, to: number) => {
    if (to >= 8 && to < 56) return add(from, to);
    for (const promotion of promotions) moves.push({ from, to, promotion });
  };

  board.forEach((piece, from) => {
    if (owner(piece) !== turn) return;
    const kind = piece.toLowerCase();
    if (kind === 'p') {
      const one = offset(from, [0, forward]);
      if (board[one] === '.') {
        addPawn(from, one);
        const home = Math.floor(from / 8) === (turn === 0 ? 1 : 6);
        const two = one + forward * 8;
        if (home && board[two] === '.') add(from, two);
      }
      for (const file of [-1, 1]) {
        const to = offset(from, [file, forward]);
        if (to < 0) continue;
        const enemy = owner(board[to]!) === 1 - turn;
        if (enemy || to === ep) addPawn(from, to);
      }
      return;
    }
    const slides = kind === 'q' || kind === 'r' || kind === 'b';
    const steps =
      kind === 'n'
        ? jumps
        : kind === 'r'
          ? straight
          : kind === 'b'
            ? diagonal
            : all;
    for (const step of steps) {
      let to = offset(from, step);
      while (to >= 0 && owner(board[to]!) !== turn) {
        add(from, to);
        if (!slides || board[to] !== '.') break;
        to = offset(to, step);
      }
    }
  });

  const enemy: Seat = turn === 0 ? 1 : 0;
  const home = turn === 0 ? 4 : 60;
  const rights = position.castling >> (turn * 2);
  const empty = (...squares: number[]) =>
    squares.every((square) => board[square] === '.');
  const safe = (...squares: number[]) =>
    squares.every((square) => !attacked(board, square, enemy));
  if (board[home] === letter(turn, 'k')) {
    const rook = letter(turn, 'r');
    if (
      rights & 1 &&
      board[home + 3] === rook &&
      empty(home + 1, home + 2) &&
      safe(home, home + 1, home + 2)
    )
      add(home, home + 2);
    if (
      rights & 2 &&
      board[home - 4] === rook &&
      empty(home - 1, home - 2, home - 3) &&
      safe(home, home - 1, home - 2)
    )
      add(home, home - 2);
  }
  return moves;
}

export function legalMoves(position: Position): Move[] {
  const enemy: Seat = position.turn === 0 ? 1 : 0;
  const king = letter(position.turn, 'k');
  return pseudoMoves(position).filter((move) => {
    const next = moved(position, move);
    return !attacked(next, next.indexOf(king), enemy);
  });
}

/** Rights that survive a move touching this square. */
function kept(square: number): number {
  switch (square) {
    case 0:
      return ~2;
    case 4:
      return ~3;
    case 7:
      return ~1;
    case 56:
      return ~8;
    case 60:
      return ~12;
    case 63:
      return ~4;
    default:
      return ~0;
  }
}

/** Apply a move that `legalMoves` returned. */
export function play(position: Position, move: Move): Position {
  const { from, to } = move;
  const pawn = position.board[from]!.toLowerCase() === 'p';
  const next: Position = {
    board: moved(position, move).join(''),
    turn: position.turn === 0 ? 1 : 0,
    castling: position.castling & kept(from) & kept(to),
    ep: -1,
  };
  if (!pawn || Math.abs(to - from) !== 16) return next;
  const passed = { ...next, ep: (from + to) / 2 };
  const capturable = legalMoves(passed).some(
    (reply) =>
      reply.to === passed.ep && passed.board[reply.from]!.toLowerCase() === 'p',
  );
  return capturable ? passed : next;
}

/** Exact, short key for repetition: two positions are the same only if all four parts match. */
export function positionKey({ board, turn, castling, ep }: Position): string {
  const squares = board.replace(/\.+/g, (run) => String(run.length));
  return `${squares} ${turn} ${castling} ${ep}`;
}

/** No sequence of legal moves can mate: bare kings, one minor piece, or bishops on one colour. */
export function insufficientMaterial(board: string): boolean {
  let knights = 0;
  const bishopColours = new Set<number>();
  let bishops = 0;
  for (let square = 0; square < 64; square++) {
    const kind = board[square]!.toLowerCase();
    if (kind === 'p' || kind === 'r' || kind === 'q') return false;
    if (kind === 'n') knights++;
    if (kind === 'b') {
      bishops++;
      bishopColours.add(((square % 8) + Math.floor(square / 8)) % 2);
    }
  }
  if (knights === 0) return bishopColours.size < 2;
  return knights === 1 && bishops === 0;
}
