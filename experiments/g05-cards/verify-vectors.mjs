// Kemer (games/color-cards) test vector & secrecy verification script (Node 24, zero deps)
// Verifies all 14 hand-derived test vectors in docs/rules/color-cards.md plus twin-trace secrecy.

import assert from 'node:assert/strict';
import {
  MAX_RESHUFFLES,
  MAX_TURNS,
  applyAction,
  assertInventoryInvariant,
  buildDeck,
  createRng,
  projectEvent,
  projectState,
  validateAction,
} from './engine.mjs';

const DECK = buildDeck();
const BY_ID = new Map(DECK.map((c) => [c.id, c]));
const card = (id) => {
  const c = BY_ID.get(id);
  if (!c) throw new Error(`Unknown card id: ${id}`);
  return { ...c };
};

// Helper: build a full valid 75-card state from specified hands, piles, drawPile (bottom..top), and buried.
// Any remaining cards not placed explicitly are placed into `drawPile` (at bottom) or `buried` as requested.
function makeState({
  playerCount = 3,
  activeSeats,
  hands,
  left,
  right,
  drawTop = [], // top of drawPile is last element; drawTop[0] is popped first!
  buried = [],
  restInto = 'draw', // 'draw' or 'buried'
  currentSeat = 0,
  reshuffleCount = 0,
  turnsPlayed = 0,
}) {
  const used = new Set();
  const mark = (id) => {
    if (used.has(id)) throw new Error(`Duplicate card in fixture: ${id}`);
    used.add(id);
    return card(id);
  };

  const fullHands = hands.map((ids) => ids.map(mark));
  const leftTop = mark(left.id);
  const rightTop = mark(right.id);
  // drawTop[0] will be popped FIRST, so drawTop.reverse() sits at the END of drawPile array
  const explicitDraw = [...drawTop].reverse().map(mark);
  const explicitBuried = buried.map(mark);

  const rest = DECK.filter((c) => !used.has(c.id)).map((c) => ({ ...c }));

  const drawPile = restInto === 'draw' ? [...rest, ...explicitDraw] : explicitDraw;
  const finalBuried = restInto === 'buried' ? [...rest, ...explicitBuried] : explicitBuried;

  const state = {
    playerCount,
    activeSeats: activeSeats ?? Array.from({ length: playerCount }, (_, i) => i),
    hands: fullHands,
    drawPile,
    buried: finalBuried,
    piles: {
      left: {
        top: leftTop,
        colour: left.colour ?? leftTop.colour,
        number: left.number !== undefined ? left.number : leftTop.number,
        sealed: Boolean(left.sealed),
      },
      right: {
        top: rightTop,
        colour: right.colour ?? rightTop.colour,
        number: right.number !== undefined ? right.number : rightTop.number,
        sealed: Boolean(right.sealed),
      },
    },
    currentSeat,
    reshuffleCount,
    turnsPlayed,
    result: null,
  };

  assertInventoryInvariant(state);
  return state;
}

const rng = () => createRng(42);
let passed = 0;

function test(name, fn) {
  fn();
  passed++;
  console.log(`PASS ${name}`);
}

// TV-01: Plain legal colour match on Left pile, no Harmony
test('TV-01: plain colour match on Left, no harmony', () => {
  const s0 = makeState({
    playerCount: 3,
    hands: [['V-6-a', 'E-2-a'], ['C-3-a', 'A-5-a'], ['P-1-a', 'E-7-a']],
    left: { id: 'V-4-a' },
    right: { id: 'C-5-a' },
    currentSeat: 0,
  });
  const { state: s1, event } = applyAction(s0, 0, { type: 'play', cardId: 'V-6-a', pile: 'left' }, rng());
  assertInventoryInvariant(s1);
  assert.equal(event.harmony, null);
  assert.equal(s1.piles.left.top.id, 'V-6-a');
  assert.equal(s1.piles.right.top.id, 'C-5-a');
  assert.equal(s1.piles.left.sealed, false);
  assert.equal(s1.piles.right.sealed, false);
  assert.deepEqual(s1.hands[0].map((c) => c.id), ['E-2-a']);
  assert.equal(s1.buried.at(-1).id, 'V-4-a');
  assert.equal(s1.currentSeat, 1);
  assert.equal(s1.turnsPlayed, 1);
  assert.equal(s1.result, null);
});

