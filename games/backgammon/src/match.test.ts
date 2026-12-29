import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import {
  Authority,
  canonical,
  canonicalBytes,
  ENGINE_VERSION,
  parseCanonical,
} from '@masa/game-engine';
import type { AuthorityEntry } from '@masa/game-engine';
import { gameConformance } from '@masa/test-fixtures';
import { expect, it } from 'vitest';
import {
  act,
  begin,
  fixture,
  key,
  players,
  randomSource,
  spectator,
} from './board.test-helper';
import { chooseAction } from './bot';
import { backgammon, legalActions } from './game';
import { nextSteps } from './moves';
import type { Step } from './moves';
import type {
  BackgammonAction,
  BackgammonEvent,
  BackgammonFacts,
  BackgammonState,
} from './game';

const sha256 = async (bytes: Uint8Array) =>
  new Uint8Array(createHash('sha256').update(bytes).digest());

function rollFacts(
  state: BackgammonState,
  random: ReturnType<typeof randomSource>,
): BackgammonFacts {
  if (state.rolled) return null;
  const die = random(6) + 1;
  return state.opening[1] === null ? die : [die, random(6) + 1];
}

/** Independent brute force using individual checkers on a mover-relative board.
 * Collect every prefix, then filter by dice usage before deduplicating results.
 */
function brute(state: BackgammonState) {
  const reflect = (point: number) => (state.turn === 0 ? point : 25 - point);
  const mover = state.turn;
  const opponent = mover === 0 ? 1 : 0;
  const own = [
    ...Array<number>(state.bar[mover]).fill(25),
    ...Array<number>(state.off[mover]).fill(0),
  ];
  const rival = [
    ...Array<number>(state.bar[opponent]).fill(0),
    ...Array<number>(state.off[opponent]).fill(25),
  ];
  state.board.forEach((count, index) => {
    const target = Math.sign(count) === (mover === 0 ? 1 : -1) ? own : rival;
    for (let i = 0; i < Math.abs(count); i++) target.push(reflect(index + 1));
  });
  const [a, b] = state.rolled!;
  let bestCount = 0;
  let bestSingle = 0;
  const ends = new Map<string, Set<string>>();
  /** Every order that bears off the last checker, however few dice it takes. */
  const wins = new Set<string>();
  function walk(
    us: number[],
    them: number[],
    dice: number[],
    path: string[],
    first: number,
  ): void {
    if (path.length > 0 && us.every((point) => point === 0))
      wins.add(path.join('/'));
    if (
      path.length >= bestCount &&
      (path.length !== 1 || first >= bestSingle)
    ) {
      if (path.length > bestCount || (path.length === 1 && first > bestSingle))
        ends.clear();
      bestCount = path.length;
      if (path.length === 1) bestSingle = first;
      const absolute = (pips: number[], reversed: boolean) =>
        pips.map((point) =>
          reversed && (point === 0 || point === 25)
            ? 25 - point
            : point === 0 || point === 25
              ? point
              : reflect(point),
        );
      const mine = absolute(us, false);
      const theirs = absolute(them, true);
      const ending = key(
        fixture(
          ...(mover === 0
            ? ([mine, theirs] as const)
            : ([theirs, mine] as const)),
          null,
        ),
      );
      const paths = ends.get(ending) ?? new Set<string>();
      paths.add(path.join('/'));
      ends.set(ending, paths);
    }
    for (const die of new Set(dice)) {
      const remaining = [...dice];
      remaining.splice(remaining.indexOf(die), 1);
      const sources = new Set(us);
      for (const source of sources) {
        if (source === 0 || (sources.has(25) && source !== 25)) continue;
        const target = Math.max(0, source - die);
        const enemies =
          target === 0 ? [] : them.filter((point) => point === target);
        if (enemies.length > 1) continue;
        if (
          target === 0 &&
          (us.some((point) => point > 6) ||
            (die > source && us.some((point) => point > source)))
        )
          continue;
        const next = us.slice();
        next[us.indexOf(source)] = target;
        const foes = them.slice();
        if (enemies.length === 1) foes[them.indexOf(target)] = 0;
        const from = source === 25 ? 'bar' : reflect(source);
        const to = target === 0 ? 'off' : reflect(target);
        walk(
          next,
          foes,
          remaining,
          [...path, `${from}:${to}:${die}`],
          path.length === 0 ? die : first,
        );
      }
    }
  }
  walk(own, rival, a === b ? [a, a, a, a] : [a, b], [], 0);
  if (!bestCount) ends.clear();
  return { ends, wins, bestCount, bestSingle };
}

