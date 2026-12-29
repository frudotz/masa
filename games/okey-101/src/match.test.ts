import { gameConformance, gameSecrecy } from '@masa/test-fixtures';
import * as fc from 'fast-check';
import { expect, it } from 'vitest';
import { act, inventory, names, player, viewers } from './okey.test-helper';
import {
  okey101 as game,
  chooseAction,
  legalActions,
  needsShuffle,
  tiles,
} from './index';
import type { Okey101Action as Action } from './index';
const shuffle = fc.shuffledSubarray([...tiles], { minLength: 106 });
const config = { players: names, hands: 2 };
type Step = {
  action: Action;
  actor: string;
  facts: readonly number[] | null;
  at: number;
};
it.each(['no', 'yes'] as const)(
  'conserves all ids and rebuilds every view with rising %s',
  (rising) => {
    fc.assert(
      fc.property(
        shuffle,
        shuffle,
        fc.array(fc.nat(), { minLength: 100, maxLength: 150 }),
        (a, b, picks) => {
          let s = game.create({ ...config, options: { hands: 9, rising } }, a);
          inventory(s);
          for (let i = 0; !s.table.end; i++) {
            if (i > 600) throw new Error('Match did not terminate');
            const actions = legalActions(game.project(s, player(s.table.turn)));
            s = act(
              s,
              actions[picks[i % picks.length]! % actions.length]!,
              s.table.turn,
              b,
            );
          }
          expect(s.table.hand).toBe(2);
        },
      ),
      { seed: 101, numRuns: 20 },
    );
  },
);
it.each(['no', 'yes'] as const)(
  'replays a deterministic bot match under the SDK contract with rising %s',
  async (rising) => {
    const chosen = { ...config, options: { hands: 9, rising } as const };
    const [a, b] = await fc.sample(shuffle, { seed: 101, numRuns: 2 });
    const steps: Step[] = [];
    let s = game.create(chosen, a!);
    while (!s.table.end) {
      const seat = s.table.turn;
      const view = game.project(s, player(seat));
      const action = chooseAction(view)!;
      expect(chooseAction(view)).toEqual(action);
      steps.push({
        actor: names[seat]!,
        action,
        facts: needsShuffle(action) ? b! : null,
        at: steps.length,
      });
      s = act(s, action, seat, b!);
    }
    await gameConformance(game, {
      players: names,
      config: chosen,
      initializationFacts: a!,
      steps,
    });
  },
);
function swap(order: readonly number[], a: number, b: number) {
  return order.with(a, order[b]!).with(b, order[a]!);
}
it.each([0, 1, 2, 3, 4])(
  'hides rival hands, private draws, pile and redeal from viewer %i',
  (seat) => {
    const viewer = viewers[seat]!;
    const others = [0, 1, 2, 3].filter((i) => i !== seat);
    const [a, b] = others.map((i) => 21 * i + 5);
    // First private draw by a rival, then throw an original tile on every turn.
    const draw = seat === 1 ? 87 : 86;
    const twin = swap(swap(tiles, a!, b!), draw, draw + 4);
    const steps: Step[] = [];
    let s = game.create(config, tiles);
    while (s.table.phase !== 'over') {
      const i = s.table.turn;
      const action: Action =
        s.table.phase === 'draw'
          ? { type: 'draw' }
          : {
              type: 'discard',
              tile: s.hands[i]!.find((t) => t !== a && t !== b && t < 85)!,
            };
      steps.push({ action, actor: names[i]!, facts: null, at: steps.length });
      s = act(s, action);
    }
    const trace = (order: readonly number[]) => ({
      config,
      players: names,
      initializationFacts: order,
      steps: [
        ...steps,
        {
          action: { type: 'deal' } as const,
          actor: 'A',
          facts: order,
          at: steps.length,
        },
      ],
    });
    gameSecrecy(game, trace(tiles), trace(twin), [viewer]);
    const choices = (order: readonly number[]) => {
      let state = game.create(config, order);
      return steps.map(({ action }) => {
        const view = game.project(state, viewer);
        state = act(state, action);
        return [legalActions(view), chooseAction(view)];
      });
    };
    expect(choices(tiles)).toEqual(choices(twin));
  },
);
it('beats three uniformly random legal-action players in seeded matches', async () => {
  const orders = await fc.sample(shuffle, { seed: 7919, numRuns: 60 });
  let seed = 101,
    wins = 0;
  for (let i = 0; i < 12; i++) {
    const bot = i % 4;
    let s = game.create(
      { players: names, hands: 5, first: bot },
      orders[5 * i]!,
    );
    while (!s.table.end) {
      const seat = s.table.turn;
      const view = game.project(s, player(seat));
      const actions = legalActions(view);
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const action =
        seat === bot ? chooseAction(view)! : actions[seed % actions.length]!;
      const event = game.decide(
        s,
        action,
        { actor: names[seat]! },
        needsShuffle(action) ? orders[5 * i + s.table.hand]! : null,
      );
      if (!event.ok) throw new Error(event.code);
      s = game.reduce(s, event.value, 0);
    }
    if (s.table.end.winners.includes(bot))
      wins += 1 / s.table.end.winners.length;
  }
  expect(wins).toBeGreaterThan(8);
});