// TV-02: Colour Harmony (Tide & Seal) with tied leaders
test('TV-02: Colour Harmony triggers Seal on other pile and Tide draw for tied leaders in clockwise order', () => {
  const s0 = makeState({
    playerCount: 4,
    hands: [
      ['C-4-a', 'P-7-a', 'E-2-a'], // seat 0 (actor)
      ['A-1-a', 'A-2-a'], // seat 1 (2 cards - tied leader)
      ['E-3-a', 'E-4-a', 'E-5-a'], // seat 2 (3 cards)
      ['P-2-a', 'P-3-a'], // seat 3 (2 cards - tied leader)
    ],
    left: { id: 'V-4-a' },
    right: { id: 'C-6-a' },
    drawTop: ['V-1-a', 'A-7-a'], // seat 1 draws V-1-a, seat 3 draws A-7-a
    currentSeat: 0,
  });
  const { state: s1, event } = applyAction(s0, 0, { type: 'play', cardId: 'C-4-a', pile: 'left' }, rng());
  assertInventoryInvariant(s1);
  assert.equal(event.harmony, 'colour');
  assert.equal(event.sealedPile, 'right');
  assert.equal(s1.piles.left.sealed, false);
  assert.equal(s1.piles.right.sealed, true);
  assert.deepEqual(event.tideDraws.map((d) => [d.seat, d.card.id]), [
    [1, 'V-1-a'],
    [3, 'A-7-a'],
  ]);
  assert.equal(s1.hands[1].length, 3);
  assert.equal(s1.hands[2].length, 3);
  assert.equal(s1.hands[3].length, 3);
  assert.equal(s1.currentSeat, 1);
});

// TV-03: Number Harmony (Gift) when actor has >= 3 cards before play
test('TV-03: Number Harmony triggers Gift when actor has >= 2 cards left after play', () => {
  const s0 = makeState({
    playerCount: 3,
    hands: [
      ['V-6-a', 'P-7-a', 'E-2-a'], // seat 0 plays V-6-a on Left (V-4-a) -> both piles become 6
      ['C-1-a'], // seat 1 (leader)
      ['A-3-a', 'A-4-a'], // seat 2
    ],
    left: { id: 'V-4-a' },
    right: { id: 'C-6-a' },
    currentSeat: 0,
  });
  const { state: s1, event } = applyAction(
    s0,
    0,
    { type: 'play', cardId: 'V-6-a', pile: 'left', giftCardId: 'P-7-a', giftTargetSeat: 1 },
    rng()
  );
  assertInventoryInvariant(s1);
  assert.equal(event.harmony, 'number');
  assert.equal(event.giftTransfer.card.id, 'P-7-a');
  assert.equal(event.giftTransfer.targetSeat, 1);
  assert.deepEqual(s1.hands[0].map((c) => c.id), ['E-2-a']);
  assert.deepEqual(s1.hands[1].map((c) => c.id), ['C-1-a', 'P-7-a']);
  assert.equal(s1.piles.left.sealed, false);
  assert.equal(s1.piles.right.sealed, false);
  assert.equal(s1.currentSeat, 1);
});

// TV-04: Number Harmony with only 2 cards in hand before play (no Gift, keeps final card)
test('TV-04: Number Harmony with 2 cards in hand does NOT trigger Gift (no 2->0 skip)', () => {
  const s0 = makeState({
    playerCount: 3,
    hands: [['V-6-a', 'P-7-a'], ['C-1-a', 'C-2-a'], ['A-3-a', 'A-4-a']],
    left: { id: 'V-4-a' },
    right: { id: 'C-6-a' },
    currentSeat: 0,
  });
  // Supplying gift fields must be rejected
  assert.equal(
    validateAction(s0, 0, { type: 'play', cardId: 'V-6-a', pile: 'left', giftCardId: 'P-7-a', giftTargetSeat: 1 }).ok,
    false
  );
  // Omitting gift fields is legal and leaves seat 0 with 1 card
  const { state: s1, event } = applyAction(s0, 0, { type: 'play', cardId: 'V-6-a', pile: 'left' }, rng());
  assertInventoryInvariant(s1);
  assert.equal(event.harmony, 'number');
  assert.equal(event.giftTransfer, null);
  assert.deepEqual(s1.hands[0].map((c) => c.id), ['P-7-a']);
  assert.equal(s1.result, null);
  assert.equal(s1.currentSeat, 1);
});

