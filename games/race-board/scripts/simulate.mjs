// Long simulations, kept out of the test suite: node scripts/simulate.mjs [games]
import console from 'node:console';
import { registerHooks } from 'node:module';
import process from 'node:process';

// Node strips the types; the sources import each other without a file extension.
registerHooks({
  resolve: (specifier, context, next) =>
    next(/^\.\/\w+$/.test(specifier) ? `${specifier}.ts` : specifier, context),
});
const { cells, chooseAction, legalActions, raceBoard } =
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

function play(kinds, seed) {
  const random = generator(seed * 7919);
  const players = kinds.map((_, seat) => `p${seat}`);
  let state = raceBoard.create({ players }, null);
  const seen = {
    turns: 0,
    choices: 0,
    moves: 0,
    hits: 0,
    passes: 0,
    bypass: 0,
  };
  while (!state.end) {
    const actor = players[state.turn];
    const actions = legalActions(state);
    const action =
      kinds[state.turn] === 'bot'
        ? chooseAction(raceBoard.project(state, { kind: 'spectator' }), actor)
        : actions[random(actions.length)];
    const facts = action.type === 'roll' ? random(6) + 1 : null;
    const event = raceBoard.decide(state, action, { actor }, facts);
    if (!event.ok) throw new Error(event.code);
    const next = raceBoard.reduce(state, event.value, 0);
    if (action.type === 'roll') {
      seen.turns++;
      if (next.rolled === null) seen.passes++;
    } else {
      seen.moves++;
      if (actions.length > 1) seen.choices++;
      if (/^[EG]/.test(cells[action.to].name)) seen.bypass++;
      if (
        state.pawns.some(
          (pawns, seat) => seat !== state.turn && pawns.includes(action.to),
        ) &&
        cells[action.to].kind === 'open'
      )
        seen.hits++;
    }
    state = next;
  }
  return { ...seen, rounds: state.round, end: state.end };
}

function report(kinds, offset = 0) {
  const total = { choices: 0, moves: 0, hits: 0, passes: 0, bypass: 0 };
  const turns = [];
  const wins = kinds.map(() => 0);
  let shared = 0;
  let limited = 0;
  let rounds = 0;
  for (let game = 1; game <= games; game++) {
    const match = play(kinds, offset + game);
    turns.push(match.turns);
    for (const key of Object.keys(total)) total[key] += match[key];
    rounds = Math.max(rounds, match.rounds);
    if (match.end.reason === 'round-limit') limited++;
    if (match.end.winners.length > 1) shared++;
    for (const seat of match.end.winners)
      wins[seat] += 1 / match.end.winners.length;
  }
  turns.sort((a, b) => a - b);
  const at = (part) => turns[Math.floor(part * (games - 1))];
  const all = turns.reduce((sum, item) => sum + item, 0);
  const percent = (part, whole) => `${((100 * part) / whole).toFixed(1)}%`;
  console.log(
    [
      kinds.join(' '),
      `  turns p10 ${at(0.1)}, median ${at(0.5)}, p90 ${at(0.9)}, max ${at(1)}; most rounds ${rounds}; round limit ${limited}`,
      `  two or more moves ${percent(total.choices, all)} of turns, passes ${percent(total.passes, all)}, hits per match ${(total.hits / games).toFixed(1)}, bypass ${percent(total.bypass, total.moves)} of moves`,
      `  wins by seat (shared wins split) ${wins.map((item) => percent(item, games)).join(' ')}; shared ${percent(shared, games)}`,
    ].join('\n'),
  );
}

console.log(`${games} matches per line-up, Node ${process.version}`);
for (const kinds of [
  ['bot', 'bot'],
  ['bot', 'bot', 'bot'],
  ['bot', 'bot', 'bot', 'bot'],
  ['random', 'random', 'random', 'random'],
  ['bot', 'random'],
  ['random', 'bot'],
  ['bot', 'random', 'random', 'random'],
  ['random', 'random', 'random', 'bot'],
])
  report(kinds);
