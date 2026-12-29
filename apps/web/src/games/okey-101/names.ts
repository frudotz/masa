import { faceCount, type Row } from '@masa/game-okey-101';
import { shortName } from '../../art/draw';
import { tileName, type Translate } from '../okey/names';
import { standsFor } from './read';

/** "kırmızı 4, kırmızı 5, kırmızı 6 yerine okey". */
export function setName(t: Translate, row: Row, wild: number): string {
  return row.tiles
    .map((tile, i) => {
      const face = standsFor(row, i, wild);
      return face === null
        ? tileName(t, tile)
        : t('okey101Instead', { tile: tileName(t, face % faceCount) });
    })
    .join(', ');
}

export const signed = (points: number): string =>
  points < 0 ? `−${-points}` : `${points}`;

/** A name for a narrow place. "Masa Bot 3" becomes "Bot 3", so that three bots stay apart. */
export const briefName = (name: string, limit: number): string => {
  const tail = name.length > limit && /\S+ \d+$/.exec(name)?.[0];
  return tail && tail.length <= limit ? tail : shortName(name, limit);
};
