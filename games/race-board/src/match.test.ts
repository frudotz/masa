import {
  Authority,
  canonical,
  canonicalBytes,
  ENGINE_VERSION,
  parseCanonical,
} from '@masa/game-engine';
import type { AuthorityEntry } from '@masa/game-engine';
import { gameConformance } from '@masa/test-fixtures';
import * as fc from 'fast-check';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { cornerOf, pawnCount, pointOf, trackLength } from './board';
import { act, generator, names, position } from './board.test-helper';
import { chooseAction } from './bot';
import { legalActions, raceBoard, roundLimit } from './game';
import type { RaceOptions } from './options';
import type { RaceAction, RaceEvent, RaceFacts, RaceState } from './game';

const sha256 = async (bytes: Uint8Array) =>
  new Uint8Array(createHash('sha256').update(bytes).digest());
const spectator = { kind: 'spectator' } as const;
const viewOf = (state: RaceState) => raceBoard.project(state, spectator);
const begin = (seats: number, options?: RaceOptions) =>
  raceBoard.create(
    { players: names.slice(0, seats), ...(options && { options }) },
    null,
  );

/** Eight entries per turn (two misses, then three rolls with a move), two more per rival pawn where a hit brings a roll, one resignation per seat, and removals down to two members. */
const entryLimit = (seats: number, options?: RaceOptions) =>
  (8 + (options?.hit === 'again' ? 2 * pawnCount * (seats - 1) : 0)) *
    seats *
    roundLimit +
  (seats - 1) +
  Math.max(0, seats - 2);

function checkPosition(state: RaceState): void {
  state.pawns.forEach((pawns, seat) =>
    expect(pawns).toHaveLength(
      state.status[seat] === 'playing' ? pawnCount : 0,
    ),
  );
  const drawn = new Map<string, { seat: number; count: number }>();
  state.pawns.forEach((pawns, seat) => {
    pawns.forEach((progress, place) => {
      const cell = pointOf(
        cornerOf(seat, state.players.length),
        progress,
        place,
      ).join();
      const prior = drawn.get(cell);
      if (prior) {
        expect(prior).toEqual({ seat, count: 1 });
        expect(state.options?.block).toBe('yes');
        expect(progress).toBeGreaterThan(0);
        expect(progress).toBeLessThanOrEqual(trackLength);
      }
      drawn.set(cell, { seat, count: (prior?.count ?? 0) + 1 });
    });
  });
}

function step(state: RaceState, seat: number, action: RaceAction, die: number) {
  const facts: RaceFacts =
    action.type === 'roll'
      ? die
      : action.type === 'remove-seat'
        ? { removed: action.seat }
        : null;
  return act(state, seat, action, facts);
}

