import {
  cellName,
  matchOf,
  type Fault,
  type FleetView,
} from '@masa/game-fleet';
import type { GameUi, Outcome } from '../types';
import Final from './Final.svelte';
import Table from './Table.svelte';

/** The check after the match decides, never the answers alone. */
function outcome(view: FleetView): Outcome | null {
  const { end, verdict, commitments } = view;
  if (!verdict) return null;
  const { status, winners, faults } = verdict;
  const result = { winners, draw: false };
  const fault = faults[0] as Fault | undefined;

  switch (status) {
    case 'confirmed':
      return {
        ...result,
        reason:
          end?.reason === 'resigned'
            ? 'fleetEndResigned'
            : winners.length === 1
              ? 'fleetEndSunk'
              : 'fleetEndShared',
      };
    case 'awarded':
      return {
        ...result,
        about: fault!.seat,
        ...(fault!.kind === 'false-answer'
          ? {
              reason: 'fleetEndFalseAnswer',
              values: {
                cell: cellName(
                  matchOf(view).shots[1 - fault!.seat]![fault!.shot]!.cell,
                ),
              },
            }
          : { reason: 'fleetEndIllegalLayout' }),
      };
    case 'no-result':
      if (commitments.includes(null) || !fault)
        return { ...result, reason: 'fleetEndNoPlay' };
      return faults.length > 1
        ? { ...result, reason: 'fleetEndBothFaults' }
        : { ...result, reason: 'fleetEndNothingProven', about: fault.seat };
    case 'not-verified': {
      const closed = faults.find(
        ({ kind }) => kind === 'withheld' || kind === 'commitment-mismatch',
      );
      return {
        ...result,
        title: 'fleetUnverified',
        ...(closed
          ? {
              about: closed.seat,
              reason:
                closed.kind === 'withheld'
                  ? 'fleetEndWithheld'
                  : 'fleetEndMismatch',
            }
          : { reason: 'fleetEndUnopened' }),
      };
    }
  }
}

export const ui: GameUi = { Table, Final, outcome };
