// Long simulations, kept out of the test suite: node scripts/simulate.mjs [games]
import console from 'node:console';
import { registerHooks } from 'node:module';
import process from 'node:process';

// Node strips the types; the sources import each other without a file extension.
registerHooks({
  resolve: (specifier, context, next) =>
    next(/^\.\/\w+$/.test(specifier) ? `${specifier}.ts` : specifier, context),
});
const { cards, chooseAction, legalActions, colorCards, needsShuffle } =
  await import('../src/index.ts');

const games = Number(process.argv[2] ?? 2000);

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
  const ids = cards.map((card) => card.id);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = random(i + 1);
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return ids;
}

function report(n, solo) {
  const players = Array.from({ length: n }, (_, i) => String(i));
  const wins = players.map(() => 0);
  const lengths = [];
  let limited = 0,
    choices = 0,
    total = 0,
    soloWins = 0;
  for (let i = 0; i < games; i++) {
    const random = generator(7919 * (i + 1));
    let state = colorCards.create({ players }, shuffle(random));
    while (!state.table.end) {
      const { turn, afterDraw } = state.table;
      const actor = players[turn];
      const view = colorCards.project(state, {
        kind: 'player',
        playerId: actor,
      });
      const moves = legalActions(view).filter((a) => a.type === 'play');
      if (!afterDraw && moves.length) choices++;
      const action =
        !solo || turn === i % n
          ? chooseAction(view)
          : moves.length
            ? moves[random(moves.length)]
            : legalActions(view)[0];
      const result = colorCards.decide(
        state,
        action,
        { actor },
        needsShuffle(state, action) ? shuffle(random) : null,
      );
      if (!result.ok) throw new Error(result.code);
      state = colorCards.reduce(state, result.value, 0);
    }
    const { turns, end } = state.table;
    total += turns;
    lengths.push(turns);
    if (end.reason === 'limit') limited++;
    for (const seat of end.winners) {
      wins[seat] += 1 / end.winners.length;
      if (seat === i % n) soloWins += 1 / end.winners.length;
    }
  }
  lengths.sort((a, b) => a - b);
  const pct = (x) => (100 * x).toFixed(2);
  console.log(
    n,
    solo ? 'one bot' : 'bots',
    [0.1, 0.5, 0.9, 1].map((q) => lengths[Math.floor(q * (games - 1))]),
    pct(choices / total),
    wins.map((w) => pct(w / games)),
    solo ? pct(soloWins / games) : '-',
    limited,
  );
}

console.log(
  process.version,
  games,
  'matches per row: seats, lineup, turns p10/median/p90/max, choice %, wins % by seat, solo bot %, limit hits',
);
for (const solo of [false, true]) for (let n = 2; n <= 6; n++) report(n, solo);
