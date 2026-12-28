import * as fc from 'fast-check';
import { expect, test } from 'vitest';
import {
  Authority,
  canonical,
  canonicalBytes,
  parseCanonical,
  replayView,
} from '@masa/game-engine';
import type { Checkpoint } from '@masa/game-engine';
import { cardIds, gameConformance, toyDraw, toyRace } from './index';
import type { DrawState } from './index';
import {
  drawTrace,
  newDraw,
  newRace,
  request,
  roster,
  settings,
  sha256,
  spectator,
} from './test-support.test-helper';

const playersArb = fc.integer({ min: 2, max: 6 }).map(roster);
const deckArb = fc.shuffledSubarray([...cardIds], {
  minLength: cardIds.length,
  maxLength: cardIds.length,
});
const script = fc.tuple(
  playersArb,
  deckArb,
  fc.array(fc.nat(31), { minLength: 3, maxLength: 24 }),
);
const noFacts = () => {
  throw new Error('Rejected requests must not consume facts');
};

test('R-05.1 illegal moves preserve the checkpoint', async () => {
  await fc.assert(
    fc.asyncProperty(script, async ([players, deck, preferences]) => {
      const { engine } = await drawTrace(players, deck, preferences);
      const before = await engine.checkpoint();
      const { state } = before;
      const card = cardIds.find(
        (id) => !state.hands[state.turn]!.includes(id),
      )!;
      const result = await engine.prepare(
        players[state.turn]!,
        request(before.head, 100, { type: 'play', card }),
        noFacts,
      );
      expect(result).toEqual({ ok: false, code: 'illegal-action' });
      expect(await engine.checkpoint()).toEqual(before);
    }),
    settings,
  );
});

test('R-05.2/J5 retry, stale sequence, actor scope and conflicting content', async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.integer({ min: 1, max: 10_000 }),
      fc.integer({ min: 1, max: 4 }),
      async (first, count) => {
        let engine = await newRace();
        const initial = request(engine.position, first, { type: 'roll' });
        const facts = () => ({ at: engine.position.revision + 1, facts: 1 });
        for (let index = 0; index < count * 2; index++) {
          const id = first + Math.floor(index / 2);
          const next = await engine.prepare(
            'seat-' + (index % 2),
            request(engine.position, id, { type: 'roll' }),
            facts,
          );
          if (!next.ok || next.value.duplicate)
            throw new Error('New roll must prepare');
          await engine.applyCertified(next.value.entry);
        }
        await engine.openEpoch(2);
        const checkpoint = await engine.checkpoint();
        engine = await Authority.resume(toyRace, sha256, checkpoint);
        expect(checkpoint.watermarks).toHaveLength(2);
        expect(await engine.prepare('seat-0', initial, noFacts)).toEqual({
          ok: false,
          code: 'epoch',
        });
        expect(
          await engine.prepare(
            'seat-0',
            {
              ...initial,
              epoch: 2,
              expectedRevision: engine.position.revision,
            },
            noFacts,
          ),
        ).toMatchObject(
          count === 1
            ? { ok: true, value: { duplicate: true } }
            : { ok: false, code: 'expired-action-id' },
        );
        expect(
          await engine.prepare(
            'seat-0',
            request(engine.position, first + count - 1, { type: 'other' }),
            noFacts,
          ),
        ).toEqual({ ok: false, code: 'action-id-conflict' });
        expect(await engine.checkpoint()).toEqual(checkpoint);
      },
    ),
    settings,
  );
});

test('R-05.3 deterministic replay from genesis', async () => {
  await fc.assert(
    fc.asyncProperty(script, async ([players, deck, preferences]) => {
      const { initial, engine, entries } = await drawTrace(
        players,
        deck,
        preferences,
      );
      const restored = await Authority.resume(
        toyDraw,
        sha256,
        initial,
        entries,
      );
      expect(canonical(await restored.checkpoint())).toBe(
        canonical(await engine.checkpoint()),
      );
    }),
    settings,
  );
});

