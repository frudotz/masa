import { describe, expect, it } from 'vitest';
import {
  act,
  begin,
  cell,
  cells,
  commitmentOf,
  east,
  eastCells,
  eastSwapped,
  layout,
  names,
  opaque,
  placed,
  reveal,
  revealBoth,
  salts,
  shoot,
  west,
  westCells,
} from './fleet.test-helper';
import { answerFrom, duty, entryLimit, fleet, targets } from './game';
import type { FleetState } from './game';
import {
  cellName,
  cellsOf,
  isLegalLayout,
  placements,
  trueClaim,
  vessels,
  water,
} from './grid';
import type { Claim, Layout } from './grid';
import { verifyMatch } from './verdict';

const both = [west, east];
const code = (state: FleetState, seat: number, input: unknown) => {
  const checked = fleet.validate(state, input, { actor: names[seat]! });
  return checked.ok ? 'ok' : checked.code;
};
const sorted = (list: readonly number[]) => [...list].sort((a, b) => a - b);
/** One harmless shot per round: 17 cells without a vessel in the west layout. */
const calm = cells('A8 B8 C8 D8 E8 F8 G8 H8 I8 J8 A9 B9 C9 D9 E9 F9 G9');

/** Seat 0 sinks the whole east fleet; seat 1 shoots `replies`, then calm water. */
function sweep(state: FleetState, replies: readonly number[] = calm) {
  const answers = [...replies, ...water.filter((at) => !replies.includes(at))];
  eastCells.forEach((target, round) => {
    state = shoot(state, target, both);
    state = shoot(state, answers[round]!, both);
  });
  return state;
}

describe('grid', () => {
  it('names 100 cells', () => {
    expect(water).toHaveLength(100);
    expect([0, 9, 42, 99].map(cellName)).toEqual(['A1', 'J1', 'C5', 'J10']);
    expect([0, 9, 42, 99].map((at) => cell(cellName(at)))).toEqual([
      0, 9, 42, 99,
    ]);
  });

  it('places the hand-drawn fleets on the drawn cells', () => {
    for (const [fleetLayout, drawn] of [
      [west, westCells],
      [east, eastCells],
    ] as const) {
      expect(isLegalLayout(fleetLayout)).toBe(true);
      const covered = fleetLayout.flatMap((item, vessel) =>
        cellsOf(vessel, item),
      );
      expect(sorted(covered)).toEqual(sorted(drawn));
    }
    expect(vessels.map(({ length }) => length)).toEqual([5, 4, 3, 3, 2]);
  });

  it.each([
    ['flagship over the right edge', 'G8 G1/d A3 J1/d F5/d'],
    ['frigate over the bottom edge', 'A1 G8/d A3 J1/d F5/d'],
    ['corvette on the flagship', 'A1 G1/d A1 J1/d F5/d'],
    ['corvette below the flagship', 'A1 G1/d A2 J1/d F5/d'],
    ['corvette and minelayer side by side', 'A1 G1/d A3 A4 F5/d'],
    ['cutter in line with the frigate', 'A1 G1/d A3 J1/d G5/d'],
  ])('refuses %s', (_, list) => {
    expect(isLegalLayout(layout(list))).toBe(false);
  });

  it('cuts a vessel off at the edge instead of wrapping it', () => {
    expect(cellsOf(0, layout('I2')[0]!)).toEqual(cells('I2 J2'));
    expect(cellsOf(0, layout('B9/d')[0]!)).toEqual(cells('B9 B10'));
  });

  it('counts the places by hand', () => {
    // Lines of 10 hold 11 - length places; there are 20 lines.
    expect(placements.map((items) => items.length)).toEqual([
      120, 140, 160, 160, 180,
    ]);
  });

  it('allows corners to touch', () => {
    // The cutter F5 F6 meets the frigate G1 to G4 only at the corner of F5 and G4.
    expect(isLegalLayout(west)).toBe(true);
    expect(cells('F5 G4').every((at) => westCells.includes(at))).toBe(true);
  });

  it('answers miss, hit and sunk', () => {
    const shots: [string, Claim][] = [
      ['F1', 'miss'],
      ['A3', 'hit'],
      ['F5', 'hit'],
      ['F6', 'sunk'],
      ['C3', 'hit'],
      ['G5', 'miss'],
      ['B3', 'sunk'],
    ];
    shots.forEach(([name, claim], index) =>
      expect(
        trueClaim(
          west,
          shots.slice(0, index).map(([earlier]) => cell(earlier)),
          cell(name),
        ),
      ).toBe(claim),
    );
  });
});

