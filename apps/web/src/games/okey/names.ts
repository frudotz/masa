import {
  colourOf,
  faceCount,
  isFalseJoker,
  numberOf,
  type Colour,
} from '@masa/game-okey';
import type { MessageKey } from '@masa/i18n';
import type { TileFace } from '../../art/okey';

export type Translate = (
  key: MessageKey,
  params?: Readonly<Record<string, string | number>>,
) => string;

const colourNames = {
  red: 'okeyRed',
  yellow: 'okeyYellow',
  blue: 'okeyBlue',
  black: 'okeyBlack',
} as const satisfies Record<Colour, MessageKey>;

export function faceOfTile(tile: number): TileFace {
  if (isFalseJoker(tile)) return 'joker';
  const face = tile % faceCount;
  return { colour: colourOf(face), number: numberOf(face) };
}

/** "kırmızı 5", "sahte okey", or "okey, kırmızı 6" for the wild tile of this hand. */
export function tileName(t: Translate, tile: number, okey?: number): string {
  const face = faceOfTile(tile);
  if (face === 'joker') return t('okeyFalseJoker');
  const name = t('okeyFace', {
    colour: t(colourNames[face.colour]),
    number: face.number,
  });
  return tile % faceCount === okey ? t('okeyWild', { tile: name }) : name;
}
