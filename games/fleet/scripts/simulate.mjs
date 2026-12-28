// Long simulations, kept out of the test suite: node scripts/simulate.mjs [games] [line-up 0-3]
import console from 'node:console';
import { registerHooks } from 'node:module';
import process from 'node:process';

// Node strips the types; the sources import each other without a file extension.
registerHooks({
  resolve: (specifier, context, next) =>
    next(/^\.\/\w+$/.test(specifier) ? `${specifier}.ts` : specifier, context),
});
const { chooseAction, chooseShot, duty, fleet, placeFleet, targets, matchOf } =
  await import('../src/index.ts');

const games = Number(process.argv[2] ?? 2000);
const players = ['p0', 'p1'];
const spectator = { kind: 'spectator' };
// Rules never look inside a commitment, and nobody attacks one here, so fixed values do.
const commitment = `masa-json-i1-sha256-v1:${'0'.repeat(64)}`;
const salt = '0'.repeat(64);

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
  let state = fleet.create({ players }, null);
  let entries = 0;
  const act = (seat, action, facts = null) => {
    const context = { actor: players[seat] };
    const checked = fleet.validate(state, action, context);
    if (!checked.ok) throw new Error(checked.code);
    const event = fleet.decide(state, checked.value, context, facts);
    if (!event.ok) throw new Error(event.code);
    state = fleet.reduce(state, event.value, 0);
    entries++;
  };
  for (const seat of [0, 1])
    act(
      seat,
      { type: 'commit', commitment },
      { layout: placeFleet(random), salt },
    );
  while (!state.verdict) {
    const { phase, seats } = duty(state);
    const [seat] = seats;
    if (phase === 'fire') {
      const open = targets(state, seat);
      const cell =
        kinds[seat] === 'bot'
          ? chooseShot(matchOf(fleet.project(state, spectator)), seat)
          : open[random(open.length)];
      act(seat, { type: 'fire', cell });
    } else {
      const viewer = { kind: 'player', playerId: players[seat] };
      act(
        seat,
        chooseAction(fleet.project(state, viewer), players[seat]),
        phase === 'opening' ? true : null,
      );
    }
  }
  if (state.verdict.status !== 'confirmed') throw new Error('Not confirmed');
  return {
    entries,
    rounds: state.shots[0].length,
    winners: state.verdict.winners,
    // The last view is the largest: nothing public is ever removed.
    bytes: JSON.stringify(fleet.project(state, spectator)).length,
  };
}

console.log(`${games} matches per line-up, Node ${process.version}`);
const lineUps = [
  ['bot', 'bot'],
  ['bot', 'random'],
  ['random', 'bot'],
  ['random', 'random'],
];
const only = process.argv[3];
for (const kinds of only ? [lineUps[Number(only)]] : lineUps) {
  const wins = [0, 0];
  let shared = 0;
  let entries = 0;
  let bytes = 0;
  const rounds = [];
  for (let game = 1; game <= games; game++) {
    const match = play(kinds, game);
    rounds.push(match.rounds);
    entries = Math.max(entries, match.entries);
    bytes = Math.max(bytes, match.bytes);
    if (match.winners.length > 1) shared++;
    for (const seat of match.winners) wins[seat] += 1 / match.winners.length;
  }
  rounds.sort((a, b) => a - b);
  const at = (part) => rounds[Math.floor(part * (games - 1))];
  const percent = (part) => `${((100 * part) / games).toFixed(1)}%`;
  console.log(
    `${kinds.join(' ')}\n  rounds p10 ${at(0.1)}, median ${at(0.5)}, p90 ${at(0.9)}, max ${at(1)}; most entries ${entries}; largest view ${bytes} B\n  wins by seat (shared wins split) ${wins.map(percent).join(' ')}; shared ${percent(shared)}`,
  );
}
