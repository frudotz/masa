import {
  isLegalLayout,
  placeFleet,
  verifyMatch,
  type FleetView,
  type Layout,
  type Match,
  type Opening,
  type Shot,
} from '@masa/game-fleet';
import { translate } from '@masa/i18n';
import { describe, expect, it } from 'vitest';
import { outcome } from './outcome';
import { put, sunkHulls } from './sea';

/* Five ships lying in every second row, from A on. */
const layout: Layout = [0, 20, 40, 60, 80].map((at) => ({
  at,
  direction: 'across' as const,
}));
const opening: Opening = { layout, salt: 'salt', matches: true };
const letters = { miss: 'm', hit: 'h', sunk: 's' } as const;

async function view(change: Partial<Match>): Promise<FleetView> {
  const match: Match = {
    players: ['a', 'b'],
    commitments: ['x', 'y'],
    shots: [[], []],
    end: { reason: 'resigned', seat: 1 },
    openings: [opening, opening],
    withheld: null,
    verdict: null,
    ...change,
  };
  return {
    ...match,
    shots: match.shots.map((list) =>
      list
        .map(
          ({ cell, claim }) =>
            String(cell).padStart(2, '0') + (claim ? letters[claim] : '?'),
        )
        .join(''),
    ),
    verdict: await verifyMatch(
      async (seat) =>
        match.openings[seat]!.matches ? match.commitments[seat]! : 'other',
      match,
    ),
    seat: 0,
    own: null,
  };
}
const illegal: Opening = {
  ...opening,
  layout: layout.map((ship, i) => (i === 1 ? { ...ship, at: 10 } : ship)),
};
const lie: Shot[][] = [[{ cell: 0, claim: 'miss' }], []];
const told = (result: ReturnType<typeof outcome>) =>
  translate('tr', result!.reason!, {
    player: 'Nazlı',
    other: 'Umut',
    about: 'Umut',
    ...result!.values,
  });

describe('what the end screen says about the check', () => {
  it('stays silent while the match runs', async () => {
    expect(outcome({ ...(await view({})), verdict: null })).toBeNull();
  });

  it('names the winner only when the check allows it', async () => {
    expect(outcome(await view({}))).toMatchObject({
      winners: [0],
      reason: 'fleetEndResigned',
    });
    const caught = outcome(await view({ shots: lie }));
    expect(caught).toMatchObject({
      winners: [0],
      about: 1,
      reason: 'fleetEndFalseAnswer',
    });
    expect(told(caught)).toContain('A1');
    expect(outcome(await view({ openings: [opening, illegal] }))).toMatchObject(
      {
        winners: [0],
        about: 1,
        reason: 'fleetEndIllegalLayout',
      },
    );
  });

  it('keeps "no result" and "not verified" apart', async () => {
    const none = [
      await view({ commitments: ['x', null] }),
      await view({ openings: [illegal, illegal] }),
      await view({ shots: lie, end: { reason: 'no-targets', seat: null } }),
    ].map(outcome);
    expect(none.map((o) => o!.reason)).toEqual([
      'fleetEndNoPlay',
      'fleetEndBothFaults',
      'fleetEndNothingProven',
    ]);
    const open = [
      await view({ openings: [opening, null], withheld: 1 }),
      await view({ openings: [opening, { ...opening, matches: false }] }),
      await view({ openings: [opening, null] }),
    ].map(outcome);
    expect(open.map((o) => o!.reason)).toEqual([
      'fleetEndWithheld',
      'fleetEndMismatch',
      'fleetEndUnopened',
    ]);
    for (const result of [...none, ...open])
      expect(result!.winners).toEqual([]);
    expect(none.map((o) => o!.title)).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
    for (const result of open) expect(result!.title).toBe('fleetUnverified');
  });

  it('leaves no placeholder open in any sentence', async () => {
    for (const result of [
      outcome(await view({})),
      outcome(await view({ shots: lie })),
      outcome(await view({ openings: [opening, illegal] })),
      outcome(await view({ openings: [opening, null], withheld: 1 })),
    ])
      expect(told(result)).not.toMatch(/[{}]/);
  });
});

describe('ships on the paper', () => {
  const shoot = (cells: number[]): Shot[] =>
    cells.map((cell, i) => ({
      cell,
      claim: i === cells.length - 1 ? 'sunk' : 'hit',
    }));

  it('rings the whole ship, whatever shot was the last', () => {
    expect(sunkHulls(shoot([36, 16, 46, 26]))).toEqual([
      { at: 16, direction: 'down', length: 4 },
    ]);
    expect(sunkHulls(shoot([7, 9, 8]))).toEqual([
      { at: 7, direction: 'across', length: 3 },
    ]);
    // The end of one row and the start of the next do not touch.
    expect(sunkHulls([...shoot([18, 19]), ...shoot([20, 21])])).toHaveLength(2);
    expect(sunkHulls([{ cell: 5, claim: 'hit' }])).toEqual([]);
  });

  it('keeps a moved or turned ship on the grid', () => {
    expect(put(layout, 0, 9, 9)[0]).toEqual({ at: 95, direction: 'across' });
    expect(put(layout, 0, 9, 9, 'down')[0]).toEqual({
      at: 59,
      direction: 'down',
    });
    expect(put(layout, 4, -3, -3)[4]!.at).toBe(0);
    expect(put(layout, 4, 0, 5).slice(0, 4)).toEqual(layout.slice(0, 4));
  });

  it('starts from a legal layout', () => {
    let seed = 1;
    const below = (sides: number) =>
      (seed = (seed * 48271) % 2147483647) % sides;
    for (let i = 0; i < 50; i++)
      expect(isLegalLayout(placeFleet(below))).toBe(true);
  });
});