describe('play', () => {
  it('waits for both commitments, in any order and once each', async () => {
    const commit = { type: 'commit', commitment: opaque };
    const fire = { type: 'fire', cell: 0 };
    let state = act(begin(), 1, commit);
    expect(duty(state)).toEqual({ phase: 'placing', seats: [0] });
    expect(code(state, 1, commit)).toBe('illegal-action');
    expect(code(state, 0, fire)).toBe('illegal-action');
    state = act(state, 0, commit);
    expect(duty(state)).toEqual({ phase: 'fire', seats: [0] });
    expect(code(state, 0, commit)).toBe('illegal-action');
  });

  it('alternates shots whatever the answer', async () => {
    let state = await placed();
    expect(code(state, 1, { type: 'fire', cell: 0 })).toBe('not-your-turn');
    expect(code(state, 0, { type: 'answer', claim: 'hit' })).toBe(
      'illegal-action',
    );
    state = act(state, 0, { type: 'fire', cell: cell('A1') });
    expect(duty(state)).toEqual({ phase: 'answer', seats: [1] });
    expect(answerFrom(state, east)).toBe('hit');
    expect(code(state, 0, { type: 'answer', claim: 'miss' })).toBe(
      'not-your-turn',
    );
    expect(code(state, 1, { type: 'fire', cell: 0 })).toBe('illegal-action');
    state = act(state, 1, { type: 'answer', claim: 'hit' });
    expect(duty(state)).toEqual({ phase: 'fire', seats: [1] });
    state = shoot(state, cell('A3'), both);
    expect(code(state, 0, { type: 'fire', cell: cell('A1') })).toBe(
      'illegal-action',
    );
    expect(code(state, 0, { type: 'fire', cell: 100 })).toBe('invalid-action');
    expect(targets(state, 0)).toHaveLength(99);
  });

  it('plays the round to its end, then opens both fleets', async () => {
    let state = await placed();
    for (const [round, target] of eastCells.entries()) {
      state = shoot(state, target, both);
      expect(state.end).toBeNull();
      if (round < 16) state = shoot(state, water[round]!, both);
    }
    state = shoot(state, cell('J10'), both);
    expect(state.end).toEqual({ reason: 'sunk', seat: null });
    expect(duty(state)).toEqual({ phase: 'opening', seats: [0, 1] });
    expect(code(state, 0, { type: 'resign' })).toBe('illegal-action');
    expect(fleet.result(state)).toBeNull();
    state = await revealBoth(state);
    expect(state.verdict).toEqual({
      status: 'confirmed',
      winners: [0],
      claimed: [0],
      faults: [],
    });
    expect(fleet.result(state)).toEqual({ winners: ['ada'] });
    expect(code(state, 1, { type: 'resign' })).toBe('match-ended');
  });

  it('shares the win when both fleets go down in one round', async () => {
    const state = await revealBoth(sweep(await placed(), westCells));
    expect(state.verdict).toMatchObject({
      status: 'confirmed',
      winners: [0, 1],
    });
  });

  describe('where a hit brings another shot', () => {
    const again = () => placed(both, { hit: 'again' });
    const shooter = (state: FleetState) => duty(state).seats[0];
    const fire = (state: FleetState, targets: readonly number[]) =>
      targets.reduce((now, target) => shoot(now, target, both), state);

    it('passes the turn after a miss only', async () => {
      let state = await again();
      state = shoot(state, cell('A1'), both);
      expect(shooter(state)).toBe(0);
      state = shoot(state, cell('B1'), both, 'sunk');
      expect(shooter(state)).toBe(0);
      state = shoot(state, cell('C1'), both);
      expect(shooter(state)).toBe(1);
      expect(code(state, 0, { type: 'fire', cell: 50 })).toBe('not-your-turn');
      state = shoot(state, cell('J10'), both);
      expect(shooter(state)).toBe(0);
    });

    it('gives the second seat its turn after the whole first fleet went down', async () => {
      let state = fire(await again(), eastCells);
      expect([state.end, shooter(state)]).toEqual([null, 1]);
      const lost = await revealBoth(shoot(state, cell('J10'), both));
      expect(lost.verdict).toMatchObject({ status: 'confirmed', winners: [0] });
      state = await revealBoth(fire(state, westCells));
      expect(state.verdict).toMatchObject({
        status: 'confirmed',
        winners: [0, 1],
      });
    });

    it('ends at once when the second seat sinks everything', async () => {
      let state = shoot(await again(), cell('J1'), both);
      state = fire(state, westCells);
      expect(state.end).toEqual({ reason: 'sunk', seat: null });
      expect((await revealBoth(state)).verdict).toMatchObject({ winners: [1] });
    });

    it('stays finite when every answer is a false hit, or a false miss', async () => {
      for (const claim of ['hit', 'miss'] as const) {
        let state = await again();
        let shots = 0;
        while (!state.end) {
          const seat = shooter(state)!;
          state = shoot(state, targets(state, seat)[0]!, both, claim);
          shots++;
        }
        expect([state.end.reason, shots]).toEqual(['no-targets', 200]);
      }
    });

    it('takes no win from a player whose hit was denied to end the turn', async () => {
      let state = shoot(await again(), eastCells[0]!, both, 'miss');
      expect(shooter(state)).toBe(1);
      state = fire(state, westCells);
      state = await revealBoth(state);
      expect(state.verdict).toMatchObject({
        status: 'no-result',
        winners: [],
        faults: [{ seat: 1, kind: 'false-answer', shot: 0 }],
      });
    });

    it('proves no win with shots that a false hit gave away', async () => {
      // J1 is water, but the rival says hit. Without it the turn had ended there.
      let state = shoot(await again(), cell('J1'), both, 'hit');
      for (const target of eastCells) state = shoot(state, target, both);
      if (!state.end) state = shoot(state, cell('J10'), both);
      expect((await revealBoth(state)).verdict).toMatchObject({
        status: 'no-result',
        winners: [],
        faults: [{ seat: 1, kind: 'false-answer' }],
      });
      // The next turn is its own again and proves the win.
      state = shoot(await again(), cell('J1'), both, 'hit');
      state = shoot(state, cell('J2'), both);
      state = shoot(state, cell('J10'), both);
      for (const target of eastCells) state = shoot(state, target, both);
      if (!state.end) state = shoot(state, cell('J9'), both);
      expect((await revealBoth(state)).verdict).toMatchObject({
        status: 'awarded',
        winners: [0],
      });
      // One that comes when everything is found takes nothing away.
      state = await again();
      for (const target of eastCells.slice(0, -1))
        state = shoot(state, target, both);
      state = shoot(state, eastCells.at(-1)!, both, 'hit');
      state = act(state, 0, { type: 'fire', cell: cell('J1') });
      state = act(state, 1, { type: 'answer', claim: 'sunk' });
      if (!state.end) state = shoot(state, cell('J10'), both);
      expect((await revealBoth(state)).verdict).toMatchObject({
        status: 'awarded',
        winners: [0],
      });
    });

    it('refuses other settings', () => {
      expect(() => begin({ hit: 'often' } as never)).toThrow();
    });
  });

  it('gives a resigned match to the other player after the check', async () => {
    let state = shoot(await placed(), cell('C1'), both);
    state = act(state, 0, { type: 'resign' });
    expect(state.end).toEqual({ reason: 'resigned', seat: 0 });
    expect(state.verdict).toBeNull();
    state = await revealBoth(state);
    expect(state.verdict).toMatchObject({ status: 'confirmed', winners: [1] });
  });

  it('opens or closes nothing before play has ended', async () => {
    const opening = (seat: number) => ({
      type: 'reveal',
      layout: both[seat],
      salt: salts[seat],
    });
    const ready = await placed();
    const phases = {
      placing: begin(),
      fire: ready,
      answer: act(ready, 0, { type: 'fire', cell: cell('A1') }),
    };
    for (const [phase, state] of Object.entries(phases)) {
      expect(duty(state).phase).toBe(phase);
      for (const seat of [0, 1]) {
        expect(code(state, seat, opening(seat))).toBe('illegal-action');
        for (const absent of [0, 1])
          expect(code(state, seat, { type: 'withhold', seat: absent })).toBe(
            'illegal-action',
          );
      }
    }
  });

  it('has no result when somebody leaves before both fleets are placed', async () => {
    const state = act(begin(), 1, { type: 'resign' });
    expect(state.verdict).toMatchObject({ status: 'no-result', winners: [] });
    expect(await verifyMatch(commitmentOf, state)).toEqual(state.verdict);
  });
});