test('R-05.4 recovery from a canonical checkpoint and certified tail', async () => {
  await fc.assert(
    fc.asyncProperty(
      script,
      fc.nat(),
      async ([players, deck, preferences], n) => {
        const { initial, engine, entries } = await drawTrace(
          players,
          deck,
          preferences,
        );
        const split = n % (entries.length + 1);
        const prefix = await Authority.resume(
          toyDraw,
          sha256,
          initial,
          entries.slice(0, split),
        );
        const saved = parseCanonical(
          canonicalBytes(await prefix.checkpoint()),
        ) as Checkpoint<DrawState>;
        const resumed = await Authority.resume(
          toyDraw,
          sha256,
          saved,
          entries.slice(split),
        );
        expect(await resumed.checkpoint()).toEqual(await engine.checkpoint());
      },
    ),
    settings,
  );
});

test('R-05.5 exact card inventory at every revision', async () => {
  await fc.assert(
    fc.asyncProperty(script, async ([players, deck, preferences]) => {
      const { initial, entries } = await drawTrace(players, deck, preferences);
      let state = initial.state;
      for (const { event, head } of entries) {
        state = toyDraw.reduce(state, event, head.at);
        const inventory = [
          ...state.pile,
          ...state.discard,
          ...state.hands.flat(),
        ];
        expect(inventory.toSorted((a, b) => a - b)).toEqual(cardIds);
        expect(new Set(inventory).size).toBe(cardIds.length);
      }
    }),
    settings,
  );
});

test('R-05.6 stale and future envelopes never write', async () => {
  await fc.assert(
    fc.asyncProperty(
      playersArb,
      fc.integer({ min: 1, max: 5_000 }),
      async (players, delta) => {
        const engine = await newDraw(players);
        await engine.openEpoch(2);
        const before = await engine.checkpoint();
        const valid = request(before.head, delta, { type: 'draw' });
        const actor = players[0]!;
        expect(
          await engine.prepare(actor, { ...valid, epoch: 1 }, noFacts),
        ).toMatchObject({ code: 'epoch' });
        expect(
          await engine.prepare(
            actor,
            { ...valid, matchId: 'different' },
            noFacts,
          ),
        ).toMatchObject({ code: 'match' });
        expect(
          await engine.prepare(
            actor,
            { ...valid, expectedRevision: delta },
            noFacts,
          ),
        ).toMatchObject({ code: 'revision' });
        expect(
          await engine.prepare(
            actor,
            { ...valid, expectedRevision: -delta },
            noFacts,
          ),
        ).toMatchObject({ code: 'revision' });
        expect(await engine.checkpoint()).toEqual(before);
      },
    ),
    settings,
  );
});

test('authors can run conformance against full and projected traces', async () => {
  const players = roster(2);
  gameConformance(toyRace, {
    config: { players },
    initializationFacts: null,
    players,
    steps: [{ actor: players[0]!, action: { type: 'roll' }, facts: 6, at: 1 }],
  });
  gameConformance(toyDraw, {
    config: { players },
    initializationFacts: cardIds,
    players,
    steps: players.map((actor, at) => ({
      actor,
      action: { type: 'draw' },
      facts: null,
      at,
    })),
  });
  const engine = await newRace();
  const before = await engine.checkpoint();
  const initial = await engine.snapshot(spectator);
  const first = await engine.prepare(
    players[0]!,
    request(engine.position, 1, { type: 'roll' }),
    () => ({ at: 1, facts: 6 }),
  );
  if (!first.ok || first.value.duplicate)
    throw new Error('Expected staged entry');
  const next = first.value;
  expect(engine.position.revision).toBe(0);
  const applied = await Promise.allSettled([
    engine.applyCertified(next.entry),
    engine.applyCertified(next.entry),
  ]);
  expect(
    applied.filter((attempt) => attempt.status === 'fulfilled'),
  ).toHaveLength(1);
  const projected = await next.forViewer(spectator);
  expect(
    await replayView(toyRace, sha256, spectator, initial, [projected]),
  ).toEqual(await engine.snapshot(spectator));
  await expect(
    Authority.resume(toyRace, sha256, before, [
      {
        ...next.entry,
        receipt: { ...next.entry.receipt, actionId: 7 },
      },
    ]),
  ).rejects.toThrow('Invalid engine entry chain');
  await expect(
    Authority.resume(toyRace, sha256, {
      ...before,
      entryHash: projected.viewHash,
    }),
  ).rejects.toThrow('Invalid engine checkpoint');
});
