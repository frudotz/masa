import 'fake-indexeddb/auto';
import { expect, test } from 'vitest';
import { deal } from './dealer.test-helper';

/* Whoever resigns cannot win, also with the best score. If a guest disagreed about that, the match
   would stand still for everybody. */
test.each(['okey', 'okey-101', 'pisti', 'batak'] as const)(
  '%s: everybody accepts a resignation in a hand and between two hands',
  async (kind) => {
    const game = await deal(kind, 4);
    const resignations = async () => {
      for (const port of game.ports) {
        const { intent, opening } = await game.sign(port, { type: 'resign' });
        const next = await game.entry(intent, opening);
        expect(next?.answers, `seat ${port.seat}`).toEqual([true, true, true]);
        const { winners } = next!.body.result as { winners: number[] };
        expect(winners).not.toContain(port.table.me);
      }
    };
    for (let i = 0; i < 5; i++) await game.step();
    await resignations();
    while (game.table.phase !== 'over') await game.step();
    expect(game.table.end).toBeNull();
    await resignations();
  },
  60000,
);
