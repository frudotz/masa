import { describe, expect, it } from 'vitest';
import {
  act,
  begin,
  cell,
  cells,
  commitmentOf,
  east,
  eastCells,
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
/** One harmless shot per round: 18 cells without a vessel in the west layout. */
const calm = cells('A3 B3 C3 D3 E3 F3 G3 H3 A6 B6 C6 D6 E6 F6 G6 H6 G8 H8');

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
  it('has 60 water cells and names them', () => {
    expect(water).toHaveLength(60);
    expect(cells('D4 E4 D5 E5').some((at) => water.includes(at))).toBe(false);
    expect([0, 7, 34, 63].map(cellName)).toEqual(['A1', 'H1', 'C5', 'H8']);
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
    expect(vessels.flatMap(({ shape }) => shape)).toHaveLength(18);
  });

  it.each([
    ['raft over the right edge', 'H1 D1 A2 A4 A7'],
    ['catamaran over the bottom edge', 'A1 D1 G1 A4 A8'],
    ['trawler on the island', 'A1 D1 G1 B4 A7'],
    ['raft on the tug', 'D1 D1 G1 A4 A7'],
    ['raft beside the tug', 'B1 D1 G1 A4 A7'],
    ['raft above the trawler', 'A3 D1 G1 A4 A7'],
  ])('refuses %s', (_, list) => {
    expect(isLegalLayout(layout(list))).toBe(false);
  });

  it('allows corners to touch and rafts next to the island', () => {
    expect(isLegalLayout(layout('B2 D3/0 G1 A4 A7'))).toBe(false);
    // Raft F3 G3 meets the barge H1 G1 H2 G2 with a side; F3/1 meets it with the corner F3-G2.
    expect(isLegalLayout(layout('F3 D1 G1 A4 A7'))).toBe(false);
    expect(isLegalLayout(layout('F3/1 A1 G1 A4 A7'))).toBe(true);
  });

  it('answers miss, hit and sunk', () => {
    const shots: [string, Claim][] = [
      ['C1', 'miss'],
      ['A1', 'hit'],
      ['D2', 'hit'],
      ['B1', 'sunk'],
      ['D1', 'hit'],
      ['E2', 'sunk'],
      ['B7', 'miss'],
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
    expect(code(state, 0, { type: 'fire', cell: cell('D4') })).toBe(
      'invalid-action',
    );
    expect(targets(state, 0)).toHaveLength(59);
  });

  it('plays the round to its end, then opens both fleets', async () => {
    let state = await placed();
    for (const [round, target] of eastCells.entries()) {
      state = shoot(state, target, both);
      expect(state.end).toBeNull();
      if (round < 17) state = shoot(state, water[round]!, both);
    }
    state = shoot(state, cell('H8'), both);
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
      state = shoot(state, target, both, round === 17 ? 'miss' : undefined);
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
          shot: 17,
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
    // Seat 0 hid its first hit. Seat 1 has hit all 18 cells too, so its win is proven.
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
    for (const target of cells('A3 B3 C3 D3 E3')) {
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
      'one moved raft',
      [{ at: cell('H3'), turn: 1 }, ...east.slice(1)],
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
    // The raft lies on the tug, so two cells fewer have to be found.
    const illegal = layout('D1 D1 G1 A4 A7');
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
    const all = cells('E1 D2 E2 G1 H1 G2 H2 A4 B4 C4 B5 A7 C7 A8 B8 C8 D1');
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
