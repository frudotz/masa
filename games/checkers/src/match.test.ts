import { canonical, canonicalBytes, parseCanonical } from '@masa/game-engine';
import { gameConformance } from '@masa/test-fixtures';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { path, players } from './board.test-helper';
import { checkers, legalActions } from './game';

const config = { players };
const count = (board: string, letters: string) =>
  [...board].filter((piece) => letters.includes(piece)).length;

describe('matches', () => {
  it('passes conformance', () => {
    const steps = [
      ['white', { type: 'move', path: path('a3 a4') }],
      ['black', { type: 'move', path: path('a6 a5') }],
      ['black', { type: 'offer-draw' }],
      ['white', { type: 'accept-draw' }],
    ] as const;
    gameConformance(checkers, {
      config,
      initializationFacts: null,
      players,
      steps: steps.map(([actor, action], at) => ({
        actor,
        action,
        facts: null,
        at,
      })),
    });
  });

  it('random matches end, keep piece counts and round-trip', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 0, max: 0x7fffffff }), (seed) => {
        let random = seed;
        let state = checkers.create(config, null);
        let view = checkers.project(state, { kind: 'spectator' });
        let plies = 0;
        while (!state.end) {
          expect(++plies).toBeLessThan(2000);
          const actions = legalActions(state);
          expect(actions.length).toBeGreaterThan(0);
          random = (Math.imul(random, 1103515245) + 12345) >>> 1;
          const action = actions[(random >>> 8) % actions.length]!;
          const actor = players[state.turn];
          const checked = checkers.validate(state, action, { actor });
          if (!checked.ok) throw new Error(checked.code);
          const event = checkers.decide(state, checked.value, { actor }, null);
          if (!event.ok) throw new Error(event.code);
          const next = checkers.reduce(state, event.value, plies);
          view = checkers.reduceView(view, event.value, plies);

          if (action.type !== 'move') throw new Error('Unlisted action type');
          const [mine, theirs] = state.turn === 0 ? ['wW', 'bB'] : ['bB', 'wW'];
          expect(count(next.board, mine!)).toBe(count(state.board, mine!));
          const taken =
            count(state.board, theirs!) - count(next.board, theirs!);
          expect(taken === 0 || taken >= action.path.length - 1).toBe(true);
          expect(count(next.board, 'w')).toBeLessThanOrEqual(16);
          expect(next.board.slice(56)).not.toContain('w');
          expect(next.board.slice(0, 8)).not.toContain('b');

          const bytes = canonicalBytes(next);
          expect(canonical(parseCanonical(bytes))).toBe(canonical(next));
          expect(canonical(view)).toBe(
            canonical(checkers.project(next, { kind: 'spectator' })),
          );
          state = next;
        }
        expect(checkers.result(state)!.winners.length).toBeGreaterThan(0);
      }),
      { numRuns: 60, seed: 20261228 },
    );
  });
});

describe('hostile input', () => {
  const state = checkers.create(config, null);
  const good = path('a3 a4');
  const hostile: unknown[] = [
    null,
    1,
    'resign',
    [],
    {},
    { type: 'nope' },
    { type: 'resign', extra: 1 },
    { type: 'move' },
    { type: 'move', path: 'a3 a4' },
    { type: 'move', path: [] },
    { type: 'move', path: [good[0]] },
    { type: 'move', path: [...good, 32] },
    { type: 'move', path: good.map(String) },
    { type: 'move', path: [good[0], good[1]! + 0.5] },
    { type: 'move', path: { 0: good[0], 1: good[1], length: 2 } },
    { type: 'move', path: good, seat: 1 },
    { type: 'move', path: Array<number>(100_000).fill(0) },
    JSON.parse('{"__proto__":{"type":"resign"}}'),
    Object.create({ type: 'resign' }),
  ];

  it.each(hostile.map((input, i) => [i, input]))('rejects #%i', (_, input) => {
    expect(checkers.validate(state, input, { actor: 'white' }).ok).toBe(false);
  });

  it('never accepts or throws on arbitrary JSON moves', async () => {
    await fc.assert(
      fc.property(fc.jsonValue(), (value) => {
        for (const input of [value, { type: 'move', path: value }]) {
          const checked = checkers.validate(state, input, { actor: 'white' });
          if (checked.ok && checked.value.type === 'move')
            expect(legalActions(state)).toContainEqual(checked.value);
        }
      }),
      { numRuns: 500 },
    );
  });

  it('rejects strangers, wrong turns, facts and forged events', () => {
    const action = { type: 'move', path: good } as const;
    expect(checkers.validate(state, action, { actor: 'eve' }).ok).toBe(false);
    expect(checkers.validate(state, action, { actor: 'black' })).toEqual({
      ok: false,
      code: 'not-your-turn',
    });
    expect(checkers.decide(state, action, { actor: 'white' }, 1).ok).toBe(
      false,
    );
    expect(() => checkers.reduce(state, { seat: 1, action }, 0)).toThrow();
    expect(() => checkers.create({ players: ['a', 'a'] }, null)).toThrow();
    expect(() => checkers.create(config, 1)).toThrow();
  });
});
