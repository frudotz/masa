// Kemer (games/color-cards) seeded simulation benchmark (Node 24, plain JS, zero deps)
// Usage: node experiments/g05-cards/sim.mjs [roundsPerPlayerCount=5000] [seedBase=20261228]

import {
  COLOURS,
  applyAction,
  assertInventoryInvariant,
  createRng,
  createRound,
  detectHarmony,
  getTideTargets,
  listLegalPlayPairs,
  randInt,
} from './engine.mjs';

function pickBestColourForHand(hand, excludeId) {
  const counts = { V: 0, C: 0, E: 0, A: 0, P: 0 };
  for (const c of hand) {
    if (c.id === excludeId || c.kind !== 'num') continue;
    counts[c.colour] += c.points + 2;
  }
  let bestC = COLOURS[0];
  let bestScore = -1;
  for (const c of COLOURS) {
    if (counts[c] > bestScore) {
      bestScore = counts[c];
      bestC = c;
    }
  }
  return bestC;
}

function pickGiftCardId(hand, excludeId, pilesAfter) {
  let bestId = null;
  let bestScore = -Infinity;
  for (const c of hand) {
    if (c.id === excludeId) continue;
    let score = c.points;
    if (c.kind === 'keystone') {
      score -= 100;
    } else {
      const mL = c.colour === pilesAfter.left.colour || c.number === pilesAfter.left.number;
      const mR = c.colour === pilesAfter.right.colour || c.number === pilesAfter.right.number;
      if (!mL && !mR) score += 8;
      let sameCol = 0;
      for (const other of hand) {
        if (other.id !== excludeId && other.id !== c.id && other.colour === c.colour) sameCol++;
      }
      if (sameCol === 0) score += 4;
    }
    if (score > bestScore) {
      bestScore = score;
      bestId = c.id;
    }
  }
  return bestId;
}

function pickLeaderOpponent(state, actor) {
  const idx = state.activeSeats.indexOf(actor);
  const n = state.activeSeats.length;
  let bestSeat = state.activeSeats[(idx + 1) % n];
  let minCards = Infinity;
  for (let step = 1; step < n; step++) {
    const s = state.activeSeats[(idx + step) % n];
    if (state.hands[s].length < minCards) {
      minCards = state.hands[s].length;
      bestSeat = s;
    }
  }
  return bestSeat;
}