function compare(state: BackgammonState) {
  const oracle = brute(state);
  const next = new Map<string, string>();
  for (const action of legalActions(state)) {
    if (action.type !== 'move') throw new Error('Expected a playing position');
    expect(action.steps).toHaveLength(oracle.bestCount);
    if (oracle.bestCount === 1)
      expect(action.steps[0]!.die).toBe(oracle.bestSingle);
    // Exercise the boundary here once per position. Replay all listed actions through reduce.
    const end = key(
      backgammon.reduce(state, { seat: state.turn, action, rolled: null }, 0),
    );
    const path = action.steps
      .map(({ from, to, die }) => `${from}:${to}:${die}`)
      .join('/');
    expect(oracle.ends.get(end)?.has(path)).toBe(true);
    expect(next.has(end)).toBe(false);
    next.set(end, path);
  }
  expect([...next.keys()].sort()).toEqual([...oracle.ends.keys()].sort());
}

/** Plays every offered step, one after the other, to the end of the turn. */
function walkTurns(state: BackgammonState, offered = new Set<string>()) {
  function walk(steps: readonly Step[]): void {
    const options = nextSteps(state, state.turn, state.rolled!, steps);
    if (options.length > 0) {
      for (const step of options) walk([...steps, step]);
      return;
    }
    if (steps.length === 0) return;
    // Whatever is offered ends in a turn that the module accepts.
    const action = { type: 'move', steps } as const;
    const actor = { actor: players[state.turn] };
    expect(backgammon.validate(state, action, actor).ok).toBe(true);
    offered.add(steps.map((s) => `${s.from}:${s.to}:${s.die}`).join('/'));
  }
  walk([]);
  return offered;
}

it('agrees with a separate exhaustive generator on both seats, all opening rolls and 250 seeded positions', () => {
  for (const turn of [0, 1] as const) {
    for (let a = 1; a <= 6; a++)
      for (let b = a; b <= 6; b++)
        compare({ ...begin(), turn, opening: [6, 1], rolled: [a, b] });
  }
  const random = randomSource(20261229);
  for (let sample = 0; sample < 250; sample++) {
    const turn = (sample % 2) as 0 | 1;
    const left: number[] = [];
    const right: number[] = [];
    const owners = Array.from({ length: 24 }, () => random(2));
    for (let checker = 0; checker < 15; checker++) {
      for (const seat of [0, 1] as const) {
        const group = seat === 0 ? left : right;
        const point =
          sample % 3 === 0 && seat === turn
            ? seat === 0
              ? 1 + random(6)
              : 19 + random(6)
            : random(26);
        if (point === 0 || point === 25 || owners[point - 1] === seat)
          group.push(point);
      }
    }
    const a = random(6) + 1;
    compare(
      fixture(left, right, [a, sample % 3 === 1 ? a : random(6) + 1], turn),
    );
  }
});

it('offers step by step exactly the turns of the separate generator', () => {
  const random = randomSource(4361);
  let turns = 0;
  let early = 0;
  const check = (state: BackgammonState) => {
    const { ends, wins } = brute(state);
    const orders = new Set([...[...ends.values()].flatMap((s) => [...s])]);
    for (const path of wins) {
      if (!orders.has(path)) early++;
      orders.add(path);
    }
    expect([...walkTurns(state)].sort()).toEqual([...orders].sort());
    turns += orders.size;
  };
  for (const turn of [0, 1] as const)
    for (let a = 1; a <= 6; a++)
      for (let b = a + 1; b <= 6; b++)
        check({ ...begin(), turn, opening: [6, 1], rolled: [a, b] });
  for (let sample = 0; sample < 600; sample++) {
    const turn = (sample % 2) as 0 | 1;
    // Few checkers, so that doubles have few orders and wins with fewer dice come up.
    const size = 1 + random(sample % 3 === 0 ? 3 : 5);
    const near = sample % 3 !== 1;
    const owners = Array.from({ length: 24 }, () => random(2));
    const groups = [0, 1].map((seat) =>
      Array.from({ length: seat === turn ? size : 6 }, () => {
        if (seat === turn && near)
          return seat === 0 ? 1 + random(6) : 19 + random(6);
        const point = 1 + random(25);
        return point === 25 || owners[point - 1] === seat ? point : 0;
      }).filter((point) => point > 0),
    );
    // The mover's home checkers win a contested point.
    const own = groups[turn]!;
    const rival = groups[1 - turn]!.filter((p) => p === 25 || !own.includes(p));
    if (own.length === 0) continue;
    const a = random(6) + 1;
    check(
      fixture(
        ...(turn === 0 ? ([own, rival] as const) : ([rival, own] as const)),
        [a, sample % 4 === 0 ? a : random(6) + 1],
        turn,
      ),
    );
  }
  expect(turns).toBeGreaterThan(3000);
  expect(early).toBeGreaterThan(20);
});

function conserved(state: BackgammonState) {
  const counts = [...state.off];
  expect(state.board).toHaveLength(24);
  for (const seat of [0, 1] as const) {
    expect(state.bar[seat]).toBeGreaterThanOrEqual(0);
    expect(state.off[seat]).toBeGreaterThanOrEqual(0);
    counts[seat]! += state.bar[seat];
  }
  for (const count of state.board) {
    expect(Number.isInteger(count)).toBe(true);
    counts[count < 0 ? 1 : 0]! += Math.abs(count);
  }
  expect(counts).toEqual([15, 15]);
}

