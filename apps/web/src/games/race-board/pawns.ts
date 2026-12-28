import { cornerOf, type RaceView } from '@masa/game-race-board';
import type { Pawn } from '../../art/RaceBoard.svelte';

/** A pawn on the board. The rules only know the progress of each seat's pawns, not who is who. */
export interface SeatPawn extends Pawn {
  readonly seat: number;
}

export const pawnsOf = ({ players, pawns }: RaceView): SeatPawn[] =>
  pawns.flatMap((group, seat) =>
    group.map((progress, place) => ({
      id: `${seat}-${place}`,
      seat,
      corner: cornerOf(seat, players.length),
      progress,
      place,
    })),
  );

/** Names by corner, for the board. */
export function namesByCorner(names: readonly string[]): string[] {
  const corners: string[] = [];
  names.forEach((name, seat) => {
    corners[cornerOf(seat, names.length)] = name;
  });
  return corners;
}
