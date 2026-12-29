import {
  chess,
  inCheck,
  legalActions,
  type ChessEvent,
  type ChessView,
  type Move,
} from '@masa/game-chess';
import { squareName } from '../../art/squares';

/**
 * A move as chess players write it. `letters` are the first letters of knight, bishop, rook, queen
 * and king in the language of the reader.
 */
export function writeMove(
  before: ChessView,
  after: ChessView,
  { from, to, promotion }: Move,
  letters: string,
): string {
  const letter = (kind: string) => letters['nbrqk'.indexOf(kind)] ?? '';
  const piece = before.board[from]!;
  const kind = piece.toLowerCase();
  const check = !inCheck(after)
    ? ''
    : after.end?.reason === 'checkmate'
      ? '#'
      : '+';
  if (kind === 'k' && Math.abs(from - to) === 2)
    return (to > from ? 'O-O' : 'O-O-O') + check;

  const takes =
    before.board[to] !== '.' || (kind === 'p' && from % 8 !== to % 8);
  let origin = '';
  if (kind === 'p') origin = takes ? squareName(from)[0]! : '';
  else {
    const twins = legalActions(before).flatMap((action) =>
      action.type === 'move' &&
      action.to === to &&
      action.from !== from &&
      before.board[action.from] === piece
        ? action.from
        : [],
    );
    if (twins.length > 0) {
      const [file, rank] = squareName(from);
      if (twins.every((twin) => twin % 8 !== from % 8)) origin = file!;
      else if (twins.every((twin) => twin >> 3 !== from >> 3)) origin = rank!;
      else origin = file! + rank!;
    }
  }
  return (
    letter(kind) +
    origin +
    (takes ? 'x' : '') +
    squareName(to) +
    (promotion ? `=${letter(promotion)}` : '') +
    check
  );
}

/** Every move of a match from its first one, as `writeMove` writes it. */
export function writeGame(
  events: readonly ChessEvent[],
  letters: string,
): { white: boolean; text: string }[] {
  const written = [];
  let view = chess.project(
    chess.create({ players: ['white', 'black'] }, null),
    { kind: 'player', playerId: 'white' },
  );
  for (const event of events) {
    const after = follow(view, event);
    if (event.action.type === 'move')
      written.push({
        white: view.turn === 0,
        text: writeMove(view, after, event.action, letters),
      });
    view = after;
  }
  return written;
}

/** The next view after an event, by the game's own rules. */
export const follow = (view: ChessView, event: ChessEvent): ChessView =>
  chess.reduceView(view, event, 0);
