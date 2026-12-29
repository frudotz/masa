import {
  cellsOf,
  isLegalLayout,
  trueClaim,
  vessels,
  type Claim,
  type Layout,
} from './grid';
import { defaultOptions } from './options';
import type { FleetOptions } from './options';

export type Shot = {
  readonly cell: number;
  /** What the other player said about it; null while the answer is due. */
  readonly claim: Claim | null;
};
export type Opening = {
  readonly layout: Layout;
  readonly salt: string;
  /** Whether layout and salt give the commitment made before play. */
  readonly matches: boolean;
};
export type EndReason = 'sunk' | 'no-targets' | 'resigned';

export type Fault =
  | {
      readonly seat: number;
      readonly kind: 'withheld' | 'commitment-mismatch' | 'illegal-layout';
    }
  | {
      /** The first false answer of this seat. `shot` counts the shots it received, from 0. */
      readonly seat: number;
      readonly kind: 'false-answer';
      readonly shot: number;
      readonly claim: Claim;
      readonly truth: Claim;
    };

/**
 * - `confirmed`: both layouts are legal and every answer was true.
 * - `awarded`: one player broke the rules, and the other one's win is proven anyway.
 * - `no-result`: a rule was broken and no win of an honest player is proven, or nobody played.
 * - `not-verified`: a layout was not opened, or the opened one is not the committed one.
 */
export type Verdict = {
  readonly status: 'confirmed' | 'awarded' | 'no-result' | 'not-verified';
  readonly winners: readonly number[];
  /** Who won according to the answers alone. Never show this as the result. */
  readonly claimed: readonly number[];
  readonly faults: readonly Fault[];
};

/** Everything about a match that both players and spectators may know. */
export type Match = {
  /** The house rules. Missing in a match from before there was a choice. */
  readonly options?: FleetOptions;
  /** Seat 0 shoots first. */
  readonly players: readonly string[];
  readonly commitments: readonly (string | null)[];
  /** Shots fired by each seat, oldest first. `turnsOver` says whose turn it is. */
  readonly shots: readonly (readonly Shot[])[];
  /** Why play stopped. `seat` is the one that resigned, otherwise null. */
  readonly end: {
    readonly reason: EndReason;
    readonly seat: number | null;
  } | null;
  /** Layouts opened after play. */
  readonly openings: readonly (Opening | null)[];
  /** The seat that did not open its layout, once that is final. */
  readonly withheld: number | null;
  /** Null until the match is over. */
  readonly verdict: Verdict | null;
};

export const seats = [0, 1] as const;

export const claimsAllSunk = (shots: readonly Shot[]): boolean =>
  shots.filter(({ claim }) => claim === 'sunk').length >= vessels.length;

function faultOf(match: Match, seat: number): Fault | null {
  const opening = match.openings[seat]!;
  if (!opening)
    return match.withheld === seat ? { seat, kind: 'withheld' } : null;
  if (!opening.matches) return { seat, kind: 'commitment-mismatch' };
  if (!isLegalLayout(opening.layout)) return { seat, kind: 'illegal-layout' };
  const received = match.shots[1 - seat]!;
  const cells = received.map(({ cell }) => cell);
  for (const [shot, { cell, claim }] of received.entries()) {
    if (claim === null) break;
    const truth = trueClaim(opening.layout, cells.slice(0, shot), cell);
    if (claim !== truth)
      return { seat, kind: 'false-answer', shot, claim, truth };
  }
  return null;
}

/** Replays all shots against the opened layouts (ADR-0002, section 4). */
export function judge(match: Match): Verdict {
  const { end, openings, shots } = match;
  const claimed =
    end?.reason === 'resigned'
      ? [1 - end.seat!]
      : seats.filter((seat) => claimsAllSunk(shots[seat]!));
  const faults = seats.flatMap((seat) => faultOf(match, seat) ?? []);
  const verdict = (
    status: Verdict['status'],
    winners: readonly number[] = [],
  ): Verdict => ({ status, winners, claimed, faults });

  if (!openings.every((opening) => opening?.matches))
    return verdict('not-verified');
  if (faults.length === 0) return verdict('confirmed', claimed);
  const honest = seats.find((seat) =>
    faults.every((fault) => fault.seat !== seat),
  );
  if (honest === undefined) return verdict('no-result');
  const rival = 1 - honest;
  const cells = shots[honest]!.map(({ cell }) => cell);
  const fired = new Set(cells);
  if ((match.options ?? defaultOptions).hit === 'again') {
    // A miss called a hit gave this seat shots it had no right to. They prove nothing.
    // The next turn, after an answer of "miss", is its own again.
    let isGift = false;
    shots[honest]!.forEach(({ cell, claim }, shot) => {
      if (isGift) fired.delete(cell);
      if (claim === 'miss') isGift = false;
      else if (
        trueClaim(openings[rival]!.layout, cells.slice(0, shot), cell) ===
        'miss'
      )
        isGift = true;
    });
  }
  // The rival's own resignation is a signed end. Otherwise only the true positions count.
  const proven =
    end?.seat === rival ||
    openings[rival]!.layout.every((placement, vessel) =>
      cellsOf(vessel, placement).every((cell) => fired.has(cell)),
    );
  return proven ? verdict('awarded', [honest]) : verdict('no-result');
}

/** Bind the match id: `(seat, layout, salt) => fleetCommitment(sha256, start, seat, layout, salt)`. */
export type CommitmentOf = (
  seat: number,
  layout: Layout,
  salt: string,
) => Promise<string>;

/** The fact for a `reveal` entry. Every device must work it out itself before it signs. */
export async function opens(
  commitmentOf: CommitmentOf,
  match: Match,
  seat: number,
  layout: Layout,
  salt: string,
): Promise<boolean> {
  return (await commitmentOf(seat, layout, salt)) === match.commitments[seat];
}

/**
 * The verdict worked out on this device alone, with every hash computed again. Also for a room that
 * ends while an opening is missing: `withheld` then names the seat that let the time limit pass.
 */
export async function verifyMatch(
  commitmentOf: CommitmentOf,
  match: Match,
  withheld: number | null = match.withheld,
): Promise<Verdict> {
  if (!match.end) throw new Error('Play has not ended');
  if (match.commitments.includes(null)) return noPlay;
  const openings = await Promise.all(
    match.openings.map(
      async (opening, seat) =>
        opening && {
          ...opening,
          matches: await opens(
            commitmentOf,
            match,
            seat,
            opening.layout,
            opening.salt,
          ),
        },
    ),
  );
  return judge({ ...match, openings, withheld });
}

/** Somebody left before both fleets were placed. */
export const noPlay: Verdict = {
  status: 'no-result',
  winners: [],
  claimed: [],
  faults: [],
};