describe('check after the match', () => {
  /** Every verdict is also worked out from scratch, as a second device does. */
  async function verdict(state: FleetState) {
    expect(await verifyMatch(commitmentOf, state)).toEqual(state.verdict);
    return state.verdict!;
  }

  it('finds a denied last hit, and gives the win to the one it was hidden from', async () => {
    let state = await placed();
    eastCells.forEach((target, round) => {
      state = shoot(state, target, both, round === 16 ? 'miss' : undefined);
      state = shoot(state, calm[round]!, both);
    });
    expect(state.end).toBeNull();
    state = await revealBoth(act(state, 0, { type: 'resign' }));
    expect(await verdict(state)).toEqual({
      status: 'awarded',
      winners: [0],
      claimed: [1],
      faults: [
        {
          seat: 1,
          kind: 'false-answer',
          shot: 16,
          claim: 'miss',
          truth: 'sunk',
        },
      ],
    });
  });

  it.each<[Claim, string, Claim]>([
    ['miss', 'A1', 'hit'],
    ['sunk', 'A1', 'hit'],
    ['hit', 'C1', 'miss'],
  ])('finds "%s" for %s, and no win is proven', async (claim, name, truth) => {
    let state = shoot(await placed(), cell(name), both, claim);
    state = await revealBoth(act(state, 0, { type: 'resign' }));
    expect(await verdict(state)).toEqual({
      status: 'no-result',
      winners: [],
      claimed: [1],
      faults: [{ seat: 1, kind: 'false-answer', shot: 0, claim, truth }],
    });
  });

  it('counts the liar resigning as a proven end', async () => {
    let state = shoot(await placed(), cell('A1'), both, 'miss');
    state = await revealBoth(act(state, 1, { type: 'resign' }));
    expect(await verdict(state)).toMatchObject({
      status: 'awarded',
      winners: [0],
    });
  });

  it('never gives the win to a liar, even after truly sinking everything', async () => {
    let state = await placed();
    eastCells.forEach((target, round) => {
      state = shoot(state, target, both);
      state = shoot(
        state,
        westCells[round]!,
        both,
        round === 0 ? 'miss' : undefined,
      );
    });
    // Seat 0 hid its first hit. Seat 1 has hit all 17 cells too, so its win is proven.
    state = await revealBoth(state);
    expect(await verdict(state)).toMatchObject({
      status: 'awarded',
      winners: [1],
    });
    let other = shoot(await placed(), cell('C1'), both);
    other = shoot(other, cell('A1'), both, 'miss');
    const [first, ...rest] = eastCells;
    for (const [round, target] of [...rest, first!].entries()) {
      other = shoot(other, target, both);
      other = shoot(other, calm[round]!, both);
    }
    expect(other.end!.reason).toBe('sunk');
    expect(await verdict(await revealBoth(other))).toMatchObject({
      status: 'no-result',
      winners: [],
      claimed: [0],
    });
  });

  it('gives no win for vessels that were only said to be sunk', async () => {
    let state = await placed();
    // Five shots into open water, and seat 1 calls each of them a sunk vessel.
    for (const target of cells('A5 B5 C5 D5 E5')) {
      state = shoot(state, target, both, 'sunk');
      state = shoot(state, target, both);
    }
    expect(state.end).toEqual({ reason: 'sunk', seat: null });
    expect((await revealBoth(state)).verdict).toMatchObject({
      status: 'no-result',
      winners: [],
      claimed: [0],
      faults: [{ seat: 1, kind: 'false-answer', shot: 0 }],
    });
  });

  it('has no result when both lied', async () => {
    let state = shoot(await placed(), cell('A1'), both, 'miss');
    state = shoot(state, cell('A1'), both, 'miss');
    state = await revealBoth(act(state, 0, { type: 'resign' }));
    const { status, faults } = await verdict(state);
    expect(status).toBe('no-result');
    expect(faults.map(({ seat }) => seat)).toEqual([0, 1]);
  });

  it('ends when every cell is shot, which cannot happen between honest players', async () => {
    let state = await placed();
    let entries = 2;
    while (!state.end) {
      state = shoot(
        state,
        targets(state, duty(state).seats[0]!)[0]!,
        both,
        'miss',
      );
      entries += 2;
    }
    expect(state.end.reason).toBe('no-targets');
    state = await revealBoth(state);
    expect(entries + 2).toBe(entryLimit);
    expect(entryLimit).toBe(404);
    expect(await verdict(state)).toMatchObject({
      status: 'no-result',
      claimed: [],
    });
  });

  it.each<[string, Layout, string]>([
    ['a wrong salt', east, 'c3'.repeat(32)],
    ['the salt of the other seat', east, salts[0]],
    ['a swapped layout', west, salts[1]],
    [
      'one moved flagship',
      [{ at: cell('J5'), direction: 'down' }, ...east.slice(1)],
      salts[1],
    ],
  ])('finds %s', async (_, opened, salt) => {
    let state = await reveal(sweep(await placed()), 0, west);
    state = await reveal(state, 1, opened, salt);
    expect(await verdict(state)).toEqual({
      status: 'not-verified',
      winners: [],
      claimed: [0],
      faults: [{ seat: 1, kind: 'commitment-mismatch' }],
    });
  });

  it('treats the two vessels of three cells alike, except in the commitment', async () => {
    expect(isLegalLayout(eastSwapped)).toBe(true);
    for (const at of water)
      expect(trueClaim(eastSwapped, eastCells.slice(0, 14), at)).toBe(
        trueClaim(east, eastCells.slice(0, 14), at),
      );
    // Committed and opened the same way round: an ordinary match.
    const layouts = [west, eastSwapped];
    let state = await placed(layouts);
    eastCells.forEach((target, round) => {
      state = shoot(state, target, layouts);
      state = shoot(state, calm[round]!, layouts);
    });
    expect(await verdict(await revealBoth(state, layouts))).toMatchObject({
      status: 'confirmed',
      winners: [0],
    });
    // Same cells, but not the text that was committed. A device opens exactly what it stored.
    expect(await verdict(await revealBoth(state))).toMatchObject({
      status: 'not-verified',
      faults: [{ seat: 1, kind: 'commitment-mismatch' }],
    });
  });

  it('refuses a copied commitment, because it names the seat', async () => {
    let state = begin();
    const commitment = await commitmentOf(0, west, salts[0]);
    state = act(state, 0, { type: 'commit', commitment });
    state = act(state, 1, { type: 'commit', commitment });
    state = act(state, 0, { type: 'resign' });
    state = await reveal(state, 0, west);
    state = await reveal(state, 1, west, salts[0]);
    expect((await verdict(state)).faults).toEqual([
      { seat: 1, kind: 'commitment-mismatch' },
    ]);
  });

  it('does not trust the authority about an opening', async () => {
    let state = await reveal(sweep(await placed()), 0, west);
    state = act(
      state,
      1,
      { type: 'reveal', layout: west, salt: salts[1] },
      true,
    );
    expect(state.verdict!.faults[0]!.kind).not.toBe('commitment-mismatch');
    expect(await verifyMatch(commitmentOf, state)).toMatchObject({
      status: 'not-verified',
      faults: [{ seat: 1, kind: 'commitment-mismatch' }],
    });
  });

  it('handles a layout that was never legal', async () => {
    // The minelayer lies on the corvette, so three cells fewer have to be found.
    const illegal = layout('A1 G1/d A3 A3 F5/d');
    const layouts = [west, illegal];
    const open = async (state: FleetState) =>
      verdict(await revealBoth(state, layouts));
    const fault = { seat: 1, kind: 'illegal-layout' };

    let state = shoot(await placed(layouts), cell('A1'), layouts);
    expect(await open(act(state, 0, { type: 'resign' }))).toEqual({
      status: 'no-result',
      winners: [],
      claimed: [1],
      faults: [fault],
    });
    const all = cells('B1 C1 D1 E1 G1 G2 G3 G4 A3 B3 C3 F5 F6');
    for (const [round, target] of all.entries()) {
      state = shoot(state, calm[round]!, layouts);
      state = shoot(state, target, layouts, 'miss');
    }
    expect(await open(act(state, 0, { type: 'resign' }))).toMatchObject({
      status: 'awarded',
      winners: [0],
      faults: [fault],
    });
  });

  it('is not verified when a layout is withheld', async () => {
    const played = sweep(await placed());
    const expected = {
      status: 'not-verified',
      winners: [],
      claimed: [0],
      faults: [{ seat: 1, kind: 'withheld' }],
    };
    const own = act(played, 1, { type: 'withhold', seat: 1 });
    expect(await verdict(own)).toEqual(expected);

    // Seat 0 must open first, and the time limit must be certified.
    const close = { type: 'withhold', seat: 1 };
    expect(code(played, 0, close)).toBe('illegal-action');
    const opened = await reveal(played, 0, west);
    expect(code(opened, 1, { type: 'withhold', seat: 0 })).toBe(
      'illegal-action',
    );
    for (const facts of [null, true, { expired: 0 }])
      expect(() => act(opened, 0, close, facts)).toThrow('invalid-facts');
    expect(await verdict(act(opened, 0, close, { expired: 1 }))).toEqual(
      expected,
    );
    // The room closed and no further entry was possible.
    expect(await verifyMatch(commitmentOf, opened, 1)).toEqual(expected);
  });
});
