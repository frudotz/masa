// Long simulations, kept out of the test suite: node scripts/simulate.mjs [matches] [form]
import console from 'node:console';
import { registerHooks } from 'node:module';
import { performance } from 'node:perf_hooks';
import process from 'node:process';

// Node strips the types; the sources import each other without a file extension.
registerHooks({
  resolve: (specifier, context, next) =>
    next(/^\.\/\w+$/.test(specifier) ? `${specifier}.ts` : specifier, context),
});
const { cards, chooseAction, legalActions, needsShuffle, batak } =
  await import('../src/index.ts');

const matches = Number(process.argv[2] ?? 200);
const form = process.argv[3] ?? 'auction';
const options = { form, hands: 11 };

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

const players = ['A', 'B', 'C', 'D'];
/** The seats that bots take against random players: one, or both partners. */
const isBot = (seat, bot) =>
  form === 'pairs' ? seat % 2 === bot % 2 : seat === bot;
for (const solo of [false, true]) {
  const times = [];
  let wins = 0;
  const kept = [0, 0];
  const contracts = {};
  for (let i = 0; i < matches; i++) {
    const random = generator(7919 * (i + 1) + 4);
    const bot = i % 4;
    let state = batak.create({ players, options }, shuffle(random));
    let guard = 0;
    while (!state.table.end) {
      if (++guard > 726) throw new Error('Unbounded match');
      const seat = state.table.turn;
      const actor = players[seat];
      const view = batak.project(state, { kind: 'player', playerId: actor });
      let action;
      if (solo && !isBot(seat, bot)) {
        const moves = legalActions(view);
        action = moves[random(moves.length)];
      } else {
        const before = performance.now();
        action = chooseAction(view);
        times.push(performance.now() - before);
      }
      const event = batak.decide(
        state,
        action,
        { actor },
        needsShuffle(action) ? shuffle(random) : null,
      );
      if (!event.ok) throw new Error(event.code);
      state = batak.reduce(state, event.value, 0);
      const { result, declared, bidder, bid } = state.table;
      if (action.type === 'play' && result)
        for (const i of declared ? [0, 1, 2, 3] : [bidder]) {
          if (solo && !isBot(i, bot)) continue;
          const goal = declared ? declared[i] : bid;
          kept[0]++;
          if (result.points[i] > 0) kept[1]++;
          contracts[goal] = (contracts[goal] ?? 0) + 1;
        }
    }
    const { winners } = state.table.end;
    wins += winners.filter((i) => isBot(i, bot)).length / winners.length;
  }
  times.sort((a, b) => a - b);
  console.log(
    process.platform,
    process.arch,
    process.version,
    form,
    solo ? 'one bot' : 'all bots',
    matches,
    'matches, rotating seat wins %',
    ((100 * wins) / matches).toFixed(2),
    'contracts kept %',
    ((100 * kept[1]) / kept[0]).toFixed(1),
    JSON.stringify(contracts),
    times.length,
    'decisions, ms p50/p99/max',
    [0.5, 0.99, 1].map((q) =>
      times[Math.ceil(times.length * q) - 1].toFixed(6),
    ),
  );
}
