import { expect, test } from 'vitest';
import {
  lab,
  table,
  meter,
  moveTiles,
  type Browser,
} from './browser.test-helper';
import type { GameId, Rules } from './index';
import type { OkeyView } from '@masa/game-okey';
import type { Okey101View } from '@masa/game-okey-101';
import type { PistiView } from '@masa/game-pisti';
import * as rules from './rules';

type Case = readonly [GameId, number, Rules?];

/**
 * Whole matches of the games with bots in the empty chairs. They take long, so every game has its
 * own `matches-*.test.ts`: files run side by side, tests in one file do not.
 */
export const wholeMatches = (matches: readonly Case[]) =>
  test.each(matches.map(([game, n, options]) => [game, n, options] as const))(
    'workerd %s %i %o',
    async (game, n, options?: Rules) => {
      const players = await table(game, n, options);
      const [host] = players as [Browser];
      const stats = meter(players);
      const people = new Array<boolean>(rules.chairs(game, n)).fill(false);
      expect(host.now.bots).toEqual(
        n === 2 && (rules.isTileGame(game) || game === 'batak')
          ? [false, true, false, true]
          : people.map((_, seat) => seat >= n),
      );
      let count = 0;
      while (!host.now.result) {
        if (count % 12 === 11) {
          await lab.advance(61000);
          for (const p of players) p.clock.skip(61000);
        }
        await moveTiles(players);
        count++;
      }
      for (const p of players) {
        expect(p.now.result).toEqual(host.now.result);
        expect(p.net.state.errors.filter((code) => code !== 'offline')).toEqual(
          [],
        );
      }
      const frames = players.reduce(
        (sum, p) => sum + p.net.state.frames.length,
        0,
      );
      expect(frames).toBeLessThan(40 * 300);
      if (process.env['MEASURE'])
        console.log({
          game,
          ...options,
          people: n,
          decisions: count,
          entries: host.now.revision,
          hands: (host.now.view as OkeyView | Okey101View | PistiView).table
            .hand,
          frames,
          kinds: stats.counts,
        });
    },
    120000,
  );
