// Kemer (games/color-cards) throwaway reference engine (Node 24, plain JS, zero deps)
// Pure deterministic functions; all randomness is passed in via a seeded PRNG.

export const COLOURS = ['V', 'C', 'E', 'A', 'P']; // Vermilion, Cobalt, Emerald, Amber, Plum
export const MAX_NUMBER = 7;
export const KEYSTONE_COUNT = 5;
export const DECK_SIZE = COLOURS.length * MAX_NUMBER * 2 + KEYSTONE_COUNT; // 75
export const MAX_RESHUFFLES = 3;
export const MAX_TURNS = 180;

export function createRng(seed) {
  let s = seed >>> 0;
  return function next() {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randInt(rng, max) {
  return Math.floor(rng() * max);
}

export function shuffle(arr, rng) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = randInt(rng, i + 1);
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

export function buildDeck() {
  const deck = [];
  for (const colour of COLOURS) {
    for (let number = 1; number <= MAX_NUMBER; number++) {
      deck.push({ id: `${colour}-${number}-a`, kind: 'num', colour, number, points: number });
      deck.push({ id: `${colour}-${number}-b`, kind: 'num', colour, number, points: number });
    }
  }
  for (let k = 1; k <= KEYSTONE_COUNT; k++) {
    deck.push({ id: `K-${k}`, kind: 'keystone', colour: null, number: null, points: 10 });
  }
  return deck;
}

export function startingHandSize(playerCount, seatIndex) {
  if (playerCount < 2 || playerCount > 6) {
    throw new Error(`Invalid playerCount: ${playerCount}`);
  }
  const base = 12 - playerCount;
  return playerCount === 2 && seatIndex === 0 ? base + 1 : base;
}

export function cardMatchesPile(card, pile) {
  if (card.kind === 'keystone') return true;
  if (pile.sealed) return false;
  return card.colour === pile.colour || (pile.number !== null && card.number === pile.number);
}

export function detectHarmony(card, pileKey, piles) {
  if (card.kind !== 'num') return null;
  const beforeL = piles.left;
  const beforeR = piles.right;
  const afterL = pileKey === 'left' ? { colour: card.colour, number: card.number } : beforeL;
  const afterR = pileKey === 'right' ? { colour: card.colour, number: card.number } : beforeR;

  const wasColourMatch = beforeL.colour !== null && beforeL.colour === beforeR.colour;
  const isColourMatch = afterL.colour === afterR.colour;
  if (!wasColourMatch && isColourMatch) return 'colour';

  const wasNumberMatch = beforeL.number !== null && beforeL.number === beforeR.number;
  const isNumberMatch = afterL.number !== null && afterL.number === afterR.number;
  if (!wasNumberMatch && isNumberMatch) return 'number';

  return null;
}

export function listLegalPlayPairs(hand, piles) {
  const pairs = [];
  const cardIds = new Set();
  for (const card of hand) {
    for (const pile of ['left', 'right']) {
      if (cardMatchesPile(card, piles[pile])) {
        pairs.push({ card, pile });
        cardIds.add(card.id);
      }
    }
  }
  return { pairs, distinctPlayCount: pairs.length, distinctCardCount: cardIds.size };
}

export function nextActiveSeat(activeSeats, currentSeat) {
  const idx = activeSeats.indexOf(currentSeat);
  if (idx === -1) {
    // Fallback: lowest active seat greater than currentSeat, wrapping around
    for (const s of activeSeats) {
      if (s > currentSeat) return s;
    }
    return activeSeats[0];
  }
  return activeSeats[(idx + 1) % activeSeats.length];
}

export function getTideTargets(state, actor) {
  const activeOpps = state.activeSeats.filter((s) => s !== actor);
  let minCards = Infinity;
  for (const s of activeOpps) {
    if (state.hands[s].length < minCards) minCards = state.hands[s].length;
  }
  // Order clockwise starting after actor
  const ordered = [];
  const n = state.activeSeats.length;
  const actorIdx = state.activeSeats.indexOf(actor);
  for (let step = 1; step < n; step++) {
    const s = state.activeSeats[(actorIdx + step) % n];
    if (state.hands[s].length === minCards) ordered.push(s);
  }
  return ordered;
}

export function handPenalty(hand) {
  let total = 0;
  for (const c of hand) total += c.points;
  return total;
}

export function computePenaltyResult(state, endReason) {
  const penalties = {};
  let bestPen = Infinity;
  let bestLen = Infinity;
  let winners = [];
  for (const s of state.activeSeats) {
    const pen = handPenalty(state.hands[s]);
    const len = state.hands[s].length;
    penalties[s] = pen;
    if (pen < bestPen || (pen === bestPen && len < bestLen)) {
      bestPen = pen;
      bestLen = len;
      winners = [s];
    } else if (pen === bestPen && len === bestLen) {
      winners.push(s);
    }
  }
  return { winners, endReason, penalties };
}

export function createRound(playerCount, rng) {
  if (playerCount < 2 || playerCount > 6) {
    throw new Error(`playerCount must be 2..6, got ${playerCount}`);
  }
  const drawPile = shuffle(buildDeck(), rng);
  const activeSeats = Array.from({ length: playerCount }, (_, i) => i);
  const hands = Array.from({ length: playerCount }, () => []);

  const base = 12 - playerCount;
  for (let r = 0; r < base; r++) {
    for (let s = 0; s < playerCount; s++) {
      hands[s].push(drawPile.pop());
    }
  }
  if (playerCount === 2) {
    hands[0].push(drawPile.pop());
  }

  const skipped = [];
  let leftCard = null;
  while (drawPile.length > 0 && !leftCard) {
    const c = drawPile.pop();
    if (c.kind === 'num') leftCard = c;
    else skipped.push(c);
  }
  let rightCard = null;
  while (drawPile.length > 0 && !rightCard) {
    const c = drawPile.pop();
    if (c.kind === 'num' && c.colour !== leftCard.colour && c.number !== leftCard.number) {
      rightCard = c;
    } else {
      skipped.push(c);
    }
  }
  for (const c of skipped) drawPile.push(c);
  const finalDraw = shuffle(drawPile, rng);

  return {
    playerCount,
    activeSeats,
    hands,
    drawPile: finalDraw,
    buried: [],
    piles: {
      left: { top: leftCard, colour: leftCard.colour, number: leftCard.number, sealed: false },
      right: { top: rightCard, colour: rightCard.colour, number: rightCard.number, sealed: false },
    },
    currentSeat: 0,
    reshuffleCount: 0,
    turnsPlayed: 0,
    result: null,
  };
}

export function assertInventoryInvariant(state) {
  const seen = new Set();
  const add = (c) => {
    if (seen.has(c.id)) throw new Error(`Duplicate card id: ${c.id}`);
    seen.add(c.id);
  };
  for (const hand of state.hands) for (const c of hand) add(c);
  for (const c of state.drawPile) add(c);
  for (const c of state.buried) add(c);
  add(state.piles.left.top);
  add(state.piles.right.top);
  if (seen.size !== DECK_SIZE) {
    throw new Error(`Card conservation violated: ${seen.size} !== ${DECK_SIZE}`);
  }
}

export function validateAction(state, actor, action) {
  if (state.result !== null) return { ok: false, error: 'ROUND_ENDED' };
  if (!state.activeSeats.includes(actor)) return { ok: false, error: 'SEAT_NOT_ACTIVE' };

  if (action.type === 'resign') {
    return { ok: true };
  }

  if (actor !== state.currentSeat) return { ok: false, error: 'NOT_YOUR_TURN' };

  const hand = state.hands[actor];

  if (action.type === 'draw') {
    const { distinctPlayCount } = listLegalPlayPairs(hand, state.piles);
    if (distinctPlayCount > 0) return { ok: false, error: 'LEGAL_PLAY_EXISTS' };
    return { ok: true };
  }

  if (action.type === 'play') {
    if (action.pile !== 'left' && action.pile !== 'right') {
      return { ok: false, error: 'INVALID_PILE' };
    }
    const card = hand.find((c) => c.id === action.cardId);
    if (!card) return { ok: false, error: 'CARD_NOT_IN_HAND' };
    if (!cardMatchesPile(card, state.piles[action.pile])) {
      return { ok: false, error: 'CARD_DOES_NOT_MATCH_PILE' };
    }

    if (card.kind === 'keystone') {
      if (!COLOURS.includes(action.chosenColour)) {
        return { ok: false, error: 'INVALID_CHOSEN_COLOUR' };
      }
      if (action.giftCardId != null || action.giftTargetSeat != null) {
        return { ok: false, error: 'UNEXPECTED_GIFT_FIELDS' };
      }
      return { ok: true };
    }

    if (action.chosenColour != null) {
      return { ok: false, error: 'UNEXPECTED_CHOSEN_COLOUR' };
    }

    const harmony = detectHarmony(card, action.pile, state.piles);
    const mustGift = harmony === 'number' && hand.length >= 3;

    if (mustGift) {
      if (!action.giftCardId || action.giftCardId === card.id) {
        return { ok: false, error: 'INVALID_GIFT_CARD' };
      }
      if (!hand.some((c) => c.id === action.giftCardId)) {
        return { ok: false, error: 'GIFT_CARD_NOT_IN_HAND' };
      }
      if (
        typeof action.giftTargetSeat !== 'number' ||
        action.giftTargetSeat === actor ||
        !state.activeSeats.includes(action.giftTargetSeat)
      ) {
        return { ok: false, error: 'INVALID_GIFT_TARGET' };
      }
    } else {
      if (action.giftCardId != null || action.giftTargetSeat != null) {
        return { ok: false, error: 'UNEXPECTED_GIFT_FIELDS' };
      }
    }

    return { ok: true };
  }

  return { ok: false, error: 'UNKNOWN_ACTION' };
}

function cloneState(state) {
  return {
    playerCount: state.playerCount,
    activeSeats: [...state.activeSeats],
    hands: state.hands.map((h) => [...h]),
    drawPile: [...state.drawPile],
    buried: [...state.buried],
    piles: {
      left: { ...state.piles.left },
      right: { ...state.piles.right },
    },
    currentSeat: state.currentSeat,
    reshuffleCount: state.reshuffleCount,
    turnsPlayed: state.turnsPlayed,
    result: state.result ? { ...state.result } : null,
  };
}

function drawFromDeckMut(next, rng) {
  let reshuffled = false;
  if (next.drawPile.length === 0) {
    if (next.reshuffleCount >= MAX_RESHUFFLES || next.buried.length === 0) {
      return { ok: false, card: null, reshuffled: false };
    }
    next.drawPile = shuffle(next.buried, rng);
    next.buried = [];
    next.reshuffleCount += 1;
    reshuffled = true;
  }
  const card = next.drawPile.pop();
  return { ok: true, card, reshuffled };
}

export function applyAction(state, actor, action, rng) {
  const check = validateAction(state, actor, action);
  if (!check.ok) {
    throw new Error(`Illegal action (${check.error})`);
  }

  const next = cloneState(state);

  if (action.type === 'resign') {
    const cardsBuriedCount = next.hands[actor].length;
    next.buried.push(...next.hands[actor]);
    next.hands[actor] = [];
    const wasCurrent = next.currentSeat === actor;
    const afterSeat = wasCurrent ? nextActiveSeat(next.activeSeats, actor) : next.currentSeat;
    next.activeSeats = next.activeSeats.filter((s) => s !== actor);

    let sealCleared = false;
    if (wasCurrent && (next.piles.left.sealed || next.piles.right.sealed)) {
      next.piles.left.sealed = false;
      next.piles.right.sealed = false;
      sealCleared = true;
    }

    if (next.activeSeats.length === 1) {
      const sole = next.activeSeats[0];
      next.result = {
        winners: [sole],
        endReason: 'forfeit',
        penalties: { [sole]: handPenalty(next.hands[sole]) },
      };
    } else if (wasCurrent) {
      next.currentSeat = afterSeat;
    }

    const event = {
      type: 'PLAYER_LEFT',
      seat: actor,
      reason: 'resign',
      cardsBuriedCount,
      activeSeats: [...next.activeSeats],
      buriedCount: next.buried.length,
      sealCleared,
      nextSeat: next.currentSeat,
      result: next.result,
    };
    return { state: next, event };
  }

  if (action.type === 'draw') {
    next.piles.left.sealed = false;
    next.piles.right.sealed = false;
    const drawn = drawFromDeckMut(next, rng);
    if (!drawn.ok) {
      next.result = computePenaltyResult(next, 'deck-exhausted');
      const event = {
        type: 'CARD_DRAWN',
        actor,
        drawnCard: null,
        reshuffled: false,
        turnsPlayed: next.turnsPlayed,
        nextSeat: next.currentSeat,
        result: next.result,
      };
      return { state: next, event };
    }

    next.hands[actor].push(drawn.card);
    next.turnsPlayed += 1;
    if (next.turnsPlayed >= MAX_TURNS) {
      next.result = computePenaltyResult(next, 'turn-limit');
    } else {
      next.currentSeat = nextActiveSeat(next.activeSeats, actor);
    }

    const event = {
      type: 'CARD_DRAWN',
      actor,
      drawnCard: drawn.card,
      reshuffled: drawn.reshuffled,
      turnsPlayed: next.turnsPlayed,
      nextSeat: next.currentSeat,
      result: next.result,
    };
    return { state: next, event };
  }

  // action.type === 'play'
  const hand = next.hands[actor];
  const cardIdx = hand.findIndex((c) => c.id === action.cardId);
  const card = hand[cardIdx];
  const pileKey = action.pile;
  const otherKey = pileKey === 'left' ? 'right' : 'left';
  const harmony = detectHarmony(card, pileKey, next.piles);

  next.buried.push(next.piles[pileKey].top);
  hand.splice(cardIdx, 1);

  if (card.kind === 'keystone') {
    next.piles[pileKey] = {
      top: card,
      colour: action.chosenColour,
      number: null,
      sealed: false,
    };
  } else {
    next.piles[pileKey] = {
      top: card,
      colour: card.colour,
      number: card.number,
      sealed: false,
    };
  }

  // Clear previous seal
  next.piles.left.sealed = false;
  next.piles.right.sealed = false;
  next.turnsPlayed += 1;

  let sealedPile = null;
  let tideDraws = []; // [{ seat, card, reshuffled }]
  let giftTransfer = null; // { targetSeat, card }

  if (hand.length === 0) {
    const penalties = {};
    for (const s of next.activeSeats) {
      penalties[s] = handPenalty(next.hands[s]);
    }
    next.result = { winners: [actor], endReason: 'empty-hand', penalties };
  } else if (harmony === 'colour') {
    next.piles[otherKey].sealed = true;
    sealedPile = otherKey;
    const targets = getTideTargets(next, actor);
    for (const t of targets) {
      const drawn = drawFromDeckMut(next, rng);
      if (!drawn.ok) {
        next.result = computePenaltyResult(next, 'deck-exhausted');
        break;
      }
      next.hands[t].push(drawn.card);
      tideDraws.push({ seat: t, card: drawn.card, reshuffled: drawn.reshuffled });
    }
  } else if (harmony === 'number') {
    if (hand.length >= 2) {
      const giftIdx = hand.findIndex((c) => c.id === action.giftCardId);
      const giftCard = hand.splice(giftIdx, 1)[0];
      next.hands[action.giftTargetSeat].push(giftCard);
      giftTransfer = { targetSeat: action.giftTargetSeat, card: giftCard };
    }
  }

  if (next.result === null) {
    if (next.turnsPlayed >= MAX_TURNS) {
      next.result = computePenaltyResult(next, 'turn-limit');
    } else {
      next.currentSeat = nextActiveSeat(next.activeSeats, actor);
    }
  }

  const event = {
    type: 'CARD_PLAYED',
    actor,
    card,
    pile: pileKey,
    chosenColour: card.kind === 'keystone' ? action.chosenColour : null,
    harmony,
    sealedPile,
    tideDraws,
    giftTransfer,
    turnsPlayed: next.turnsPlayed,
    nextSeat: next.currentSeat,
    result: next.result,
  };
  return { state: next, event };
}

// Per-viewer state projection (ADR-0005): viewerSeat is a seat index or 'spectator'.
export function projectState(state, viewerSeat) {
  return {
    playerCount: state.playerCount,
    activeSeats: [...state.activeSeats],
    handCounts: state.hands.map((h) => h.length),
    myHand: typeof viewerSeat === 'number' ? state.hands[viewerSeat].map((c) => ({ ...c })) : null,
    piles: {
      left: { ...state.piles.left, top: { ...state.piles.left.top } },
      right: { ...state.piles.right, top: { ...state.piles.right.top } },
    },
    drawCount: state.drawPile.length,
    buriedCount: state.buried.length,
    currentSeat: state.currentSeat,
    reshuffleCount: state.reshuffleCount,
    turnsPlayed: state.turnsPlayed,
    result: state.result ? { ...state.result, penalties: { ...state.result.penalties } } : null,
  };
}

// Per-viewer event projection (ADR-0005): strips private cards not belonging to viewerSeat.
export function projectEvent(event, viewerSeat) {
  if (event.type === 'PLAYER_LEFT') {
    return { ...event };
  }
  if (event.type === 'CARD_DRAWN') {
    return {
      type: 'CARD_DRAWN',
      actor: event.actor,
      drawnCard: viewerSeat === event.actor && event.drawnCard ? { ...event.drawnCard } : null,
      reshuffled: event.reshuffled,
      turnsPlayed: event.turnsPlayed,
      nextSeat: event.nextSeat,
      result: event.result,
    };
  }
  if (event.type === 'CARD_PLAYED') {
    const myTide = event.tideDraws.find((d) => d.seat === viewerSeat);
    const giftVisible =
      event.giftTransfer && (viewerSeat === event.actor || viewerSeat === event.giftTransfer.targetSeat);
    return {
      type: 'CARD_PLAYED',
      actor: event.actor,
      card: { ...event.card },
      pile: event.pile,
      chosenColour: event.chosenColour,
      harmony: event.harmony,
      sealedPile: event.sealedPile,
      tideTargets: event.tideDraws.map((d) => d.seat),
      tideReshuffles: event.tideDraws.filter((d) => d.reshuffled).length,
      myTideCard: myTide ? { ...myTide.card } : null,
      giftTargetSeat: event.giftTransfer ? event.giftTransfer.targetSeat : null,
      giftCard: giftVisible ? { ...event.giftTransfer.card } : null,
      turnsPlayed: event.turnsPlayed,
      nextSeat: event.nextSeat,
      result: event.result,
    };
  }
  throw new Error(`Unknown event type: ${event.type}`);
}
