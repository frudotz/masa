import {
  Authority,
  canonical,
  canonicalBytes,
  ENGINE_VERSION,
  parseCanonical,
} from '@masa/game-engine';
import type { AuthorityEntry } from '@masa/game-engine';
import { encodeWire, relayPayloadLimit } from '@masa/protocol';
import { gameConformance, gameSecrecy } from '@masa/test-fixtures';
import type { GameTrace } from '@masa/test-fixtures';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { chooseAction, chooseShot, placeFleet } from './bot';
import {
  act,
  begin,
  cell,
  cells,
  commitmentOf,
  east,
  eastCells,
  eastSwapped,
  generator,
  names,
  opaque,
  placed,
  player,
  salts,
  sha256,
  shoot,
  spectator,
  west,
} from './fleet.test-helper';
import { answerFrom, duty, entryLimit, fleet, matchOf, targets } from './game';
import type { FleetConfig, FleetEvent, FleetFacts, FleetState } from './game';
import { isLegalLayout, trueClaim, water } from './grid';
import type { Layout } from './grid';
import { opens, verifyMatch } from './verdict';

type Trace = GameTrace<FleetConfig, null>;
type Step = readonly [number, object, FleetFacts?];
const trace = (steps: readonly Step[]): Trace => ({
  config: { players: names },
  initializationFacts: null,
  players: names,
  steps: steps.map(([seat, action, facts = null], at) => ({
    actor: names[seat]!,
    action,
    facts,
    at,
  })),
});
const commit = (seat: number, layout: Layout, salt: string): Step => [
  seat,
  { type: 'commit', commitment: opaque },
  { layout, salt },
];
const seeds = fc.integer({ min: 0, max: 0x7fffffff });