// TV-05: No re-triggering Harmony when piles were ALREADY matched in that dimension
test('TV-05: Already-matched colour does NOT re-trigger Colour Harmony', () => {
  const s0 = makeState({
    playerCount: 2,
    hands: [['C-2-a', 'P-5-a'], ['A-3-a', 'A-4-a']],
    left: { id: 'C-4-a' },
    right: { id: 'C-6-a' },
    currentSeat: 0,
  });
  const { state: s1, event } = applyAction(s0, 0, { type: 'play', cardId: 'C-2-a', pile: 'left' }, rng());
  assertInventoryInvariant(s1);
  assert.equal(event.harmony, null);
  assert.equal(event.sealedPile, null);
  assert.deepEqual(event.tideDraws, []);
  assert.equal(s1.hands[1].length, 2);
});

// TV-06: Sealed pile blocks numbered cards, but Keystone breaks Seal & does NOT trigger Colour Harmony
test('TV-06: Sealed pile blocks numbered play; Keystone breaks Seal without triggering Harmony', () => {
  const s0 = makeState({
    playerCount: 2,
    hands: [['C-2-a', 'K-1', 'E-3-a'], ['A-5-a', 'P-6-a']],
    left: { id: 'V-4-a', sealed: false },
    right: { id: 'C-6-a', sealed: true },
    currentSeat: 0,
  });
  // Numbered card onto sealed right pile is rejected
  assert.equal(validateAction(s0, 0, { type: 'play', cardId: 'C-2-a', pile: 'right' }).error, 'CARD_DOES_NOT_MATCH_PILE');
  // Keystone onto sealed right pile choosing Vermilion (same as Left!) is legal, breaks Seal, and triggers NO Harmony
  const { state: s1, event } = applyAction(
    s0,
    0,
    { type: 'play', cardId: 'K-1', pile: 'right', chosenColour: 'V' },
    rng()
  );
  assertInventoryInvariant(s1);
  assert.equal(event.harmony, null);
  assert.equal(s1.piles.right.top.id, 'K-1');
  assert.equal(s1.piles.right.colour, 'V');
  assert.equal(s1.piles.right.number, null);
  assert.equal(s1.piles.right.sealed, false);
  assert.equal(s1.piles.left.sealed, false);
  assert.equal(s1.hands[1].length, 2);
});

// TV-07: Playing onto a Keystone pile (number === null) can trigger Number Harmony
test('TV-07: Numbered play onto a Keystone pile can trigger Number Harmony (and not Colour Harmony if already same colour)', () => {
  const s0 = makeState({
    playerCount: 3,
    hands: [['V-6-a', 'E-7-a', 'A-1-a'], ['C-2-a'], ['P-3-a', 'P-4-a']],
    left: { id: 'V-6-b' },
    right: { id: 'K-1', colour: 'V', number: null },
    currentSeat: 0,
  });
  // Playing V-6-a on right matches colour V; before: colour matched (V==V), number unmatched (6 != null).
  // After: both piles have number 6 -> Number Harmony (Gift)!
  const { state: s1, event } = applyAction(
    s0,
    0,
    { type: 'play', cardId: 'V-6-a', pile: 'right', giftCardId: 'E-7-a', giftTargetSeat: 1 },
    rng()
  );
  assertInventoryInvariant(s1);
  assert.equal(event.harmony, 'number');
  assert.equal(event.giftTransfer.card.id, 'E-7-a');
  assert.equal(s1.hands[1].length, 2);
});

// TV-08: Draw is rejected when a legal play exists; allowed when stuck, clears Seal, advances turn
test('TV-08: Draw rejected when legal play exists; allowed when no play exists and clears Seal', () => {
  const sHasPlay = makeState({
    playerCount: 2,
    hands: [['V-1-a', 'E-2-a'], ['A-3-a']],
    left: { id: 'V-4-a' },
    right: { id: 'C-6-a' },
    currentSeat: 0,
  });
  assert.equal(validateAction(sHasPlay, 0, { type: 'draw' }).error, 'LEGAL_PLAY_EXISTS');

  const sStuck = makeState({
    playerCount: 2,
    hands: [['E-2-a', 'P-3-a'], ['A-5-a']],
    left: { id: 'V-4-a', sealed: false },
    right: { id: 'E-6-a', sealed: true }, // E-2-a would match right, EXCEPT right is sealed!
    drawTop: ['C-7-a'],
    currentSeat: 0,
  });
  const { state: s1, event } = applyAction(sStuck, 0, { type: 'draw' }, rng());
  assertInventoryInvariant(s1);
  assert.equal(event.type, 'CARD_DRAWN');
  assert.equal(event.drawnCard.id, 'C-7-a');
  assert.equal(s1.hands[0].length, 3);
  assert.equal(s1.piles.right.sealed, false);
  assert.equal(s1.currentSeat, 1);
});