export function chooseBotAction(state, actor, botType, rng) {
  const hand = state.hands[actor];
  const { pairs } = listLegalPlayPairs(hand, state.piles);
  if (pairs.length === 0) return { type: 'draw' };

  if (botType === 'random') {
    const choice = pairs[randInt(rng, pairs.length)];
    const action = { type: 'play', cardId: choice.card.id, pile: choice.pile };
    if (choice.card.kind === 'keystone') {
      action.chosenColour = COLOURS[randInt(rng, COLOURS.length)];
    } else {
      const harmony = detectHarmony(choice.card, choice.pile, state.piles);
      if (harmony === 'number' && hand.length >= 3) {
        const opps = state.activeSeats.filter((s) => s !== actor);
        action.giftTargetSeat = opps[randInt(rng, opps.length)];
        const others = hand.filter((c) => c.id !== choice.card.id);
        action.giftCardId = others[randInt(rng, others.length)].id;
      }
    }
    return action;
  }

  // Simple sensible heuristic bot (uses only public info + own hand)
  let bestAction = null;
  let bestScore = -Infinity;

  for (const choice of pairs) {
    const { card, pile } = choice;
    if (hand.length === 1) {
      return {
        type: 'play',
        cardId: card.id,
        pile,
        ...(card.kind === 'keystone' ? { chosenColour: COLOURS[0] } : {}),
      };
    }

    let score = 0;
    const pilesAfter = {
      left:
        pile === 'left'
          ? { colour: card.colour, number: card.number }
          : { colour: state.piles.left.colour, number: state.piles.left.number },
      right:
        pile === 'right'
          ? { colour: card.colour, number: card.number }
          : { colour: state.piles.right.colour, number: state.piles.right.number },
    };

    if (card.kind === 'keystone') {
      score -= hand.length <= 2 ? 0 : 12;
      const chosenColour = pickBestColourForHand(hand, card.id);
      pilesAfter[pile] = { colour: chosenColour, number: null };
      let remMatches = 0;
      for (const c of hand) {
        if (c.id !== card.id && c.colour === chosenColour) remMatches++;
      }
      score += remMatches * 2.5;
      if (score > bestScore) {
        bestScore = score;
        bestAction = { type: 'play', cardId: card.id, pile, chosenColour };
      }
      continue;
    }

    score += card.points * 1.1;
    const harmony = detectHarmony(card, pile, state.piles);
    const actionObj = { type: 'play', cardId: card.id, pile };

    if (harmony === 'number' && hand.length >= 3) {
      score += 22;
      const giftTargetSeat = pickLeaderOpponent(state, actor);
      if (state.hands[giftTargetSeat].length === 1) score += 16;
      const giftCardId = pickGiftCardId(hand, card.id, pilesAfter);
      actionObj.giftTargetSeat = giftTargetSeat;
      actionObj.giftCardId = giftCardId;
    } else if (harmony === 'colour') {
      const targets = getTideTargets(state, actor);
      const minOppLen = state.hands[targets[0]].length;
      score += 15 + targets.length * 8;
      if (minOppLen <= 2) score += 15;
      const nextSeat = state.activeSeats[(state.activeSeats.indexOf(actor) + 1) % state.activeSeats.length];
      if (state.hands[nextSeat].length <= 2) score += 8;
    }

    let flex = 0;
    let setup = 0;
    for (const c of hand) {
      if (c.id === card.id || c.id === actionObj.giftCardId) continue;
      if (c.kind === 'keystone') {
        flex += 0.5;
        continue;
      }
      const mL = c.colour === pilesAfter.left.colour || c.number === pilesAfter.left.number;
      const mR = c.colour === pilesAfter.right.colour || c.number === pilesAfter.right.number;
      if (mL || mR) flex += 1.5;
      if (
        pilesAfter.left.colour !== pilesAfter.right.colour &&
        ((c.colour === pilesAfter.right.colour && c.number === pilesAfter.left.number) ||
          (c.colour === pilesAfter.left.colour && c.number === pilesAfter.right.number))
      ) {
        setup += 2.5;
      }
    }
    score += flex + setup;

    if (score > bestScore) {
      bestScore = score;
      bestAction = actionObj;
    }
  }

  return bestAction;
}

function runSingleRound(playerCount, botTypes, rng, checkInvariantEveryTurn) {
  let state = createRound(playerCount, rng);
  if (checkInvariantEveryTurn) assertInventoryInvariant(state);

  let turnsWith2Plays = 0;
  let turnsWith2Cards = 0;
  let colourHarmonies = 0;
  let numberHarmonies = 0;
  let draws = 0;
  let maxHandSize = Math.max(...state.hands.map((h) => h.length));

  while (state.result === null) {
    const actor = state.currentSeat;
    const { distinctPlayCount, distinctCardCount } = listLegalPlayPairs(state.hands[actor], state.piles);
    if (distinctPlayCount >= 2) turnsWith2Plays++;
    if (distinctCardCount >= 2) turnsWith2Cards++;

    const action = chooseBotAction(state, actor, botTypes[actor], rng);
    const { state: next, event } = applyAction(state, actor, action, rng);
    state = next;

    if (event.type === 'CARD_DRAWN') draws++;
    if (event.type === 'CARD_PLAYED') {
      if (event.harmony === 'colour') colourHarmonies++;
      if (event.harmony === 'number') numberHarmonies++;
    }
    for (const h of state.hands) {
      if (h.length > maxHandSize) maxHandSize = h.length;
    }
    if (checkInvariantEveryTurn) assertInventoryInvariant(state);
  }

  assertInventoryInvariant(state);

  return {
    turns: state.turnsPlayed,
    turnsWith2Plays,
    turnsWith2Cards,
    colourHarmonies,
    numberHarmonies,
    draws,
    reshuffles: state.reshuffleCount,
    maxHandSize,
    endReason: state.result.endReason,
    winners: state.result.winners,
  };
}

