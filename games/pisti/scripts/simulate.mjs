// Long simulations, kept out of the test suite: node scripts/simulate.mjs [matches]
import console from 'node:console';
import { registerHooks } from 'node:module';
import { performance } from 'node:perf_hooks';
import process from 'node:process';

// Node strips the types; the sources import each other without a file extension.
registerHooks({
  resolve: (specifier, context, next) =>
    next(/^\.\/\w+$/.test(specifier) ? `${specifier}.ts` : specifier, context),
});
const { cards, chooseAction, legalActions, needsShuffle, pisti } =
  await import('../src/index.ts');

const matches = Number(process.argv[2] ?? 200);

function generator(seed) {
  let state = seed;
  return (sides) => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed);
    return ((mixed ^ (mixed >>> 14)) >>> 0) % sides;
  };
}
function shuffle(random) {
  const list = cards.map((card) => card.id);
  for (let i = list.length - 1; i > 0; i--) {
    const j = random(i + 1);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

function report(n, solo) {
  const players = Array.from({ length: n }, (_, i) => String(i));
  const wins = players.map(() => 0);
  const handsPerMatch = [];
  const botSeatOf = (match) => match % n;
  let botWins = 0;
  let steps = 0;
  for (let i = 0; i < matches; i++) {
    const random = generator(7919 * (i + 1) + n);
    const botSeat = botSeatOf(i);
    let state = pisti.create({ players }, shuffle(random));
    let guard = 0;
    while (!state.table.end) {
      if (++guard > 200_000) throw new Error('unbounded match');
      steps++;
      const seat =
        solo && state.table.phase === 'playing'
          ? state.table.turn
          : state.table.turn;
      const view = pisti.project(state, {
        kind: 'player',
        playerId: players[seat],
      });
      let action;
      if (solo && seat !== botSeat && state.table.phase === 'playing') {
        const moves = legalActions(view);
        action = moves[random(moves.length)];
      } else {
        const before = performance.now();
        action = chooseAction(view);
        times.push(performance.now() - before);
        if (!solo && state.table.phase === 'over') action = { type: 'deal' };
      }
      const event = pisti.decide(
        state,
        action,
        { actor: players[seat] },
        needsShuffle(action) ? shuffle(random) : null,
      );
      if (!event.ok) throw new Error(event.code);
      state = pisti.reduce(state, event.value, 0);
    }
    handsPerMatch.push(state.table.hand);
    for (const seat of state.table.end.winners) {
      wins[seat] += 1 / state.table.end.winners.length;
      if (seat === botSeat) botWins += 1 / state.table.end.winners.length;
    }
  }
  handsPerMatch.sort((a, b) => a - b);
  const pct = (x) => ((100 * x) / matches).toFixed(1);
  console.log(
    `${n} players, ${solo ? 'one bot against random play' : 'all bots'}`,
    `hands per match p10/median/p90/max`,
    [0.1, 0.5, 0.9, 1].map((q) => handsPerMatch[Math.floor(q * (matches - 1))]),
    `match wins by seat %`,
    wins.map((w) => pct(w)),
    solo ? `bot match win % ${pct(botWins)}` : '',
    `steps ${steps}`,
  );
}

const times = [];
console.log(process.version, matches, 'matches per line-up');
for (const n of [2, 4]) report(n, false);
for (const n of [2, 4]) report(n, true);
times.sort((a, b) => a - b);
console.log(
  'decision ms p50/p99/max',
  [0.5, 0.99, 1].map((q) =>
    times[Math.floor(q * (times.length - 1))].toFixed(3),
  ),
  'of',
  times.length,
);
console.log('calls over 5 ms', times.filter((ms) => ms > 5).length);