// TV-09: Winning on the final card skips Harmony effects immediately
test('TV-09: Playing last card wins immediately even if it creates Colour Harmony', () => {
  const s0 = makeState({
    playerCount: 3,
    hands: [['C-4-a'], ['E-5-a', 'K-2'], ['A-2-a', 'P-3-a']],
    left: { id: 'V-4-a' },
    right: { id: 'C-6-a' },
    currentSeat: 0,
  });
  const { state: s1, event } = applyAction(s0, 0, { type: 'play', cardId: 'C-4-a', pile: 'left' }, rng());
  assertInventoryInvariant(s1);
  assert.equal(event.harmony, 'colour');
  assert.deepEqual(event.tideDraws, []); // skipped on immediate win!
  assert.equal(event.sealedPile, null);
  assert.deepEqual(s1.result, {
    winners: [0],
    endReason: 'empty-hand',
    penalties: { 0: 0, 1: 15, 2: 5 },
  });
});

// TV-10: Deck reshuffle when drawPile is empty and reshuffleCount < 3
test('TV-10: Empty drawPile triggers reshuffle of buried cards and increments reshuffleCount', () => {
  const s0 = makeState({
    playerCount: 2,
    hands: [['P-2-a'], ['A-5-a']],
    left: { id: 'V-4-a' },
    right: { id: 'C-6-a' },
    drawTop: [],
    restInto: 'buried',
    reshuffleCount: 2,
    currentSeat: 0,
  });
  assert.equal(s0.drawPile.length, 0);
  assert.equal(s0.buried.length, 71);
  const { state: s1, event } = applyAction(s0, 0, { type: 'draw' }, rng());
  assertInventoryInvariant(s1);
  assert.equal(event.reshuffled, true);
  assert.equal(s1.reshuffleCount, 3);
  assert.equal(s1.buried.length, 0);
  assert.equal(s1.drawPile.length, 70);
  assert.equal(s1.hands[0].length, 2);
  assert.equal(s1.result, null);
});

// TV-11: Deck exhaustion at reshuffleCount === 3 ends round with penalty scoring & tie-breakers
test('TV-11: Deck exhaustion after 3 reshuffles ends round; lowest penalty wins, fewest cards breaks tie, equal tie shares win', () => {
  // Tie on penalty (6 vs 6), broken by fewest cards (seat 0 has 1 card [6], seat 1 has 2 cards [2+4])
  const sBreak = makeState({
    playerCount: 3,
    hands: [
      ['P-6-a'], // penalty 6, 1 card
      ['A-2-a', 'A-4-a'], // penalty 6, 2 cards
      ['K-1'], // penalty 10, 1 card
    ],
    left: { id: 'V-1-a' },
    right: { id: 'C-3-a' },
    drawTop: [],
    restInto: 'buried',
    reshuffleCount: MAX_RESHUFFLES,
    currentSeat: 0,
  });
  const { state: sB1 } = applyAction(sBreak, 0, { type: 'draw' }, rng());
  assert.deepEqual(sB1.result, {
    winners: [0],
    endReason: 'deck-exhausted',
    penalties: { 0: 6, 1: 6, 2: 10 },
  });

  // Exact tie on both penalty (7) and card count (2) -> shared draw [0, 1]
  const sTie = makeState({
    playerCount: 3,
    hands: [
      ['P-2-a', 'P-5-a'], // penalty 7, 2 cards
      ['A-3-a', 'A-4-a'], // penalty 7, 2 cards
      ['E-7-a', 'K-2'], // penalty 17, 2 cards
    ],
    left: { id: 'V-1-a' },
    right: { id: 'C-6-a' },
    drawTop: [],
    restInto: 'buried',
    reshuffleCount: MAX_RESHUFFLES,
    currentSeat: 0,
  });
  const { state: sT1 } = applyAction(sTie, 0, { type: 'draw' }, rng());
  assert.deepEqual(sT1.result, {
    winners: [0, 1],
    endReason: 'deck-exhausted',
    penalties: { 0: 7, 1: 7, 2: 17 },
  });
});