function main() {
  const rounds = Number(process.argv[2] ?? 5000);
  const seedBase = Number(process.argv[3] ?? 20261228);

  console.log(`Kemer v1 simulation | Node ${process.version} | rounds=${rounds}/playerCount | seedBase=${seedBase}`);
  console.log('---');

  for (const n of [2, 3, 4, 5, 6]) {
    // 1. All-sensible
    const rngS = createRng(seedBase + n * 1009);
    const turnsS = [];
    let totTurnsS = 0,
      twoPlaysS = 0,
      twoCardsS = 0,
      chS = 0,
      nhS = 0,
      drwS = 0,
      rshS = 0,
      boundS = 0,
      sumMaxHS = 0,
      maxHS = 0;
    const seatsS = Array(n).fill(0);

    for (let r = 0; r < rounds; r++) {
      const res = runSingleRound(n, Array(n).fill('sensible'), rngS, r < 200);
      turnsS.push(res.turns);
      totTurnsS += res.turns;
      twoPlaysS += res.turnsWith2Plays;
      twoCardsS += res.turnsWith2Cards;
      chS += res.colourHarmonies;
      nhS += res.numberHarmonies;
      drwS += res.draws;
      rshS += res.reshuffles;
      if (res.endReason !== 'empty-hand') boundS++;
      sumMaxHS += res.maxHandSize;
      if (res.maxHandSize > maxHS) maxHS = res.maxHandSize;
      for (const w of res.winners) seatsS[w] += 1 / res.winners.length;
    }
    turnsS.sort((a, b) => a - b);

    // 2. All-random
    const rngR = createRng(seedBase + 50000 + n * 1009);
    const turnsR = [];
    let totTurnsR = 0,
      twoPlaysR = 0,
      boundR = 0;
    const seatsR = Array(n).fill(0);

    for (let r = 0; r < rounds; r++) {
      const res = runSingleRound(n, Array(n).fill('random'), rngR, r < 200);
      turnsR.push(res.turns);
      totTurnsR += res.turns;
      twoPlaysR += res.turnsWith2Plays;
      if (res.endReason !== 'empty-hand') boundR++;
      for (const w of res.winners) seatsR[w] += 1 / res.winners.length;
    }
    turnsR.sort((a, b) => a - b);

    // 3. 1 Sensible vs (N-1) Random (rotating seat evenly)
    const rngM = createRng(seedBase + 100000 + n * 1009);
    let sensWins = 0;
    let boundM = 0;
    for (let r = 0; r < rounds; r++) {
      const sSeat = r % n;
      const bots = Array(n).fill('random');
      bots[sSeat] = 'sensible';
      const res = runSingleRound(n, bots, rngM, false);
      if (res.endReason !== 'empty-hand') boundM++;
      if (res.winners.includes(sSeat)) sensWins += 1 / res.winners.length;
    }

    const fmtPct = (v) => (v * 100).toFixed(1) + '%';
    const seatSStr = seatsS.map((w) => fmtPct(w / rounds)).join(' / ');
    const seatRStr = seatsR.map((w) => fmtPct(w / rounds)).join(' / ');

    console.log(`\n[${n} Players]`);
    console.log(
      `  All-sensible : turns mean=${(totTurnsS / rounds).toFixed(1)} med=${turnsS[Math.floor(rounds * 0.5)]} p90=${turnsS[Math.floor(rounds * 0.9)]} p95=${turnsS[Math.floor(rounds * 0.95)]} max=${turnsS[rounds - 1]}`
    );
    console.log(
      `                 >=2 legal plays=${fmtPct(twoPlaysS / totTurnsS)} (>=2 distinct cards=${fmtPct(twoCardsS / totTurnsS)}) | CH=${fmtPct(chS / totTurnsS)} NH=${fmtPct(nhS / totTurnsS)} draw=${fmtPct(drwS / totTurnsS)} reshuffles/rd=${(rshS / rounds).toFixed(2)}`
    );
    console.log(
      `                 maxHand avg=${(sumMaxHS / rounds).toFixed(1)} peak=${maxHS} | hitBound=${boundS}/${rounds} (${((boundS / rounds) * 100).toFixed(2)}%)`
    );
    console.log(`                 seat win rates: ${seatSStr}`);
    console.log(
      `  All-random   : turns mean=${(totTurnsR / rounds).toFixed(1)} med=${turnsR[Math.floor(rounds * 0.5)]} p95=${turnsR[Math.floor(rounds * 0.95)]} max=${turnsR[rounds - 1]} | >=2 plays=${fmtPct(twoPlaysR / totTurnsR)} | hitBound=${boundR}/${rounds} | seats=${seatRStr}`
    );
    console.log(
      `  1 Sens vs Rnd: sensible win rate=${fmtPct(sensWins / rounds)} (random baseline=${fmtPct(1 / n)}) | hitBound=${boundM}/${rounds}`
    );
  }
}

main();
