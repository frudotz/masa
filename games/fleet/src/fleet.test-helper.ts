import { fleetCommitment } from '@masa/protocol';
import { createHash } from 'node:crypto';
import { answerFrom, duty, fleet } from './game';
import type { FleetAction, FleetFacts, FleetState } from './game';
import { size } from './grid';
import type { Claim, Layout } from './grid';
import type { FleetOptions } from './options';
import type { CommitmentOf } from './verdict';

export const names = ['ada', 'bora'] as const;
export const spectator = { kind: 'spectator' } as const;
export const player = (playerId: string) =>
  ({ kind: 'player', playerId }) as const;

export const sha256 = async (bytes: Uint8Array) =>
  new Uint8Array(createHash('sha256').update(bytes).digest());
export const start = `masa-json-i1-sha256-v1:${'5'.repeat(64)}`;
export const commitmentOf: CommitmentOf = (seat, layout, salt) =>
  fleetCommitment(sha256, start, seat, layout, salt);
export const salts = ['a1'.repeat(32), 'b2'.repeat(32)] as const;
/** For tests that never open a layout: rules treat a commitment as opaque text. */
export const opaque = `masa-json-i1-sha256-v1:${'0'.repeat(64)}`;

export const cell = (name: string) =>
  name.charCodeAt(0) - 65 + (Number(name.slice(1)) - 1) * size;
export const cells = (list: string) => list.split(' ').map(cell);

/** Placements as `'A1 G1/d A3 J1/d F5/d'`: `/d` for down, otherwise across. */
export const layout = (list: string): Layout =>
  list.split(' ').map((item) => {
    const [at, down] = item.split('/');
    return { at: cell(at!), direction: down ? 'down' : 'across' };
  });

/** Drawn by hand; see the pictures in docs/rules/fleet.md. */
export const west = layout('A1 G1/d A3 J1/d F5/d');
export const westCells = cells(
  'A1 B1 C1 D1 E1 G1 G2 G3 G4 A3 B3 C3 J1 J2 J3 F5 F6',
);
export const east = layout('J6/d B3 G5/d A8 A1');
export const eastCells = cells(
  'J6 J7 J8 J9 J10 B3 C3 D3 E3 G5 G6 G7 A8 B8 C8 A1 B1',
);
/** The east fleet with corvette and minelayer in each other's place. */
export const eastSwapped = layout('J6/d B3 A8 G5/d A1');

export function act(
  state: FleetState,
  seat: number,
  action: FleetAction | object,
  facts: FleetFacts = null,
): FleetState {
  const context = { actor: state.players[seat]! };
  const checked = fleet.validate(state, action, context);
  if (!checked.ok) throw new Error(checked.code);
  const event = fleet.decide(state, checked.value, context, facts);
  if (!event.ok) throw new Error(event.code);
  return fleet.reduce(state, event.value, 0);
}

export const begin = (options?: FleetOptions) =>
  fleet.create({ players: names, ...(options && { options }) }, null);

/** Both fleets committed. The state holds no secret, like a device that sees two rivals. */
export async function placed(
  layouts: readonly Layout[] = [west, east],
  options?: FleetOptions,
): Promise<FleetState> {
  let state = begin(options);
  for (const seat of [0, 1])
    state = act(state, seat, {
      type: 'commit',
      commitment: await commitmentOf(seat, layouts[seat]!, salts[seat]!),
    });
  return state;
}

/** One shot and its answer: true for `layouts` unless a false one is given. */
export function shoot(
  state: FleetState,
  target: number,
  layouts: readonly Layout[],
  claim?: Claim,
): FleetState {
  const seat = duty(state).seats[0]!;
  const fired = act(state, seat, { type: 'fire', cell: target });
  return act(fired, 1 - seat, {
    type: 'answer',
    claim: claim ?? answerFrom(fired, layouts[1 - seat]!)!,
  });
}

export async function reveal(
  state: FleetState,
  seat: number,
  opened: Layout,
  salt: string = salts[seat]!,
): Promise<FleetState> {
  const matches =
    (await commitmentOf(seat, opened, salt)) === state.commitments[seat];
  return act(state, seat, { type: 'reveal', layout: opened, salt }, matches);
}

export async function revealBoth(
  state: FleetState,
  layouts: readonly Layout[] = [west, east],
): Promise<FleetState> {
  return reveal(await reveal(state, 0, layouts[0]!), 1, layouts[1]!);
}

/** Seeded test randomness: an integer from 0 up to `sides`. */
export function generator(seed: number): (sides: number) => number {
  let state = seed;
  return (sides) => {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0;
    return (state >>> 8) % sides;
  };
}