describe('matches', () => {
  it('passes conformance', () => {
    gameConformance(
      fleet,
      trace([
        commit(1, east, salts[1]),
        [0, { type: 'commit', commitment: opaque }],
        [0, { type: 'fire', cell: cell('A1') }],
        [1, { type: 'answer', claim: 'hit' }],
        [1, { type: 'fire', cell: cell('A1') }],
        [0, { type: 'answer', claim: 'miss' }],
        [1, { type: 'resign' }],
        [1, { type: 'reveal', layout: east, salt: salts[1] }, true],
        [0, { type: 'withhold', seat: 0 }],
      ]),
    );
  });

  it('bots finish a match and its replay has the same digest', async () => {
    const random = generator(7);
    const live = await Authority.create(fleet, sha256, {
      matchId: 'fleet',
      players: names,
      epoch: 0,
      at: 0,
      config: { players: names },
      facts: null,
    });
    const beginning = await live.checkpoint();
    const secrets = salts.map((salt) => ({ layout: placeFleet(random), salt }));
    const entries: AuthorityEntry<FleetEvent>[] = [];
    while (!live.result()) {
      const { view: open } = await live.snapshot(spectator);
      const { phase, seats } = duty(matchOf(open));
      const seat = seats[0]!;
      const { view } = await live.snapshot(player(names[seat]!));
      const { layout, salt } = secrets[seat]!;
      const action =
        phase === 'placing'
          ? {
              type: 'commit',
              commitment: await commitmentOf(seat, layout, salt),
            }
          : chooseAction(view, names[seat]!);
      const { epoch, revision } = live.position;
      const prepared = await live.prepare(
        names[seat]!,
        {
          version: ENGINE_VERSION,
          matchId: 'fleet',
          epoch,
          expectedRevision: revision,
          actionId: revision + 1,
          action,
        },
        () => ({
          at: revision,
          facts:
            phase === 'placing'
              ? secrets[seat]!
              : phase === 'opening'
                ? true
                : null,
        }),
      );
      if (!prepared.ok || prepared.value.duplicate) throw new Error('Refused');
      entries.push(prepared.value.entry);
      await live.applyCertified(prepared.value.entry);
    }
    const played = await live.checkpoint();
    const replayed = await Authority.resume(fleet, sha256, beginning, entries);
    expect((await replayed.checkpoint()).checkpointHash).toBe(
      played.checkpointHash,
    );
    expect(played.state.verdict!.status).toBe('confirmed');
    expect(await verifyMatch(commitmentOf, played.state)).toEqual(
      played.state.verdict,
    );
    expect(entries.length).toBeLessThanOrEqual(entryLimit);
  });

  it('random play with lies and resignations ends, and only liars are blamed', async () => {
    await fc.assert(
      fc.property(
        seeds,
        fc.boolean(),
        fc.boolean(),
        fc.constantFrom(undefined, 'pass', 'again'),
        (seed, lies, quits, hit) => {
          const random = generator(seed);
          const layouts = [placeFleet(random), placeFleet(random)];
          const viewers = [spectator, ...names.map(player)];
          let state = begin(hit && { hit });
          let views = viewers.map((viewer) => fleet.project(state, viewer));
          const liars = new Set<number>();
          let entries = 0;
          while (!state.verdict) {
            expect(++entries).toBeLessThanOrEqual(entryLimit);
            const { phase, seats } = duty(state);
            let seat = seats[random(seats.length)]!;
            let action: object;
            if (phase === 'placing')
              action = { type: 'commit', commitment: opaque };
            else if (phase === 'opening')
              action = {
                type: 'reveal',
                layout: layouts[seat],
                salt: salts[seat],
              };
            else if (quits && random(150) === 0) {
              seat = random(2);
              action = { type: 'resign' };
            } else if (phase === 'fire') {
              const open = targets(state, seat);
              action = { type: 'fire', cell: open[random(open.length)]! };
            } else {
              const truth = answerFrom(state, layouts[seat]!)!;
              const claim =
                lies && random(50) === 0
                  ? (['miss', 'hit', 'sunk'] as const)[random(3)]!
                  : truth;
              if (claim !== truth) liars.add(seat);
              action = { type: 'answer', claim };
            }
            const context = { actor: names[seat]! };
            const checked = fleet.validate(state, action, context);
            if (!checked.ok) throw new Error(checked.code);
            const event = fleet.decide(
              state,
              checked.value,
              context,
              phase === 'opening' ? true : null,
            );
            if (!event.ok) throw new Error(event.code);
            state = fleet.reduce(state, event.value, 0);
            views = views.map((view, index) =>
              fleet.reduceView(
                view,
                fleet.projectEvent(event.value, viewers[index]!),
                0,
              ),
            );
          }
          views.forEach((view, index) =>
            expect(canonical(view)).toBe(
              canonical(fleet.project(state, viewers[index]!)),
            ),
          );
          expect(canonical(parseCanonical(canonicalBytes(state)))).toBe(
            canonical(state),
          );
          const { faults, winners, status } = state.verdict;
          expect(new Set(faults.map(({ seat }) => seat))).toEqual(liars);
          expect(winners.some((seat) => liars.has(seat))).toBe(false);
          if (liars.size === 0) {
            expect(status).toBe('confirmed');
            expect(winners.length).toBeGreaterThan(0);
          }
        },
      ),
      { numRuns: 90, seed: 20261228 },
    );
  });
});

