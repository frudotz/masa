import { fleetCommitment } from '@masa/protocol';
import { createHash } from 'node:crypto';
import { answerFrom, duty, fleet } from './game';
import type { FleetAction, FleetFacts, FleetState } from './game';
import { size } from './grid';
import type { Claim, Layout } from './grid';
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

/** Placements as `'A1 D1 G1 A4 A7'`, each with an optional turn: `H4/1`. */
export const layout = (list: string): Layout =>
  list.split(' ').map((item) => {
    const [at, turn] = item.split('/');
    return { at: cell(at!), turn: Number(turn ?? 0) };
  });

/** Drawn by hand; see the pictures in docs/rules/fleet.md. */
export const west = layout('A1 D1 G1 A4 A7');
export const westCells = cells(
  'A1 B1 D1 D2 E2 G1 H1 G2 H2 A4 B4 C4 B5 A7 C7 A8 B8 C8',
);
export const east = layout('H4/1 F7 A1 D1/2 B5/1');
export const eastCells = cells(
  'H4 H5 F7 F8 G8 A1 B1 A2 B2 E1 D2 E2 F2 B5 C5 B6 B7 C7',
);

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

export const begin = () => fleet.create({ players: names }, null);

/** Both fleets committed. The state holds no secret, like a device that sees two rivals. */
export async function placed(
  layouts: readonly Layout[] = [west, east],
): Promise<FleetState> {
  let state = begin();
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