// TV-12: Turn-limit hard bound (180th turn) ends round cleanly by penalty scoring
test('TV-12: 180th turn triggers turn-limit ending by lowest penalty', () => {
  const s0 = makeState({
    playerCount: 2,
    hands: [
      ['V-7-a', 'E-3-a'], // plays V-7-a -> left with E-3-a (penalty 3)
      ['A-4-a', 'P-1-a'], // penalty 5
    ],
    left: { id: 'V-2-a' },
    right: { id: 'C-6-a' },
    turnsPlayed: MAX_TURNS - 1,
    currentSeat: 0,
  });
  const { state: s1 } = applyAction(s0, 0, { type: 'play', cardId: 'V-7-a', pile: 'left' }, rng());
  assertInventoryInvariant(s1);
  assert.equal(s1.turnsPlayed, MAX_TURNS);
  assert.deepEqual(s1.result, {
    winners: [0],
    endReason: 'turn-limit',
    penalties: { 0: 3, 1: 5 },
  });
});

// TV-13: Player resigning in 3-player game buries hand face-down, clears Seal if active turn, continues; 2-player resign forfeits
test('TV-13: Resign in 3P buries hand and clears Seal on own turn; resign in 2P awards forfeit win', () => {
  const s3 = makeState({
    playerCount: 3,
    hands: [['V-1-a', 'V-2-a'], ['C-3-a', 'C-4-a', 'C-5-a'], ['E-6-a', 'E-7-a']],
    left: { id: 'A-1-a', sealed: false },
    right: { id: 'P-2-a', sealed: true },
    currentSeat: 1,
  });
  const buriedBefore = s3.buried.length;
  const { state: s3After, event: ev3 } = applyAction(s3, 1, { type: 'resign' }, rng());
  assertInventoryInvariant(s3After);
  assert.deepEqual(s3After.activeSeats, [0, 2]);
  assert.equal(s3After.hands[1].length, 0);
  assert.equal(s3After.buried.length, buriedBefore + 3);
  assert.equal(s3After.piles.right.sealed, false);
  assert.equal(ev3.sealCleared, true);
  assert.equal(s3After.currentSeat, 2);
  assert.equal(s3After.result, null);

  // Now seat 2 resigns -> seat 0 wins by forfeit
  const { state: s2After } = applyAction(s3After, 2, { type: 'resign' }, rng());
  assertInventoryInvariant(s2After);
  assert.deepEqual(s2After.result, {
    winners: [0],
    endReason: 'forfeit',
    penalties: { 0: 3 },
  });
});

// TV-14: Twin-trace secrecy (non-interference) for state and event projections (ADR-0005)
test('TV-14: Twin-trace secrecy — Seat 2 and spectator views are bit-identical when hidden hands & Gift card differ', () => {
  // Two states identical in every public field and Seat 2's hand, differing ONLY in Seat 0's gifted card and Seat 1's hand
  const sA = makeState({
    playerCount: 3,
    hands: [['V-6-a', 'P-7-a', 'E-2-a'], ['C-1-a', 'A-2-a'], ['E-3-a', 'E-4-a']],
    left: { id: 'V-4-a' },
    right: { id: 'C-6-a' },
    currentSeat: 0,
  });
  const sB = makeState({
    playerCount: 3,
    hands: [['V-6-a', 'A-5-a', 'E-2-a'], ['P-1-a', 'P-2-a'], ['E-3-a', 'E-4-a']],
    left: { id: 'V-4-a' },
    right: { id: 'C-6-a' },
    currentSeat: 0,
  });

  const resA = applyAction(
    sA,
    0,
    { type: 'play', cardId: 'V-6-a', pile: 'left', giftCardId: 'P-7-a', giftTargetSeat: 1 },
    rng()
  );
  const resB = applyAction(
    sB,
    0,
    { type: 'play', cardId: 'V-6-a', pile: 'left', giftCardId: 'A-5-a', giftTargetSeat: 1 },
    rng()
  );

  // Seat 2 (observer) must see identical projected state AND identical projected event!
  assert.deepEqual(projectState(resA.state, 2), projectState(resB.state, 2));
  assert.deepEqual(projectEvent(resA.event, 2), projectEvent(resB.event, 2));
  assert.equal(projectEvent(resA.event, 2).giftCard, null);

  // Spectator must see identical projected state AND event, with myHand === null!
  assert.deepEqual(projectState(resA.state, 'spectator'), projectState(resB.state, 'spectator'));
  assert.deepEqual(projectEvent(resA.event, 'spectator'), projectEvent(resB.event, 'spectator'));
  assert.equal(projectState(resA.state, 'spectator').myHand, null);

  // Meanwhile Seat 1 (recipient) DOES see the exact gifted card they received
  assert.equal(projectEvent(resA.event, 1).giftCard.id, 'P-7-a');
  assert.equal(projectEvent(resB.event, 1).giftCard.id, 'A-5-a');
});

console.log(`\nAll ${passed}/14 test vectors passed.`);
