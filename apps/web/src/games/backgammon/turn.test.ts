import { describe, expect, it } from 'vitest';
import {
  backgammon,
  chooseAction,
  legalActions,
  nextSteps,
  playSteps,
  type BackgammonState,
  type Position,
  type Step,
} from '@masa/game-backgammon';
import { rollName } from './calls';
import { diceLeft, routesFrom } from './turn';

const players = ['ada', 'bora'];
/** Checkers by point, the first seat's positive; 25 is the bar, whoever is missing is off. */
function position(first: number[], second: number[]): Position {
  const board = Array<number>(24).fill(0);
  const bar: [number, number] = [0, 0];
  for (const [seat, group] of [first, second].entries())
    for (const point of group) {
      if (point === 25) bar[seat]!++;
      else board[point - 1]! += seat === 0 ? 1 : -1;
    }
  return { board, bar, off: [15 - first.length, 15 - second.length] };
}
const ends = ({ board, bar, off }: Position) =>
  JSON.stringify([board, bar, off]);

/** Seeded, so that a failure can be repeated. */
function source(seed: number) {
  let state = seed;
  return (limit: number) => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return Math.floor((state / 0x100000000) * limit);
  };
}

/** What the table does: takes a checker, goes one of the shown ways, until nothing is offered. */
function reachable(state: BackgammonState): Set<string> {
  const { turn } = state;
  const rolled = state.rolled!;
  const found = new Set<string>();
  const seen = new Set<string>();
  function press(played: readonly Step[]): void {
    const now = playSteps(state, turn, rolled, played)!;
    const key = ends(now) + diceLeft(rolled, played).sort().join();
    if (seen.has(key)) return;
    seen.add(key);
    const options = nextSteps(state, turn, rolled, played);
    if (options.length === 0) {
      const action = { type: 'move', steps: played } as const;
      const actor = { actor: players[turn]! };
      expect(backgammon.validate(state, action, actor).ok).toBe(true);
      found.add(ends(now));
      return;
    }
    for (const from of new Set(options.map((step) => step.from))) {
      const routes = routesFrom(state, turn, rolled, played, from);
      // Every single step is among the ways: nobody has to take two dice at once.
      for (const step of options.filter((option) => option.from === from))
        expect(routes.map(({ to }) => to)).toContain(step.to);
      for (const { steps, to } of routes) {
        expect(steps[0]!.from).toBe(from);
        expect(steps.at(-1)!.to).toBe(to);
        press([...played, ...steps]);
      }
    }
  }
  press([]);
  return found;
}

describe('building a turn at the table', () => {
  it('reaches every legal turn of 12 matches and nothing else', () => {
    const random = source(2026);
    let turns = 0;
    let shut = 0;
    for (let match = 0; match < 12; match++) {
      let state = backgammon.create({ players }, null);
      while (!state.end) {
        if (state.rolled) {
          const legal = new Set(
            legalActions(state).flatMap((action) =>
              action.type === 'move'
                ? [
                    ends(
                      playSteps(
                        state,
                        state.turn,
                        state.rolled!,
                        action.steps,
                      )!,
                    ),
                  ]
                : [],
            ),
          );
          const found = reachable(state);
          for (const end of legal) expect(found).toContain(end);
          // Beyond the list there are only wins with fewer dice.
          for (const end of found)
            if (!legal.has(end))
              expect(JSON.parse(end)[2][state.turn]).toBe(15);
          turns++;
        }
        const actor = { actor: players[state.turn]! };
        const legal = legalActions(state);
        // Sensible and wild matches bring up different positions.
        const action =
          match % 2
            ? chooseAction(
                backgammon.project(state, { kind: 'spectator' }),
                actor.actor,
              )!
            : legal[random(legal.length)]!;
        const die = () => random(6) + 1;
        const facts =
          action.type !== 'roll'
            ? null
            : state.opening[1] === null
              ? die()
              : [die(), die()];
        const event = backgammon.decide(state, action, actor, facts);
        if (!event.ok) throw new Error(event.code);
        state = backgammon.reduce(state, event.value, 0);
        if (Array.isArray(facts) && !state.rolled) shut++;
      }
    }
    expect(turns).toBeGreaterThan(500);
    expect(shut).toBeGreaterThan(3);
  }, 60_000);

  it('shows where one checker gets with both dice, and hits only when asked to', () => {
    // 13-8-7 and 13-12-7 meet; a lone checker stands on 8.
    const now = position([13, 13], [8, 24, 24]);
    const routes = routesFrom(now, 0, [5, 1], [], 13);
    expect(routes.map(({ to, hits }) => [to, hits])).toEqual([
      [8, [8]],
      [7, []],
      [12, []],
    ]);
    expect(
      routes.find(({ to }) => to === 7)!.steps.map(({ die }) => die),
    ).toEqual([1, 5]);
  });

  it('names a hit on the way when there is no other way', () => {
    const now = position([13, 13], [8, 12, 12]);
    const far = routesFrom(now, 0, [5, 1], [], 13).find(({ to }) => to === 7)!;
    expect(far.hits).toEqual([8]);
  });

  it('bears off with the lower of two dice that both do it', () => {
    const now = position([3, 2, 2], [24]);
    const off = routesFrom(now, 0, [6, 3], [], 3).find(
      ({ to }) => to === 'off',
    )!;
    expect(off.steps.map(({ die }) => die)).toEqual([3]);
  });

  it('counts the dice that are left', () => {
    expect(diceLeft([4, 4], [{ from: 13, to: 9, die: 4 }])).toEqual([4, 4, 4]);
    expect(diceLeft([6, 2], [{ from: 13, to: 7, die: 6 }])).toEqual([2]);
  });

  it('calls the well-known rolls by name in Turkish', () => {
    expect(rollName('tr', [5, 6])).toBe('6-5, şeşbeş');
    expect(rollName('tr', [2, 5])).toBe('5-2');
    expect(rollName('en', [6, 6])).toBe('6-6');
  });
});