describe('matches', () => {
  it('passes conformance', () => {
    const steps: [number, object, RaceFacts][] = [
      [0, { type: 'roll' }, 5],
      [0, { type: 'roll' }, 6],
      [0, { type: 'move', from: 0 }, null],
      [0, { type: 'roll' }, 4],
      [0, { type: 'move', from: 1 }, null],
      [1, { type: 'roll' }, 6],
      [1, { type: 'move', from: 0 }, null],
      [0, { type: 'remove-seat', seat: 2 }, { removed: 2 }],
      [1, { type: 'resign' }, null],
    ];
    gameConformance(raceBoard, {
      config: { players: names.slice(0, 3) },
      initializationFacts: null,
      players: names.slice(0, 3),
      steps: steps.map(([seat, action, facts], at) => ({
        actor: names[seat]!,
        action,
        facts,
        at,
      })),
    });
  });

  it.each([2, 3, 4])(
    'bots finish a match of %i and its replay has the same digest',
    async (seats) => {
      const random = generator(seats);
      const players = names.slice(0, seats);
      const genesis = {
        matchId: 'race',
        players,
        epoch: 0,
        at: 0,
        config: { players },
        facts: null,
      };
      const live = await Authority.create(raceBoard, sha256, genesis);
      const beginning = await live.checkpoint();
      const entries: AuthorityEntry<RaceEvent>[] = [];
      while (!live.result()) {
        const { view } = await live.snapshot(spectator);
        const actor = players[view.turn]!;
        const { epoch, revision } = live.position;
        const prepared = await live.prepare(
          actor,
          {
            version: ENGINE_VERSION,
            matchId: 'race',
            epoch,
            expectedRevision: revision,
            actionId: revision + 1,
            action: chooseAction(view, actor),
          },
          () => ({
            at: revision,
            facts: view.rolled === null ? random(6) + 1 : null,
          }),
        );
        if (!prepared.ok || prepared.value.duplicate)
          throw new Error('Refused');
        entries.push(prepared.value.entry);
        await live.applyCertified(prepared.value.entry);
      }
      const played = await live.checkpoint();
      const replayed = await Authority.resume(
        raceBoard,
        sha256,
        beginning,
        entries,
      );
      expect((await replayed.checkpoint()).checkpointHash).toBe(
        played.checkpointHash,
      );
      expect(played.state.end!.reason).toBe('finished');
      expect(entries.length).toBeLessThanOrEqual(entryLimit(seats));
    },
  );

  it('any mix of moves, resignations and removals keeps the rules and ends', async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 4 }),
        fc.integer({ min: 0, max: 0x7fffffff }),
        fc.boolean(),
        fc.option(
          fc.record({
            tries: fc.constantFrom(1, 3),
            hit: fc.constantFrom('pass', 'again'),
            block: fc.constantFrom('no', 'yes'),
          }) as fc.Arbitrary<RaceOptions>,
          { nil: undefined },
        ),
        (seats, seed, quitters, options) => {
          const random = generator(seed);
          let state = begin(seats, options);
          let view = viewOf(state);
          let entries = 0;
          while (!state.end) {
            expect(++entries).toBeLessThanOrEqual(entryLimit(seats, options));
            let seat = state.turn;
            const listed = legalActions(state);
            let action = listed[random(listed.length)]!;
            if (quitters && random(40) === 0) {
              const other = random(seats);
              const quit: RaceAction =
                random(2) === 0
                  ? { type: 'resign' }
                  : { type: 'remove-seat', seat: random(seats) };
              const actor = names[other]!;
              if (raceBoard.validate(state, quit, { actor }).ok)
                [seat, action] = [other, quit];
            }
            const die = random(6) + 1;
            const next = step(state, seat, action, die);
            checkPosition(next);
            expect(canonical(parseCanonical(canonicalBytes(next)))).toBe(
              canonical(next),
            );
            const rolled = action.type === 'roll' ? die : null;
            view = raceBoard.reduceView(view, { seat, action, rolled }, 0);
            expect(canonical(view)).toBe(canonical(viewOf(next)));
            state = next;
          }
          expect(raceBoard.result(state)!.winners.length).toBeGreaterThan(0);
        },
      ),
      { numRuns: 80, seed: 20261228 },
    );
  });

  it('never runs past the round limit', () => {
    let state = begin(2);
    let entries = 0;
    while (!state.end) {
      entries++;
      state = step(state, state.turn, { type: 'roll' }, 1);
    }
    expect(state.end).toEqual({ reason: 'round-limit', winners: [0, 1] });
    expect(state.round).toBe(roundLimit);
    expect(entries).toBe(3 * 2 * roundLimit);
  });

  it('a turn has at most eight entries', () => {
    let state = begin(2);
    const dice = [1, 1, 6, 6, 5];
    let entries = 0;
    for (const die of dice) {
      state = step(state, 0, { type: 'roll' }, die);
      entries++;
      if (state.rolled === null) continue;
      state = step(state, 0, legalActions(state).at(-1)!, die);
      entries++;
    }
    expect([entries, state.turn]).toEqual([8, 1]);
  });
});

describe('bot', () => {
  it('rolls, waits, and always picks a legal action', () => {
    const view = viewOf(begin(2));
    expect(chooseAction(view, 'ada')).toEqual({ type: 'roll' });
    expect(chooseAction(view, 'bora')).toBeNull();
    expect(chooseAction(view, 'eve')).toBeNull();
    const ended = act(begin(2), 0, { type: 'resign' });
    expect(chooseAction(viewOf(ended), 'bora')).toBeNull();
  });

  it('takes the winning step and prefers a hit over a plain step', () => {
    const last = position(
      [
        [40, 42, 43, 44],
        [0, 0, 0, 0],
      ],
      { rolled: 1 },
    );
    expect(chooseAction(viewOf(last), 'ada')).toEqual({
      type: 'move',
      from: 40,
    });
    const hit = position(
      [
        [0, 0, 10, 22],
        [0, 0, 0, 5],
      ],
      { rolled: 3 },
    );
    expect(chooseAction(viewOf(hit), 'ada')).toEqual({
      type: 'move',
      from: 22,
    });
  });

  it('beats random play', () => {
    const matches = 200;
    let won = 0;
    for (let seed = 1; seed <= matches; seed++) {
      const random = generator(seed);
      const botSeat = seed % 2;
      let state = begin(2);
      while (!state.end) {
        const listed = legalActions(state);
        const action =
          state.turn === botSeat
            ? chooseAction(viewOf(state), names[botSeat]!)!
            : listed[random(listed.length)]!;
        state = step(state, state.turn, action, random(6) + 1);
      }
      const { winners } = state.end;
      if (winners.includes(botSeat)) won += 1 / winners.length;
    }
    expect(won / matches).toBeGreaterThan(0.65);
  });
});

