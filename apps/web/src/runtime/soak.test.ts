import { appendFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import {
  clients,
  games as plain,
  lab,
  moveTiles,
  settled,
} from './browser.test-helper';
import type { Browser } from './browser.test-helper';
import {
  chance,
  expectSecrets,
  newReport,
  soakMatch,
  soakTable,
} from './soak.test-helper';
import type { GameId, Rules } from './index';
import { optionsFor, supports } from './rules';

/*
 * Whole matches over the relay with any legal moves, double presses, moves at the same moment,
 * wrong clocks, lost frames, broken connections and reloads. Always one short run of each game. For a
 * long one: SOAK_SECONDS=60 SOAK_GAMES=okey,batak SOAK_SEED=7 SOAK_LOG=/tmp/soak vitest run soak
 */
const seconds = Number(process.env['SOAK_SECONDS'] ?? 0);
const seed = Number(process.env['SOAK_SEED'] ?? 1);
const chosen = process.env['SOAK_GAMES']?.split(',');
const games = (
  [...plain, 'okey', 'okey-101', 'pisti', 'batak'] as const
).filter((game) => !chosen || chosen.includes(game));
/** Every value of every option takes its turn. The short run plays the shortest form. */
const forms: Partial<Record<GameId, readonly Rules[]>> = {
  backgammon: [
    { target: 1, mars: 2 },
    { target: 3, mars: 3 },
    { target: 5, mars: 2 },
  ],
  batak: [
    { form: 'pairs', hands: 5 },
    { form: 'auction', hands: 5 },
    { form: 'spades', hands: 5 },
    { form: 'auction', hands: 11 },
  ],
  'color-cards': [{ stack: 'yes' }, { stack: 'no' }],
  fleet: [{ hit: 'again' }, { hit: 'pass' }],
  'okey-101': [
    { form: 'pairs', hands: 3, rising: 'yes' },
    { form: 'solo', hands: 3, rising: 'no' },
    { form: 'solo', hands: 5, rising: 'yes' },
    { form: 'pairs', hands: 9, rising: 'no' },
  ],
  okey: [
    { points: 10, colour: 'yes' },
    { points: 20, colour: 'no' },
  ],
  pisti: [{ target: 101 }, { target: 151 }],
  'race-board': [
    { tries: 3, hit: 'again', block: 'yes' },
    { tries: 1, hit: 'pass', block: 'no' },
    { tries: 3, hit: 'pass', block: 'no' },
  ],
};

test.each(games)(
  'soak %s',
  async (game) => {
    const luck = chance(seed * 1_000_003 + games.indexOf(game));
    const report = newReport();
    const end = Date.now() + seconds * 1000;
    const sizes = [2, 3, 4, 6].filter((size) => supports(game, size));
    for (let match = 0; match === 0 || Date.now() < end; match++) {
      const known = forms[game];
      const options = known?.[match % known.length];
      if (options) expect(optionsFor(game, options)).toEqual(options);
      // Free quota is not the subject here: every table starts a new day.
      if (match > 0) await lab.advance(86_400_000);
      const players = await soakTable(
        game,
        sizes[(match + seed) % sizes.length]!,
        options,
        luck,
      );
      await soakMatch(
        players,
        luck,
        { loss: 0.05, wild: 0.4, most: seconds ? 400 : 30 },
        report,
      );
      for (const player of players) {
        clients.delete(player.client);
        player.client.close();
      }
    }
    expect(report.matches).toBeGreaterThan(0);
    const log = process.env['SOAK_LOG'];
    if (log)
      appendFileSync(log, JSON.stringify({ game, seed, ...report }) + '\n');
  },
  120_000 + seconds * 2_000,
);

test.each(
  (
    ['color-cards', 'okey', 'okey-101', 'pisti', 'batak', 'fleet'] as const
  ).filter((game) => games.includes(game)),
)('the soak would notice a secret of %s', async (game) => {
  const players = await soakTable(game, 2, undefined, chance(5));
  await settled(players);
  if (game === 'fleet') for (let i = 0; i < 2; i++) await moveTiles(players);
  expectSecrets(players, 'as it is');
  const [spy, rival] = players as [Browser, Browser];
  const view = rival.now.view as { hand?: number[]; own?: { salt: string } };
  const secret = view.hand
    ? { known: [view.hand[0]] }
    : { salt: view.own!.salt };
  const events = [{ ...spy.now.events.at(-1), ...secret }];
  const knows = { now: { ...spy.now, events } } as unknown as Browser;
  expect(() => expectSecrets([knows, rival], 'a leak')).toThrow();
});