describe('secrecy', () => {
  /**
   * Two matches that differ only in the layout and salt of `hidden`. The other seat shoots only
   * cells where both layouts give the same answer, so nothing it sees may differ. The commitment is
   * the same opaque text in both: that a salted hash hides the layout is a property of SHA-256.
   */
  function twins(seed: number, hidden: number) {
    const random = generator(seed);
    const [left, right, other] = [1, 2, 3].map(() => placeFleet(random)) as [
      Layout,
      Layout,
      Layout,
    ];
    const rival = 1 - hidden;
    const steps: Step[] = [];
    const fired: number[][] = [[], []];
    for (let turn = 0; turn < 2 * water.length; turn++) {
      const seat = turn % 2;
      const cellsLeft = water.filter((at) => {
        if (fired[seat]!.includes(at)) return false;
        return (
          seat === hidden ||
          trueClaim(left, fired[seat]!, at) ===
            trueClaim(right, fired[seat]!, at)
        );
      });
      const target = cellsLeft[random(cellsLeft.length)];
      if (target === undefined) break;
      const answering = seat === hidden ? other : left;
      const claim = trueClaim(answering, fired[seat]!, target);
      steps.push(
        [seat, { type: 'fire', cell: target }],
        [1 - seat, { type: 'answer', claim }],
      );
      fired[seat]!.push(target);
      // Stop before anybody wins, so that the resignation below is legal.
      if (
        seat === 1 &&
        steps.filter(
          ([, action]) => 'claim' in action && action.claim === 'sunk',
        ).length >= 4
      )
        break;
    }
    // The end screen too: the rival opens its layout, this player refuses.
    const ending: Step[] = [
      [rival, { type: 'resign' }],
      [rival, { type: 'reveal', layout: other, salt: salts[rival]! }, true],
      [hidden, { type: 'withhold', seat: hidden }],
    ];
    const make = (layout: Layout, salt: string) =>
      trace([
        commit(hidden, layout, salt),
        commit(rival, other, salts[rival]!),
        ...steps,
        ...ending,
      ]);
    return {
      left: make(left, 'c3'.repeat(32)),
      right: make(right, 'd4'.repeat(32)),
      unaware: [spectator, player(names[rival]!), player('stranger')],
      owner: player(names[hidden]!),
    };
  }

  it.each([0, 1])(
    'nobody learns the layout of seat %i from views or events',
    async (hidden) => {
      await fc.assert(
        fc.property(seeds, (seed) => {
          const { left, right, unaware } = twins(seed, hidden);
          gameSecrecy(fleet, left, right, unaware);
        }),
        { numRuns: 60, seed: 20261228 },
      );
    },
  );

  it('nobody learns which of the two vessels of three cells is which', () => {
    // A whole match: every cell of the fleet is found, then its owner refuses to open it.
    const steps = eastCells.flatMap((target, round): Step[] => [
      [0, { type: 'fire', cell: target }],
      [
        1,
        {
          type: 'answer',
          claim: trueClaim(east, eastCells.slice(0, round), target),
        },
      ],
      [1, { type: 'fire', cell: water.at(-1 - round)! }],
      [0, { type: 'answer', claim: 'miss' }],
    ]);
    const make = (layout: Layout, salt: string) =>
      trace([
        commit(1, layout, salt),
        commit(0, west, salts[0]),
        ...steps,
        [0, { type: 'reveal', layout: west, salt: salts[0] }, true],
        [1, { type: 'withhold', seat: 1 }],
      ]);
    gameSecrecy(
      fleet,
      make(east, 'c3'.repeat(32)),
      make(eastSwapped, 'd4'.repeat(32)),
      [spectator, player(names[0])],
    );
  });

  it('notices a planted leak in a view, an event, and the owner himself', () => {
    const { left, right, unaware, owner } = twins(3, 0);
    const leaks: (typeof fleet)[] = [
      {
        ...fleet,
        project: (state, viewer) => ({
          ...fleet.project(state, viewer),
          own: state.secrets[0]!,
        }),
      },
      { ...fleet, projectEvent: (event) => event },
    ];
    for (const leaky of leaks)
      expect(() => gameSecrecy(leaky, left, right, unaware)).toThrow(
        'tell hidden',
      );
    expect(() => gameSecrecy(fleet, left, right, [owner])).toThrow(
      'tell hidden',
    );
  });

  it('gives a rival the same errors, snapshots and digests for two layouts', async () => {
    const { left, right } = twins(5, 0);
    const probes = [
      ...water.map((at) => ({ type: 'fire', cell: at })),
      { type: 'answer', claim: 'hit' },
      { type: 'answer', claim: 'miss' },
      { type: 'commit', commitment: opaque },
      { type: 'withhold', seat: 0 },
      { type: 'reveal', layout: west, salt: salts[0] },
      { type: 'reveal' },
    ];
    const seen = await Promise.all(
      [left, right].map(async ({ steps }) => {
        const engine = await Authority.create(fleet, sha256, {
          matchId: 'fleet',
          players: names,
          epoch: 0,
          at: 0,
          config: { players: names },
          facts: null,
        });
        const log: unknown[] = [];
        for (const { actor, action, facts, at } of steps) {
          const { state } = await engine.checkpoint();
          for (const probe of probes)
            log.push(fleet.validate(state, probe, { actor: names[1] }));
          const { epoch, revision } = engine.position;
          const prepared = await engine.prepare(
            actor,
            {
              version: ENGINE_VERSION,
              matchId: 'fleet',
              epoch,
              expectedRevision: revision,
              actionId: revision + 1,
              action,
            },
            () => ({ at, facts }),
          );
          if (!prepared.ok || prepared.value.duplicate)
            throw new Error('Refused');
          for (const viewer of [spectator, player(names[1])]) {
            log.push(await prepared.value.forViewer(viewer));
          }
          await engine.applyCertified(prepared.value.entry);
          log.push(await engine.snapshot(player(names[1])));
        }
        return JSON.stringify(log);
      }),
    );
    expect(seen[0]).toBe(seen[1]);
  });

  it('sends the largest view in one relay frame', async () => {
    const digest = opaque;
    const ids = ['a', 'b'].map((letter) => letter.repeat(64));
    const secrets = [west, east].map((layout, seat) => ({
      layout,
      salt: salts[seat]!,
    }));
    let state = fleet.create({ players: ids }, null);
    for (const seat of [0, 1])
      state = act(state, seat, { type: 'commit', commitment: opaque });
    while (!state.end)
      state = shoot(
        state,
        targets(state, duty(state).seats[0]!)[0]!,
        [],
        'hit',
      );
    for (const seat of [0, 1])
      state = act(state, seat, { type: 'reveal', ...secrets[seat]! }, true);
    // Both lied, so the verdict is as long as it gets; the host's own view adds its secret.
    expect(state.verdict!.faults).toHaveLength(2);
    const view = fleet.project({ ...state, secrets }, player(ids[0]!));
    expect(matchOf(view)).toEqual(matchOf(fleet.project(state, spectator)));
    expect(matchOf(view).shots).toEqual(state.shots);
    const bytes = encodeWire({
      kind: 'VIEW',
      room: 'r'.repeat(64),
      start: digest,
      epoch: 1,
      tip: { revision: entryLimit, hash: digest },
      viewer: 'spectator',
      viewHash: digest,
      payload: view,
      format: 'snapshot',
    }).length;
    expect([canonicalBytes(view).length, bytes]).toEqual([2004, 2498]);
    expect(bytes).toBeLessThanOrEqual(relayPayloadLimit(1));
  });

  it('refuses a damaged view', () => {
    const view = fleet.project(begin(), spectator);
    for (const text of ['0', '00', '00x', '00m1', ' 0m'])
      expect(() => matchOf({ ...view, shots: [text, ''] })).toThrow(
        /^Invalid fleet view$/,
      );
  });

  it('two devices agree in public while neither holds the layout of the other', async () => {
    const layouts = [west, east];
    const devices = await Promise.all(
      names.map(() =>
        Authority.create(fleet, sha256, {
          matchId: 'fleet',
          players: names,
          epoch: 0,
          at: 0,
          config: { players: names },
          facts: null,
        }),
      ),
    );
    const enter = async (seat: number, action: object) => {
      for (const [device, engine] of devices.entries()) {
        const { epoch, revision } = engine.position;
        const { state } = await engine.checkpoint();
        const facts =
          'commitment' in action && device === seat
            ? { layout: layouts[seat]!, salt: salts[seat]! }
            : 'salt' in action
              ? await opens(
                  commitmentOf,
                  state,
                  seat,
                  layouts[seat]!,
                  salts[seat]!,
                )
              : null;
        const prepared = await engine.prepare(
          names[seat]!,
          {
            version: ENGINE_VERSION,
            matchId: 'fleet',
            epoch,
            expectedRevision: revision,
            actionId: revision + 1,
            action,
          },
          () => ({ at: revision, facts }),
        );
        if (!prepared.ok || prepared.value.duplicate)
          throw new Error('Refused');
        await engine.applyCertified(prepared.value.entry);
      }
      const [left, right] = await Promise.all(
        devices.map((engine) => engine.snapshot(spectator)),
      );
      expect(left).toEqual(right);
    };
    for (const seat of [0, 1])
      await enter(seat, {
        type: 'commit',
        commitment: await commitmentOf(seat, layouts[seat]!, salts[seat]!),
      });
    for (;;) {
      const everything = await Promise.all(
        devices.map((engine) => engine.checkpoint()),
      );
      const { state } = everything[0]!;
      if (state.end) break;
      everything.forEach((checkpoint, device) => {
        const rival = 1 - device;
        expect(checkpoint.state.secrets[rival]).toBeNull();
        expect(checkpoint.state.openings).toEqual([null, null]);
        expect(canonical(checkpoint)).not.toContain(salts[rival]);
        expect(canonical(checkpoint)).not.toContain(canonical(layouts[rival]));
      });
      const { phase, seats } = duty(state);
      const seat = seats[0]!;
      const own = await devices[seat]!.snapshot(player(names[seat]!));
      await enter(seat, chooseAction(own.view, names[seat]!)!);
      expect(['fire', 'answer']).toContain(phase);
    }
    for (const seat of [1, 0])
      await enter(seat, {
        type: 'reveal',
        layout: layouts[seat]!,
        salt: salts[seat]!,
      });
    for (const engine of devices)
      expect((await engine.checkpoint()).state.verdict!.status).toBe(
        'confirmed',
      );
  });

  it('a new match knows nothing of the last one', async () => {
    expect(begin().secrets).toEqual([null, null]);
    expect(await commitmentOf(0, west, salts[0])).not.toBe(
      await commitmentOf(0, west, salts[1]),
    );
  });

  it('the commitment cannot be tried out without the salt', async () => {
    // Six candidate layouts stand for a complete list, which a modern device can walk through.
    const random = generator(11);
    const candidates = [
      west,
      ...Array.from({ length: 5 }, () => placeFleet(random)),
    ];
    const target = await commitmentOf(0, west, salts[0]);
    const matching = async (salt: string) => {
      const hashes = await Promise.all(
        candidates.map((item) => commitmentOf(0, item, salt)),
      );
      return hashes.flatMap((item, index) => (item === target ? index : []));
    };
    // With a known salt the layout falls out at once, so a short or missing one is refused.
    expect(await matching(salts[0])).toEqual([0]);
    expect(await matching('')).toEqual([]);
    for (const salt of ['', 'a1', 'A1'.repeat(32), 'a1'.repeat(33), 7, null])
      expect(
        fleet.decide(
          begin(),
          { type: 'commit', commitment: target },
          { actor: 'ada' },
          { layout: west, salt },
        ),
      ).toEqual({ ok: false, code: 'invalid-facts' });
  });
});