it('finishes 80 seeded random games and preserves every checker, public view and replay', () => {
  for (let seed = 1; seed <= 80; seed++) {
    const dice = randomSource(20261229 + seed);
    const decisions = randomSource(95717 + seed);
    let state = begin();
    let view = backgammon.project(state, spectator);
    const events: BackgammonEvent[] = [];
    while (!state.end && events.length < 2000) {
      const legal = legalActions(state);
      const action = legal[decisions(legal.length)]!;
      const next = act(state, action, rollFacts(state, dice));
      state = next.state;
      events.push(
        parseCanonical(canonicalBytes(next.event)) as BackgammonEvent,
      );
      conserved(state);
      view = backgammon.reduceView(
        view,
        backgammon.projectEvent(next.event, spectator),
        0,
      );
      expect(view).toEqual({ ...state, kind: 'view' });
      expect(
        backgammon.project(state, { kind: 'player', playerId: players[0] }),
      ).toEqual(view);
      expect(
        backgammon.project(state, { kind: 'player', playerId: players[1] }),
      ).toEqual(view);
    }
    expect(state.end).not.toBeNull();
    expect(
      canonical(
        events.reduce(
          (previous, event) => backgammon.reduce(previous, event, 0),
          begin(),
        ),
      ),
    ).toBe(canonical(state));
  }
});

it('conforms to the SDK and replays certified entries to the identical checkpoint', async () => {
  const steps: [0 | 1, BackgammonAction, BackgammonFacts][] = [
    [0, { type: 'roll' }, 3],
    [1, { type: 'roll' }, 3],
    [0, { type: 'roll' }, 6],
    [1, { type: 'roll' }, 4],
    [0, { type: 'roll' }, [1, 2]],
    [
      0,
      {
        type: 'move',
        steps: [
          { from: 24, to: 23, die: 1 },
          { from: 23, to: 21, die: 2 },
        ],
      },
      null,
    ],
  ];
  const config = { players };
  gameConformance(backgammon, {
    config,
    initializationFacts: null,
    players,
    steps: steps.map(([seat, action, facts], at) => ({
      actor: players[seat],
      action,
      facts,
      at,
    })),
  });
  const live = await Authority.create(backgammon, sha256, {
    matchId: 'tavla',
    players,
    epoch: 0,
    at: 0,
    config,
    facts: null,
  });
  const checkpoint = await live.checkpoint();
  const entries: AuthorityEntry<BackgammonEvent>[] = [];
  for (const [seat, action, facts] of steps) {
    const { epoch, revision } = live.position;
    const prepared = await live.prepare(
      players[seat],
      {
        version: ENGINE_VERSION,
        matchId: 'tavla',
        epoch,
        expectedRevision: revision,
        actionId: revision + 1,
        action,
      },
      () => ({ at: revision, facts }),
    );
    if (!prepared.ok || prepared.value.duplicate) throw new Error('Refused');
    entries.push(prepared.value.entry);
    await live.applyCertified(prepared.value.entry);
  }
  const replay = await Authority.resume(
    backgammon,
    sha256,
    checkpoint,
    entries,
  );
  expect((await replay.checkpoint()).checkpointHash).toBe(
    (await live.checkpoint()).checkpointHash,
  );
});

it('the deterministic bot clearly beats random over 240 seeded games', () => {
  const matches = 240;
  let wins = 0;
  let decisions = 0;
  let peakMs = 0;
  expect(
    chooseAction(backgammon.project(begin(), spectator), players[1]),
  ).toBeNull();
  // Widely spread checkers with doubles stress the branching factor.
  for (let die = 1; die <= 6; die++) {
    const state = fixture(
      [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21],
      [1, 4, 22, 23],
      [die, die],
    );
    const view = backgammon.project(state, spectator);
    const start = performance.now();
    const action = chooseAction(view, players[0]);
    peakMs = Math.max(peakMs, performance.now() - start);
    decisions++;
    expect(legalActions(state)).toContainEqual(action);
  }
  for (let seed = 1; seed <= matches; seed++) {
    const dice = randomSource(20261229 + seed);
    const random = randomSource(19531 + seed);
    const botSeat = seed % 2;
    let state = begin();
    for (let depth = 0; !state.end && depth < 2000; depth++) {
      let action;
      if (state.turn === botSeat) {
        const view = backgammon.project(state, spectator);
        const start = performance.now();
        action = chooseAction(view, players[botSeat]!);
        peakMs = Math.max(peakMs, performance.now() - start);
        decisions++;
        expect(action).not.toBeNull();
      } else {
        const listed = legalActions(state);
        action = listed[random(listed.length)];
      }
      state = act(state, action!, rollFacts(state, dice)).state;
    }
    expect(state.end).not.toBeNull();
    if (state.end?.winner === botSeat) wins++;
  }
  console.info(
    `Tavla bot: ${wins}/${matches} wins, ${decisions} decisions, peak ${peakMs.toFixed(2)} ms`,
  );
  expect(wins / matches).toBeGreaterThan(0.65);
});
