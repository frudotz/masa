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
const { chooseAction, legalActions, okey, needsShuffle, tiles } =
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
  const ids = [...tiles];
  for (let i = ids.length - 1; i > 0; i--) {
    const j = random(i + 1);
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return ids;
}

const players = ['A', 'B', 'C', 'D'];
const times = [];
let slowest = { ms: 0, view: null };

/** The comparison player: finishes when it can, otherwise draws and throws at random. */
function careless(view, random) {
  const actions = legalActions(view);
  const finish = actions.find((a) => a.type === 'finish');
  if (finish) return finish;
  const discards = actions.filter((a) => a.type === 'discard');
  return discards.length ? discards[random(discards.length)] : actions[0];
}

function report(solo) {
  const wins = [0, 0, 0, 0];
  const hands = [];
  const turns = [];
  const by = { finish: 0, exhausted: 0, limit: 0 };
  let pairs = 0,
    doubled = 0,
    shown = 0,
    soloWins = 0,
    soloHands = 0;
  for (let i = 0; i < matches; i++) {
    const random = generator(7919 * (i + 1));
    let state = okey.create({ players, first: i % 4 }, shuffle(random));
    for (;;) {
      const { table } = state;
      if (table.end) break;
      const seat = table.turn;
      const view = okey.project(state, {
        kind: 'player',
        playerId: players[seat],
      });
      let action;
      if (solo && seat !== i % 4 && table.phase !== 'over')
        action = careless(view, random);
      else {
        const before = performance.now();
        action = chooseAction(view);
        const ms = performance.now() - before;
        times.push(ms);
        if (ms > slowest.ms) slowest = { ms, view };
      }
      const event = okey.decide(
        state,
        action,
        { actor: players[seat] },
        needsShuffle(action) ? shuffle(random) : null,
      );
      if (!event.ok) throw new Error(event.code);
      state = okey.reduce(state, event.value, 0);
      if (action.type === 'show') shown++;
      const { result, phase } = state.table;
      if (phase === 'over' && table.phase !== 'over') {
        by[result.reason]++;
        turns.push(state.table.turns);
        if (result.pairs) pairs++;
        if (result.okey) doubled++;
        if (result.winner === i % 4) soloHands++;
      }
    }
    const { end, hand } = state.table;
    hands.push(hand);
    for (const seat of end.winners) wins[seat] += 1 / end.winners.length;
    if (end.winners.includes(i % 4)) soloWins += 1 / end.winners.length;
  }
  const spread = (list) => {
    list.sort((a, b) => a - b);
    return [0.1, 0.5, 0.9, 1].map(
      (q) => list[Math.floor(q * (list.length - 1))],
    );
  };
  const total = by.finish + by.exhausted + by.limit;
  const pct = (x) => ((100 * x) / total).toFixed(2);
  console.log(solo ? 'one bot against three careless players' : 'four bots');
  console.log('  hands', total, 'per match p10/median/p90/max', spread(hands));
  console.log('  turns per hand p10/median/p90/max', spread(turns));
  console.log(
    '  finished %',
    pct(by.finish),
    'pile empty %',
    pct(by.exhausted),
    'turn limit',
    by.limit,
  );
  console.log(
    '  of all hands: pairs %',
    pct(pairs),
    'okey discard %',
    pct(doubled),
    'indicator shown %',
    pct(shown),
  );
  console.log(
    '  match wins by seat %',
    wins.map((w) => ((100 * w) / matches).toFixed(1)),
  );
  if (solo)
    console.log(
      '  bot: match win %',
      ((100 * soloWins) / matches).toFixed(1),
      'hand win %',
      pct(soloHands),
    );
}

console.log(process.version, matches, 'matches per line-up');
report(false);
report(true);
times.sort((a, b) => a - b);
console.log(
  'decision ms p50/p99/max',
  [0.5, 0.99, 1].map((q) =>
    times[Math.floor(q * (times.length - 1))].toFixed(2),
  ),
  'of',
  times.length,
);

// A single slow call may be a garbage collection pause: time that position again.
const again = Array.from({ length: 21 }, () => {
  const before = performance.now();
  chooseAction(slowest.view);
  return performance.now() - before;
}).sort((a, b) => a - b);
console.log(
  'calls over 50 ms',
  times.filter((ms) => ms > 50).length,
  '| slowest position repeated 21 times, median ms',
  again[10].toFixed(2),
);