describe('hostile input', () => {
  const fresh = begin(3);
  const state = step(fresh, 0, { type: 'roll' }, 6);
  const good = { type: 'move', from: 0 };
  const hostile: unknown[] = [
    null,
    1,
    'roll',
    [],
    {},
    { type: 'nope' },
    { type: 'roll' },
    { type: 'roll', die: 6 },
    { type: 'resign', extra: 1 },
    { type: 'move' },
    { ...good, from: 1 },
    { ...good, from: 44 },
    { ...good, from: -1 },
    { ...good, from: '0' },
    { ...good, from: [0] },
    { ...good, from: 1e9 },
    { ...good, to: 6 },
    { ...good, die: 6 },
    { type: 'remove-seat' },
    { type: 'remove-seat', seat: 0 },
    { type: 'remove-seat', seat: 3 },
    { type: 'remove-seat', seat: '1' },
    { type: 'remove-seat', seat: 0.5 },
    { type: 'remove-seat', seat: -1 },
    JSON.parse('{"__proto__":{"type":"resign"}}'),
    Object.create({ type: 'resign' }),
  ];

  it('accepts the move the hostile ones are built from', () => {
    expect(raceBoard.validate(state, good, { actor: 'ada' }).ok).toBe(true);
  });

  it.each(hostile.map((input, i) => [i, input]))('rejects #%i', (_, input) => {
    expect(raceBoard.validate(state, input, { actor: 'ada' }).ok).toBe(false);
  });

  it('never accepts or throws on arbitrary JSON', async () => {
    await fc.assert(
      fc.property(fc.jsonValue(), (value) => {
        for (const input of [value, { ...good, from: value }]) {
          const checked = raceBoard.validate(state, input, { actor: 'ada' });
          if (checked.ok && checked.value.type === 'move')
            expect(legalActions(state)).toContainEqual(checked.value);
        }
      }),
      { numRuns: 500 },
    );
  });

  it('rejects strangers, wrong turns, moves before the roll and late actions', () => {
    const code = (target: RaceState, input: unknown, actor: string) => {
      const checked = raceBoard.validate(target, input, { actor });
      return checked.ok ? 'ok' : checked.code;
    };
    expect(code(state, good, 'eve')).toBe('invalid-action');
    expect(code(state, good, 'bora')).toBe('not-your-turn');
    expect(code(fresh, { type: 'roll' }, 'bora')).toBe('not-your-turn');
    expect(code(fresh, good, 'ada')).toBe('illegal-action');
    const ended = act(begin(2), 0, { type: 'resign' });
    expect(code(ended, { type: 'roll' }, 'bora')).toBe('match-ended');
  });

  it('takes dice from the authority only', () => {
    const decide = (action: RaceAction, facts: unknown) =>
      raceBoard.decide(fresh, action, { actor: 'ada' }, facts).ok;
    for (const facts of [null, 0, 7, 1.5, '3', [3], { die: 3 }])
      expect(decide({ type: 'roll' }, facts)).toBe(false);
    expect(decide({ type: 'roll' }, 6)).toBe(true);
    expect(decide({ type: 'resign' }, 6)).toBe(false);
  });

  it('refuses forged events and bad rosters', () => {
    const forged: RaceEvent[] = [
      { seat: 1, action: { type: 'roll' }, rolled: 3 },
      { seat: 0, action: { type: 'roll' }, rolled: 7 },
      { seat: 0, action: { type: 'roll' }, rolled: null },
      { seat: 0, action: { type: 'resign' }, rolled: 3 },
      { seat: 9, action: { type: 'resign' }, rolled: null },
    ];
    for (const event of forged)
      expect(() => raceBoard.reduce(fresh, event, 0)).toThrow();
    for (const players of [['a'], ['a', 'a'], ['a', ''], [...names, 'eve']])
      expect(() => raceBoard.create({ players }, null)).toThrow();
    expect(() => raceBoard.create({ players: names }, 1 as never)).toThrow();
  });
});