describe('bot', () => {
  it('places legal fleets, the same one for the same randomness', () => {
    for (let seed = 1; seed <= 300; seed++)
      expect(isLegalLayout(placeFleet(generator(seed)))).toBe(true);
    expect(placeFleet(generator(9))).toEqual(placeFleet(generator(9)));
    expect(isLegalLayout(placeFleet(() => 0))).toBe(true);
  });

  it('chooses shots from public answers alone', async () => {
    let state = act(begin(), 0, { type: 'commit', commitment: opaque });
    state = act(
      state,
      1,
      { type: 'commit', commitment: opaque },
      { layout: east, salt: salts[1] },
    );
    state = shoot(state, cell('A1'), [west, east]);
    state = shoot(state, cell('A3'), [west, east]);
    const views = [spectator, ...names.map(player)].map((viewer) =>
      chooseShot(matchOf(fleet.project(state, viewer)), 0),
    );
    expect(new Set(views).size).toBe(1);
    // A1 was a hit, so the next shot is beside it.
    expect(cells('B1 A2')).toContain(views[0]);
  });

  it('still looks for the second vessel of three cells', async () => {
    const state = await placed();
    const found = cells('G5 G6 G7 A1 B1');
    // The cutter and one vessel of three are sunk. Only A8 B8 C8 has room for another ship; the
    // other open cells stand alone.
    const open = [...cells('A8 B8 C8'), ...cells('D1 A3 C3 E3')];
    const shots = [
      ...found.map((at) => ({
        cell: at,
        claim: cells('G7 B1').includes(at)
          ? ('sunk' as const)
          : ('hit' as const),
      })),
      ...water
        .filter((at) => !found.includes(at) && !open.includes(at))
        .map((at) => ({ cell: at, claim: 'miss' as const })),
    ];
    expect(chooseShot({ ...state, shots: [shots, []] }, 0)).toBe(cell('A8'));
  });

  it('waits for its turn and leaves alone what it cannot do', async () => {
    const state = await placed();
    const view = fleet.project(state, player('bora'));
    expect(chooseAction(view, 'bora')).toBeNull();
    expect(chooseAction(view, 'eve')).toBeNull();
    const fired = act(state, 0, { type: 'fire', cell: 0 });
    // This device does not hold the layout, so the bot must not guess an answer.
    expect(
      chooseAction(fleet.project(fired, player('bora')), 'bora'),
    ).toBeNull();
  });

  it('keeps shooting legal cells when the answers make no sense', async () => {
    let state = await placed();
    while (!state.end) {
      const seat = duty(state).seats[0]!;
      state = shoot(state, chooseShot(state, seat)!, [west, east], 'hit');
    }
    expect(state.end.reason).toBe('no-targets');
  });

  it('beats random play', () => {
    const matches = 60;
    let won = 0;
    for (let seed = 1; seed <= matches; seed++) {
      const random = generator(seed);
      const layouts = [placeFleet(random), placeFleet(random)];
      const botSeat = seed % 2;
      let state = begin();
      for (const seat of [0, 1])
        state = act(state, seat, { type: 'commit', commitment: opaque });
      while (!state.end) {
        const seat = duty(state).seats[0]!;
        const open = targets(state, seat);
        const target =
          seat === botSeat
            ? chooseShot(matchOf(fleet.project(state, spectator)), seat)!
            : open[random(open.length)]!;
        state = shoot(state, target, layouts);
      }
      const winners = [0, 1].filter(
        (seat) =>
          state.shots[seat]!.filter(({ claim }) => claim === 'sunk').length ===
          5,
      );
      if (winners.includes(botSeat)) won += 1 / winners.length;
    }
    expect(won / matches).toBeGreaterThan(0.9);
  });
});

