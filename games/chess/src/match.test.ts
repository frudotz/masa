import { canonical, canonicalBytes, parseCanonical } from '@masa/game-engine';
import { gameConformance } from '@masa/test-fixtures';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { players, square } from './board.test-helper';
import { chess, legalActions } from './game';
import { inCheck } from './position';

const config = { players };
const e4 = { type: 'move', from: square('e2'), to: square('e4') } as const;

describe('matches', () => {
  it('passes conformance', () => {
    const at = (names: string) => {
      const [from, to] = names.split(' ').map(square);
      return { type: 'move', from, to };
    };
    const steps = [
      ['white', at('f2 f3')],
      ['black', at('e7 e5')],
      ['black', { type: 'offer-draw' }],
      ['white', at('g2 g4')],
      ['black', at('d8 h4')],
    ] as const;
    gameConformance(chess, {
      config,
      initializationFacts: null,
      players,
      steps: steps.map(([actor, action], index) => ({
        actor,
        action,
        facts: null,
        at: index,
      })),
    });
  });

  it('random matches end, keep piece counts and round-trip', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 0, max: 0x7fffffff }), (seed) => {
        let random = seed;
        let state = chess.create(config, null);
        let view = chess.project(state, { kind: 'spectator' });
        let plies = 0;
        while (!state.end) {
          // 75-move rule: at most 150 plies between captures and pawn moves.
          expect(++plies).toBeLessThan(20_000);
          const actions = legalActions(state).filter(
            (action) => action.type === 'move',
          );
          expect(actions.length).toBeGreaterThan(0);
          random = (Math.imul(random, 1103515245) + 12345) >>> 1;
          const action = actions[(random >>> 8) % actions.length]!;
          const actor = players[state.turn];
          const checked = chess.validate(state, action, { actor });
          if (!checked.ok) throw new Error(checked.code);
          const event = chess.decide(state, checked.value, { actor }, null);
          if (!event.ok) throw new Error(event.code);
          const next = chess.reduce(state, event.value, plies);
          view = chess.reduceView(view, event.value, plies);

          const before = state.board.replaceAll('.', '');
          const after = next.board.replaceAll('.', '');
          expect([0, 1]).toContain(before.length - after.length);
          expect(after.match(/K/g)).toHaveLength(1);
          expect(after.match(/k/g)).toHaveLength(1);
          expect(inCheck(next, state.turn)).toBe(false);
          expect(next.history.length).toBeLessThanOrEqual(151);

          const bytes = canonicalBytes(next);
          expect(canonical(parseCanonical(bytes))).toBe(canonical(next));
          expect(canonical(view)).toBe(
            canonical(chess.project(next, { kind: 'spectator' })),
          );
          state = next;
        }
        expect(chess.result(state)!.winners.length).toBeGreaterThan(0);
      }),
      { numRuns: 25, seed: 20261228 },
    );
  }, 30_000);
});

describe('hostile input', () => {
  const state = chess.create(config, null);
  const { from, to } = e4;
  const hostile: unknown[] = [
    null,
    1,
    'resign',
    [],
    {},
    { type: 'nope' },
    { type: 'resign', extra: 1 },
    { type: 'move' },
    { type: 'move', from, to: String(to) },
    { type: 'move', from, to: to + 0.5 },
    { type: 'move', from, to, promotion: 'q' },
    { type: 'move', from, to, promotion: undefined },
    { type: 'move', from, to, seat: 0 },
    { type: 'move', from: [from], to },
    { type: 'move', from: -1, to: 64 },
    { type: 'claim-draw' },
    { type: 'claim-draw', move: null },
    { type: 'claim-draw', move: e4 },
    { type: 'claim-draw', move: { from, to }, extra: 1 },
    { type: 'accept-draw' },
    JSON.parse('{"__proto__":{"type":"resign"}}'),
    Object.create({ type: 'resign' }),
  ];

  it.each(hostile.map((input, i) => [i, input]))('rejects #%i', (_, input) => {
    expect(chess.validate(state, input, { actor: 'white' }).ok).toBe(false);
  });

  it('never accepts or throws on arbitrary JSON', async () => {
    const number = fc.oneof(fc.integer({ min: -2, max: 70 }), fc.jsonValue());
    const shaped = fc.record(
      {
        type: fc.constantFrom('move', 'claim-draw'),
        from: number,
        to: number,
        promotion: fc.jsonValue(),
        move: fc.jsonValue(),
      },
      { requiredKeys: ['type'] },
    );
    await fc.assert(
      fc.property(fc.oneof(fc.jsonValue(), shaped), (input) => {
        const checked = chess.validate(state, input, { actor: 'white' });
        if (checked.ok && checked.value.type === 'move')
          expect(legalActions(state)).toContainEqual(checked.value);
      }),
      { numRuns: 500 },
    );
  });

  it('rejects strangers, wrong turns, facts and forged events', () => {
    expect(chess.validate(state, e4, { actor: 'eve' }).ok).toBe(false);
    expect(chess.validate(state, e4, { actor: 'black' })).toEqual({
      ok: false,
      code: 'not-your-turn',
    });
    expect(chess.decide(state, e4, { actor: 'white' }, 1).ok).toBe(false);
    expect(() => chess.reduce(state, { seat: 1, action: e4 }, 0)).toThrow();
    expect(() => chess.create({ players: ['a'] }, null)).toThrow();
    expect(() => chess.create(config, 1)).toThrow();
  });
});
