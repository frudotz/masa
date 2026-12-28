// Long simulations, kept out of the test suite:
//   node scripts/simulate.mjs [matches] [line-up number, or all]
import console from 'node:console';
import { registerHooks } from 'node:module';
import process from 'node:process';

// Node strips the types; the sources import each other without a file extension.
registerHooks({
  resolve: (specifier, context, next) =>
    next(/^\.\/\w+$/.test(specifier) ? `${specifier}.ts` : specifier, context),
});
const { chooseAction, legalActions, raceBoard } =
  await import('../src/index.ts');

const games = Number(process.argv[2] ?? 1000);
const chosen = process.argv[3] ?? 'all';

function generator(seed) {
  let state = seed;
  return (sides) => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed);
    return ((mixed ^ (mixed >>> 14)) >>> 0) % sides;
  };
}

const zero = { turns: 0, choices: 0, idle: 0, hits: 0, entries: 0 };

function play(kinds, seed) {
  const random = generator(seed * 7919);
  const players = kinds.map((_, seat) => `p${seat}`);
  let state = raceBoard.create({ players }, null);
  const seen = { ...zero, rolls: 0 };
  let moved = false;
  while (!state.end) {
    const { turn, round } = state;
    const actor = players[turn];
    const actions = legalActions(state);
    const action =
      kinds[turn] === 'bot'
        ? chooseAction(raceBoard.project(state, { kind: 'spectator' }), actor)
        : actions[random(actions.length)];
    const facts = action.type === 'roll' ? random(6) + 1 : null;
    const event = raceBoard.decide(state, action, { actor }, facts);
    if (!event.ok) throw new Error(event.code);
    const next = raceBoard.reduce(state, event.value, 0);
    seen.entries++;
    if (action.type === 'roll') seen.rolls++;
    else {
      moved = true;
      if (actions.length > 1) seen.choices++;
      const yard = (match) =>
        match.pawns
          .filter((_, seat) => seat !== turn)
          .flat()
          .filter((at) => at === 0).length;
      seen.hits += yard(next) - yard(state);
    }
    if (next.end || next.turn !== turn || next.round !== round) {
      seen.turns++;
      if (!moved) seen.idle++;
      moved = false;
    }
    state = next;
  }
  return { ...seen, rounds: state.round, end: state.end };
}

function report(kinds) {
  const total = { ...zero };
  const rolls = [];
  const rounds = [];
  const wins = kinds.map(() => 0);
  let limited = 0;
  for (let game = 1; game <= games; game++) {
    const match = play(kinds, game);
    for (const key of Object.keys(total)) total[key] += match[key];
    rolls.push(match.rolls);
    rounds.push(match.rounds);
    if (match.end.reason === 'round-limit') limited++;
    for (const seat of match.end.winners)
      wins[seat] += 1 / match.end.winners.length;
  }
  const spread = (list) => {
    list.sort((a, b) => a - b);
    const at = (part) => list[Math.floor(part * (games - 1))];
    return `p10 ${at(0.1)}, median ${at(0.5)}, p90 ${at(0.9)}, p99 ${at(0.99)}, max ${at(1)}`;
  };
  const percent = (part, whole) => `${((100 * part) / whole).toFixed(1)}%`;
  const mean = (sum) => (sum / games).toFixed(1);
  const allRolls = rolls.reduce((sum, item) => sum + item, 0);
  console.log(
    [
      `${kinds.join(' ')}: ${games} matches, Node ${process.version}`,
      `  rolls ${spread(rolls)}`,
      `  rounds ${spread(rounds)}; round limit ${limited}`,
      `  per match: turns ${mean(total.turns)}, entries ${mean(total.entries)}, hits ${mean(total.hits)}, choices ${mean(total.choices)}`,
      `  two or more moves ${percent(total.choices, allRolls)} of rolls, turns without a move ${percent(total.idle, total.turns)}`,
      `  wins by seat ${wins.map((item) => percent(item, games)).join(' ')}`,
    ].join('\n'),
  );
}

const lineUps = [
  ['bot', 'bot'],
  ['bot', 'bot', 'bot'],
  ['bot', 'bot', 'bot', 'bot'],
  ['random', 'random'],
  ['random', 'random', 'random', 'random'],
  ['bot', 'random'],
  ['random', 'bot'],
  ['bot', 'random', 'random', 'random'],
  ['random', 'random', 'random', 'bot'],
];
for (const [index, kinds] of lineUps.entries())
  if (chosen === 'all' || Number(chosen) === index + 1) report(kinds);