describe('hostile input', () => {
  const secret = { layout: west, salt: salts[0] };
  const commitment = { type: 'commit', commitment: opaque };
  let held: FleetState = act(begin(), 0, commitment, secret);
  held = act(held, 1, commitment);
  const opening = act(held, 1, { type: 'resign' });
  const good = { type: 'reveal', ...secret };
  const hostile: unknown[] = [
    null,
    1,
    'fire',
    [],
    {},
    { type: 'nope' },
    { type: 'fire' },
    { type: 'fire', cell: 100 },
    { type: 'fire', cell: -1 },
    { type: 'fire', cell: 0.5 },
    { type: 'fire', cell: '0' },
    { type: 'fire', cell: 0, extra: 1 },
    { type: 'answer', claim: 'maybe' },
    { type: 'answer', claim: 'hit', extra: 1 },
    { type: 'commit', commitment: 'x' },
    { type: 'commit', commitment: opaque.toUpperCase() },
    { type: 'resign', extra: 1 },
    { ...good, salt: 'a1' },
    { ...good, extra: 1 },
    { ...good, layout: west.slice(1) },
    { ...good, layout: [...west, west[0]] },
    { ...good, layout: 'west' },
    { ...good, layout: west.map(({ at }) => ({ at })) },
    { ...good, layout: west.map((item) => ({ ...item, direction: 'up' })) },
    { ...good, layout: west.map((item) => ({ ...item, at: 100 })) },
    { ...good, layout: west.map((item) => ({ ...item, extra: 1 })) },
    { type: 'withhold' },
    { type: 'withhold', seat: 2 },
    { type: 'withhold', seat: '1' },
    { type: 'withhold', seat: 1 },
    JSON.parse('{"__proto__":{"type":"resign"}}'),
    Object.create({ type: 'resign' }),
  ];

  it('accepts what the hostile ones are built from', () => {
    const ok = (state: FleetState, input: unknown) =>
      fleet.validate(state, input, { actor: 'ada' }).ok;
    expect(ok(held, { type: 'fire', cell: 0 })).toBe(true);
    expect(ok(opening, good)).toBe(true);
  });

  it.each(hostile.map((input, i) => [i, input]))('rejects #%i', (_, input) => {
    for (const state of [held, opening])
      expect(fleet.validate(state, input, { actor: 'ada' }).ok).toBe(false);
  });

  it('never throws on arbitrary JSON', async () => {
    await fc.assert(
      fc.property(fc.jsonValue(), (value) => {
        for (const input of [
          value,
          { ...good, layout: value },
          { ...good, layout: west.map(() => value) },
          { type: 'fire', cell: value },
          { type: 'withhold', seat: value },
        ])
          for (const state of [held, opening])
            fleet.validate(state, input, { actor: 'ada' });
      }),
      { numRuns: 300 },
    );
  });

  it('stops an honest device from answering wrongly by mistake', () => {
    let state = act(held, 0, { type: 'fire', cell: 0 });
    state = act(state, 1, { type: 'answer', claim: 'miss' });
    state = act(state, 1, { type: 'fire', cell: cell('A1') });
    const answer = (claim: string) =>
      fleet.validate(state, { type: 'answer', claim }, { actor: 'ada' }).ok;
    expect(['miss', 'hit', 'sunk'].map(answer)).toEqual([false, true, false]);
  });

  it('takes facts from the authority only', () => {
    const decide = (action: object, facts: unknown, state = begin()) =>
      fleet.decide(state, action as never, { actor: 'ada' }, facts).ok;
    const illegal = [{ at: 9, direction: 'across' }, ...west.slice(1)];
    expect(decide(commitment, secret)).toBe(true);
    expect(decide(commitment, null)).toBe(true);
    for (const facts of [
      true,
      { ...secret, layout: illegal },
      { ...secret, extra: 1 },
      { layout: west },
    ])
      expect(decide(commitment, facts)).toBe(false);
    for (const facts of [null, 1, 'true'])
      expect(decide(good, facts, opening)).toBe(false);
    expect(decide({ type: 'fire', cell: 0 }, secret, held)).toBe(false);
  });

  it('refuses forged events without naming the layout, and bad rosters', () => {
    const event = { actor: 'ada', secret: null, matches: null };
    const forged: FleetEvent[] = [
      { ...event, actor: 'eve', action: { type: 'resign' } },
      { ...event, actor: 'bora', action: { type: 'fire', cell: 0 } },
      { ...event, action: { type: 'fire', cell: 0 }, matches: true },
      { ...event, action: { type: 'fire', cell: 0 }, secret },
    ];
    for (const item of forged)
      expect(() => fleet.reduce(held, item, 0)).toThrow(
        /^Invalid fleet event$/,
      );
    for (const players of [['a'], ['a', 'a'], ['a', ''], ['a', 'b', 'c']])
      expect(() => fleet.create({ players }, null)).toThrow();
    expect(() => fleet.create({ players: names }, secret as never)).toThrow();
  });
});
