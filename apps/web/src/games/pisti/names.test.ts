import { cards, cardPoints } from '@masa/game-pisti';
import { translate } from '@masa/i18n';
import { expect, test } from 'vitest';
import {
  cardName,
  openHeap,
  scatter,
  sideNames,
  sidesFor,
  type Translate,
} from './names';

const tr: Translate = (key, params) => translate('tr', key, params);
const en: Translate = (key, params) => translate('en', key, params);
const pack = cards.map((_, id) => id);
const four = ['Ada', 'Derya', 'Nazlı', 'Mehmetcan'];

test('every card has its own name in both languages', () => {
  expect(cardName(tr, 0)).toBe('maça ası');
  expect(cardName(tr, 23)).toBe('kupa valesi');
  expect(cardName(tr, 35)).toBe('karo 10');
  expect(cardName(en, 51)).toBe('king of clubs');
  for (const t of [tr, en])
    expect(new Set(pack.map((card) => cardName(t, card))).size).toBe(52);
});

test('the sheet says who is meant, own side first', () => {
  expect(sideNames(tr, ['Ada', 'Derya'], 1)).toEqual(['Rakip', 'Sen']);
  expect(sideNames(tr, four, 2)).toEqual(['Biz', 'Onlar']);
  expect(sideNames(tr, four, 3)).toEqual(['Onlar', 'Biz']);
  expect([0, 1, 2, 3, null].map(sidesFor)).toEqual([
    [0, 1],
    [1, 0],
    [0, 1],
    [1, 0],
    [0, 1],
  ]);
  // On a shared device both sides read the same sheet.
  const [one, other] = sideNames(tr, four, 1, true);
  expect(one).toBe('Ada, Nazlı');
  expect(other).toMatch(/^Derya, Me/);
});

test('an opened heap shows every card once: pişti cards, points, the others', () => {
  const { items, others, wide } = openHeap(pack, [6, 45]);
  expect(items.slice(0, 2)).toEqual([
    { card: 6, cross: true },
    { card: 45, cross: true },
  ]);
  const plain = items.slice(2).map(({ card }) => card);
  expect(plain).toHaveLength(10);
  expect(plain.every((card) => cardPoints(card) > 0)).toBe(true);
  // The ten of diamonds is worth most.
  expect(plain[0]).toBe(35);
  expect(items.length + others).toBe(52);
  expect(wide).toBeGreaterThan(4);
  expect(openHeap([], [])).toMatchObject({ items: [], others: 0 });
  // A jack that made a pişti lies crosswise only.
  expect(openHeap([10, 23], [10]).items).toEqual([
    { card: 10, cross: true },
    { card: 23, cross: false },
  ]);
});

test('a card always comes to lie in the same way, near the middle', () => {
  for (const card of [...pack, -1, -2, -3]) {
    const at = scatter(card);
    expect(at).toEqual(scatter(card));
    expect(Math.abs(at.x)).toBeLessThanOrEqual(0.24);
    expect(Math.abs(at.y)).toBeLessThanOrEqual(0.17);
    expect(Math.abs(at.turn)).toBeLessThanOrEqual(17);
  }
});
