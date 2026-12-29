import { layoutFor, legalActions } from './game';
import type { OkeyAction, OkeyView } from './game';
import { count, shapesWith } from './sets';
import type { Count } from './sets';
import { faceCount, isFalseJoker, isOkey, okeyFace, playsAs } from './tiles';

// Worth of a hand tile: inside a finished set, or waiting for one more.
const complete = 10;
const waiting = 2.5;
// Seven pairs on the same scale: behind sets until about five pairs.
const pair = 24;
const pairHandicap = 40;

/** Copies of each face that the player has not seen. */
function unseen({ table, hand }: OkeyView): number[] {
  const live = new Array<number>(faceCount).fill(2);
  const okey = okeyFace(table.indicator);
  for (const tile of [...hand, table.indicator, ...table.discards.flat()]) {
    // A false joker is not one of the two numbered copies of the okey.
    if (!isFalseJoker(tile)) live[tile % faceCount]!--;
  }
  live[okey] = Math.max(0, live[okey]!);
  return live;
}

/** The best split of the hand into sets and two-tile waits. */
function setValue({ faces, wild }: Count, live: readonly number[]): number {
  const memo = new Map<string, number>();
  function wait(a: number, b: number): number {
    let copies = 0;
    if (a % 13 === b % 13) {
      if (a === b) return 0;
      for (let face = a % 13; face < faceCount; face += 13)
        if (face !== a && face !== b) copies += live[face]!;
    } else {
      const base = a - (a % 13);
      if (base !== b - (b % 13)) return 0;
      for (const shape of shapesWith[a]!)
        if (shape.length === 3 && shape.includes(b)) {
          const third = shape.find((face) => face !== a && face !== b)!;
          if (((third / 13) | 0) === base / 13) copies += live[third]!;
        }
    }
    return copies ? 2 * waiting + copies / 2 : 0;
  }
  function best(from: number, wilds: number): number {
    let first = from;
    while (first < faceCount && !faces[first]) first++;
    if (first === faceCount) return wilds * complete;
    const key = `${faces.join('')}/${wilds}`;
    const known = memo.get(key);
    if (known !== undefined) return known;
    // Leave one copy loose.
    faces[first]!--;
    let value = best(first, wilds);
    faces[first]!++;
    for (const shape of shapesWith[first]!) {
      const used: number[] = [];
      for (const face of shape)
        if (faces[face]) {
          faces[face]!--;
          used.push(face);
        }
      const missing = shape.length - used.length;
      // A set that leaves a present tile out is never better than one using it.
      if (missing <= wilds)
        value = Math.max(
          value,
          shape.length * complete + best(first, wilds - missing),
        );
      for (const face of used) faces[face]!++;
    }
    faces[first]!--;
    for (let other = first + 1; other < faceCount; other++) {
      if (!faces[other]) continue;
      const worth = wait(first, other);
      if (!worth) continue;
      faces[other]!--;
      value = Math.max(value, worth + best(first, wilds));
      faces[other]!++;
    }
    faces[first]!++;
    memo.set(key, value);
    return value;
  }
  return best(0, wild);
}

/** Worth of going for seven pairs instead. */
function pairValue({ faces, wild }: Count, live: readonly number[]): number {
  let pairs = 0;
  let singles = 0;
  let hope = 0;
  for (let face = 0; face < faceCount; face++) {
    pairs += faces[face]! >> 1;
    if (faces[face]! % 2) {
      singles++;
      hope += live[face]!;
    }
  }
  const matched = Math.min(wild, singles);
  pairs += matched + ((wild - matched) >> 1);
  return pairs * pair - pairHandicap + hope / 4;
}

function handValue(
  hand: readonly number[],
  okey: number,
  live: readonly number[],
): number {
  const counted = count(hand, okey);
  return Math.max(setValue(counted, live), pairValue(counted, live));
}

/** How much the tile may help the next player, from what they did in public. */
function danger({ table, seat }: OkeyView, tile: number): number {
  const okey = okeyFace(table.indicator);
  const next = (seat! + 1) % table.players.length;
  const face = playsAs(tile, okey);
  if (face === null) return 100;
  function near(other: number) {
    const b = playsAs(other, okey);
    if (b === null) return 0;
    if (b === face) return 3;
    if (b % 13 === face! % 13) return 2;
    const gap = Math.abs(b - face!);
    return ((b / 13) | 0) === ((face! / 13) | 0) && gap <= 2 ? 3 - gap : 0;
  }
  let risk = 0;
  for (const other of table.taken[next]!) risk += near(other);
  for (const other of table.discards[next]!) risk -= near(other) / 3;
  return risk;
}

/** The discard that keeps the best hand, and what that hand is worth. */
function bestDiscard(
  view: OkeyView,
  hand: readonly number[],
  live: readonly number[],
): { tile: number; value: number } {
  const okey = okeyFace(view.table.indicator);
  let tile = hand[0]!;
  let value = -Infinity;
  let score = -Infinity;
  const seen = new Set<number>();
  for (const candidate of hand) {
    if (isOkey(candidate, okey)) continue;
    const face = playsAs(candidate, okey)!;
    if (seen.has(face)) continue;
    seen.add(face);
    const kept = handValue(
      hand.filter((other) => other !== candidate),
      okey,
      live,
    );
    const total = kept - danger(view, candidate) / 2;
    if (total > score) {
      score = total;
      value = kept;
      tile = candidate;
    }
  }
  return { tile, value };
}

/** Decides from the player's own view alone. No memory between calls. */
export function chooseAction(view: OkeyView): OkeyAction | null {
  const { table, hand, seat } = view;
  if (seat === null || table.end) return null;
  if (table.phase === 'over') return { type: 'deal' };
  if (seat !== table.turn) return null;
  const actions = legalActions(view);
  if (actions[0]?.type === 'show') return actions[0];
  const okey = okeyFace(table.indicator);
  const live = unseen(view);
  if (table.phase === 'discard') {
    const finishes = actions.filter((a) => a.type === 'finish');
    const finish =
      finishes.find((a) => isOkey(a.tile, okey)) ?? finishes[0] ?? null;
    return (
      finish ?? { type: 'discard', tile: bestDiscard(view, hand, live).tile }
    );
  }
  const offered = table.discards[(seat + 3) % 4]!.at(-1);
  if (offered !== undefined) {
    const with15 = [...hand, offered];
    if (with15.some((tile) => layoutFor(with15, tile, table.indicator)))
      return { type: 'take' };
    // Without a pile, taking a tile that does not finish only delays the end.
    if (table.stock) {
      const kept = bestDiscard(view, with15, live);
      if (
        kept.tile !== offered &&
        kept.value >= handValue(hand, okey, live) + complete / 2
      )
        return { type: 'take' };
    }
  }
  return { type: table.stock ? 'draw' : 'pass' };
}
