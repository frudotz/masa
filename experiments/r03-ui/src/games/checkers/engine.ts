export type Player = 1 | 2;

export interface Piece {
  readonly owner: Player;
  readonly king: boolean;
}

export interface Move {
  readonly from: number;
  readonly to: number;
  readonly captured: number | null;
}

export interface MoveRecord {
  readonly player: Player;
  readonly from: number;
  readonly to: number;
  readonly captured: boolean;
}

export interface BoardState {
  readonly cells: ReadonlyArray<Piece | null>;
  readonly turn: Player;
  readonly moves: ReadonlyArray<MoveRecord>;
  readonly winner: Player | null;
}

const FILES = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] as const;

export function indexToCoord(index: number): string {
  const row = Math.floor(index / 8);
  const col = index % 8;
  const file = FILES[col] ?? 'A';
  return `${file}${8 - row}`;
}

export function isDarkSquare(index: number): boolean {
  const row = Math.floor(index / 8);
  const col = index % 8;
  return (row + col) % 2 === 1;
}

export function createInitialBoard(): BoardState {
  const cells: Array<Piece | null> = Array.from({ length: 64 }, () => null);
  for (let row = 0; row < 8; row += 1) {
    for (let col = 0; col < 8; col += 1) {
      if ((row + col) % 2 !== 1) continue;
      const idx = row * 8 + col;
      if (row <= 2) {
        cells[idx] = { owner: 2, king: false };
      } else if (row >= 5) {
        cells[idx] = { owner: 1, king: false };
      }
    }
  }
  return {
    cells,
    turn: 1,
    moves: [],
    winner: null
  };
}

export function getLegalMovesForSquare(state: BoardState, from: number): ReadonlyArray<Move> {
  if (state.winner !== null) return [];
  const piece = state.cells[from];
  if (!piece || piece.owner !== state.turn) return [];

  const row = Math.floor(from / 8);
  const col = from % 8;
  const rowDirs = piece.king ? [-1, 1] : piece.owner === 1 ? [-1] : [1];
  const colDirs = [-1, 1];

  const moves: Move[] = [];
  for (const dr of rowDirs) {
    for (const dc of colDirs) {
      const nr = row + dr;
      const nc = col + dc;
      if (nr < 0 || nr > 7 || nc < 0 || nc > 7) continue;
      const nextIdx = nr * 8 + nc;
      const occupant = state.cells[nextIdx];
      if (!occupant) {
        moves.push({ from, to: nextIdx, captured: null });
      } else if (occupant.owner !== piece.owner) {
        const jr = nr + dr;
        const jc = nc + dc;
        if (jr >= 0 && jr <= 7 && jc >= 0 && jc <= 7) {
          const jumpIdx = jr * 8 + jc;
          if (!state.cells[jumpIdx]) {
            moves.push({ from, to: jumpIdx, captured: nextIdx });
          }
        }
      }
    }
  }
  return moves;
}

export function applyMove(state: BoardState, move: Move): BoardState {
  const piece = state.cells[move.from];
  if (!piece || piece.owner !== state.turn) return state;

  const nextCells = state.cells.slice();
  nextCells[move.from] = null;
  if (move.captured !== null) {
    nextCells[move.captured] = null;
  }

  const targetRow = Math.floor(move.to / 8);
  const promoted =
    piece.king ||
    (piece.owner === 1 && targetRow === 0) ||
    (piece.owner === 2 && targetRow === 7);

  nextCells[move.to] = { owner: piece.owner, king: promoted };

  const nextTurn: Player = state.turn === 1 ? 2 : 1;
  const remainingOpponent = nextCells.some((cell) => cell?.owner === nextTurn);
  const winner: Player | null = remainingOpponent ? null : state.turn;

  return {
    cells: nextCells,
    turn: nextTurn,
    moves: [
      ...state.moves,
      {
        player: state.turn,
        from: move.from,
        to: move.to,
        captured: move.captured !== null
      }
    ],
    winner
  };
}
