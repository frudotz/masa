import { readOptions } from '@masa/game-sdk';
import type { FullState, GameModule, Outcome, ViewState } from '@masa/game-sdk';
import { isLayout, isLegalLayout, trueClaim, water } from './grid';
import type { Claim, Layout } from './grid';
import { defaultOptions, fleetOptions } from './options';
import type { FleetOptions } from './options';
import { claimsAllSunk, judge, noPlay, seats } from './verdict';
import type { Match } from './verdict';

/** Commitments, a shot and an answer for every cell and seat, and two openings. */
export const entryLimit = 2 + 2 * 2 * water.length + 2;

/** Stays on its owner's device until play has ended. */
export type Secret = {
  readonly layout: Layout;
  /** 32 random bytes in hex, from a cryptographic source, new for every match. */
  readonly salt: string;
};
export type FleetAction =
  | { readonly type: 'commit'; readonly commitment: string }
  | { readonly type: 'fire'; readonly cell: number }
  | { readonly type: 'answer'; readonly claim: Claim }
  | { readonly type: 'resign' }
  | { readonly type: 'reveal'; readonly layout: Layout; readonly salt: string }
  /** `seat` does not open its layout: its own statement, or a certified time limit. */
  | { readonly type: 'withhold'; readonly seat: number };

/**
 * - `commit`: the secret if this device holds it, null for a rival's commitment.
 * - `reveal`: whether the opening gives the commitment, see `opens`.
 * - `withhold` for the other seat: the certified time limit.
 * - null for everything else.
 */
export type FleetFacts = Secret | boolean | { readonly expired: number } | null;
export type FleetConfig = {
  readonly players: readonly string[];
  readonly options?: FleetOptions;
};
export type FleetEvent = {
  readonly actor: string;
  readonly action: FleetAction;
  /** Only for the owner. `projectEvent` removes it for everyone else. */
  readonly secret: Secret | null;
  /** Null unless the action is a reveal. */
  readonly matches: boolean | null;
};

/** On a player's device `secrets` holds only that player's own. Against a bot it holds both. */
export type FleetState = Match &
  FullState & { readonly secrets: readonly (Secret | null)[] };
export type FleetView = Omit<Match, 'shots'> &
  ViewState & {
    /**
     * `Match.shots` as one text per seat, three characters a shot: the cell in two digits, then `m`,
     * `h`, `s`, or `?` while the answer is due. As objects, 200 shots break the wire limits for
     * list length and relay frames. Read it with `matchOf`.
     */
    readonly shots: readonly string[];
    /** The viewer's seat, null for a spectator. */
    readonly seat: number | null;
    /** The viewer's own secret, null if the authority does not hold it. */
    readonly own: Secret | null;
  };

const claimOf = { m: 'miss', h: 'hit', s: 'sunk', '?': null } as const;

const packShots = (shots: Match['shots']): string[] =>
  shots.map((list) =>
    list
      .map(
        ({ cell, claim }) =>
          String(cell).padStart(2, '0') + (claim?.[0] ?? '?'),
      )
      .join(''),
  );

/** The public match in a view, for `duty`, `targets`, `chooseShot`, `verifyMatch` and the others. */
export function matchOf(view: FleetView): Match {
  const { options, players, commitments, end, openings, withheld, verdict } =
    view;
  const shots = view.shots.map((text) => {
    if (!/^(?:\d\d[mhs?])*$/.test(text)) throw new Error('Invalid fleet view');
    return (text.match(/.../g) ?? []).map((shot) => ({
      cell: Number(shot.slice(0, 2)),
      claim: claimOf[shot[2] as keyof typeof claimOf],
    }));
  });
  return {
    ...(options && { options }),
    players,
    commitments,
    shots,
    end,
    openings,
    withheld,
    verdict,
  };
}

export type Duty = {
  readonly phase: 'placing' | 'fire' | 'answer' | 'opening' | 'over';
  /** Seats that have something to do now. */
  readonly seats: readonly number[];
};

/** Nothing is left to shoot at, by the answers or because every cell is used. */
const isDone = (shots: Match['shots'][number]) =>
  claimsAllSunk(shots) || shots.length === water.length;

/**
 * How many turns a seat has finished, its last shot being answered. A turn is one shot, or where a
 * hit brings another one, all shots up to a miss or until nothing is left.
 */
function turnsOver(match: Match, seat: number): number {
  const shots = match.shots[seat]!;
  if ((match.options ?? defaultOptions).hit === 'pass') return shots.length;
  const misses = shots.filter(({ claim }) => claim === 'miss').length;
  return shots.at(-1)?.claim !== 'miss' && isDone(shots) ? misses + 1 : misses;
}

/** Who has to do what. Resigning and withholding are not listed. */
export function duty(match: Match): Duty {
  const missing = (items: readonly unknown[]) =>
    seats.filter((seat) => items[seat] === null);
  if (match.verdict) return { phase: 'over', seats: [] };
  if (match.end) return { phase: 'opening', seats: missing(match.openings) };
  if (match.commitments.includes(null))
    return { phase: 'placing', seats: missing(match.commitments) };
  const shooter = seats.find(
    (seat) => match.shots[seat]!.at(-1)?.claim === null,
  );
  if (shooter !== undefined) return { phase: 'answer', seats: [1 - shooter] };
  const next = turnsOver(match, 0) === turnsOver(match, 1) ? 0 : 1;
  return { phase: 'fire', seats: [next] };
}

/** Cells this seat has not shot at yet. */
export function targets(match: Match, seat: number): number[] {
  const fired = new Set(match.shots[seat]!.map(({ cell }) => cell));
  return water.filter((cell) => !fired.has(cell));
}

/** The true answer to the shot that waits for one, from the layout on the owner's device. */
export function answerFrom(match: Match, layout: Layout): Claim | null {
  const { phase, seats: due } = duty(match);
  if (phase !== 'answer') return null;
  const cells = match.shots[1 - due[0]!]!.map(({ cell }) => cell);
  return trueClaim(layout, cells.slice(0, -1), cells.at(-1)!);
}

const commitmentPattern = /^masa-json-i1-sha256-v1:[0-9a-f]{64}$/;
const saltPattern = /^[0-9a-f]{64}$/;
const seatOf = (match: Pick<Match, 'players'>, actor: string) =>
  match.players.indexOf(actor);
const isSalt = (value: unknown): value is string =>
  typeof value === 'string' && saltPattern.test(value);
const isObject = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' &&
  value !== null &&
  Object.getPrototypeOf(value) === Object.prototype;

function check(
  match: Match,
  input: unknown,
  seat: number,
  held: Secret | null,
): Outcome<FleetAction> {
  const invalid = { ok: false, code: 'invalid-action' } as const;
  const illegal = { ok: false, code: 'illegal-action' } as const;
  if (match.verdict) return { ok: false, code: 'match-ended' };
  if (!isObject(input) || !match.players[seat]) return invalid;
  const { phase, seats: due } = duty(match);
  const playing = phase === 'fire' || phase === 'answer';
  const fields = Object.keys(input).length;

  switch (input.type) {
    case 'commit': {
      const { commitment } = input;
      if (
        fields !== 2 ||
        typeof commitment !== 'string' ||
        !commitmentPattern.test(commitment)
      )
        return invalid;
      return phase === 'placing' && due.includes(seat)
        ? { ok: true, value: { type: 'commit', commitment } }
        : illegal;
    }
    case 'fire': {
      const cell = water.find((item) => item === input.cell);
      if (fields !== 2 || cell === undefined) return invalid;
      if (playing && !due.includes(seat))
        return { ok: false, code: 'not-your-turn' };
      return phase === 'fire' && targets(match, seat).includes(cell)
        ? { ok: true, value: { type: 'fire', cell } }
        : illegal;
    }
    case 'answer': {
      const { claim } = input;
      if (
        fields !== 2 ||
        (claim !== 'miss' && claim !== 'hit' && claim !== 'sunk')
      )
        return invalid;
      if (playing && !due.includes(seat))
        return { ok: false, code: 'not-your-turn' };
      // Guards an honest device against its own mistakes. A rival's answer cannot be checked yet.
      return phase === 'answer' &&
        (!held || claim === answerFrom(match, held.layout))
        ? { ok: true, value: { type: 'answer', claim } }
        : illegal;
    }
    case 'resign':
      if (fields !== 1) return invalid;
      return match.end ? illegal : { ok: true, value: { type: 'resign' } };
    case 'reveal': {
      const { layout, salt } = input;
      if (fields !== 3 || !isLayout(layout) || !isSalt(salt)) return invalid;
      return phase === 'opening' && due.includes(seat)
        ? { ok: true, value: { type: 'reveal', layout, salt } }
        : illegal;
    }
    case 'withhold': {
      const absent = seats.find((item) => item === input.seat);
      if (fields !== 2 || absent === undefined) return invalid;
      // Only a player who has opened may close the match over the other one.
      return phase === 'opening' &&
        due.includes(absent) &&
        (absent === seat || match.openings[seat] !== null)
        ? { ok: true, value: { type: 'withhold', seat: absent } }
        : illegal;
    }
    default:
      return invalid;
  }
}

/** Play stops only after a full round, so both seats have had the same number of turns. */
function afterAnswer<M extends Match>(match: M): M {
  if (turnsOver(match, 0) !== turnsOver(match, 1)) return match;
  const sunk = match.shots.some(claimsAllSunk);
  return match.shots.some(isDone)
    ? { ...match, end: { reason: sunk ? 'sunk' : 'no-targets', seat: null } }
    : match;
}

const replace = <T>(items: readonly T[], index: number, value: T): T[] =>
  items.map((item, at) => (at === index ? value : item));

function apply<M extends Match>(
  match: M,
  { actor, action: input, secret, matches }: FleetEvent,
  held: Secret | null,
): M {
  const seat = seatOf(match, actor);
  const checked = check(match, input, seat, held);
  if (
    !checked.ok ||
    (checked.value.type === 'reveal'
      ? typeof matches !== 'boolean'
      : matches !== null) ||
    (secret !== null && (checked.value.type !== 'commit' || !isSecret(secret)))
  )
    // Says nothing about the layout: this text may reach a log.
    throw new Error('Invalid fleet event');
  const action = checked.value;

  switch (action.type) {
    case 'commit':
      return {
        ...match,
        commitments: replace(match.commitments, seat, action.commitment),
      };
    case 'fire': {
      const shot = { cell: action.cell, claim: null };
      return {
        ...match,
        shots: replace(match.shots, seat, [...match.shots[seat]!, shot]),
      };
    }
    case 'answer': {
      const received = match.shots[1 - seat]!;
      const shot = { cell: received.at(-1)!.cell, claim: action.claim };
      return afterAnswer({
        ...match,
        shots: replace(match.shots, 1 - seat, [...received.slice(0, -1), shot]),
      });
    }
    case 'resign':
      return {
        ...match,
        end: { reason: 'resigned', seat },
        verdict: match.commitments.includes(null) ? noPlay : null,
      };
    case 'reveal': {
      const { layout, salt } = action;
      const next = {
        ...match,
        openings: replace(match.openings, seat, {
          layout,
          salt,
          matches: matches!,
        }),
      };
      return next.openings.includes(null)
        ? next
        : { ...next, verdict: judge(next) };
    }
    case 'withhold': {
      const next = { ...match, withheld: action.seat };
      return { ...next, verdict: judge(next) };
    }
  }
}

function isSecret(value: unknown): value is Secret {
  return (
    isObject(value) &&
    Object.keys(value).length === 2 &&
    isSalt(value.salt) &&
    isLayout(value.layout) &&
    isLegalLayout(value.layout)
  );
}

function provenBy(action: FleetAction, seat: number, facts: unknown): boolean {
  switch (action.type) {
    case 'commit':
      return facts === null || isSecret(facts);
    case 'reveal':
      return typeof facts === 'boolean';
    case 'withhold':
      return action.seat === seat
        ? facts === null
        : isObject(facts) &&
            Object.keys(facts).length === 1 &&
            facts.expired === action.seat;
    default:
      return facts === null;
  }
}

export const fleet: GameModule<
  FleetState,
  FleetAction,
  FleetEvent,
  FleetView,
  FleetEvent,
  FleetConfig,
  null
> = {
  manifest: {
    id: 'fleet',
    version: 1,
    information: 'hidden',
    options: fleetOptions,
  },

  create({ players, options }, facts) {
    if (
      players.length !== 2 ||
      players[0] === players[1] ||
      ![...players].every(
        (id) => typeof id === 'string' && id.length > 0 && id.length <= 128,
      )
    )
      throw new Error('Invalid player roster');
    if (options && !readOptions(fleetOptions, options))
      throw new Error('Unknown options');
    if (facts !== null) throw new Error('The fleet takes no initial facts');
    return {
      kind: 'full',
      ...(options && { options: { ...options } }),
      players: [...players],
      commitments: [null, null],
      shots: [[], []],
      end: null,
      openings: [null, null],
      withheld: null,
      verdict: null,
      secrets: [null, null],
    };
  },

  hasPlayer: (state, playerId) => state.players.includes(playerId),

  validate(state, input, { actor }) {
    const seat = seatOf(state, actor);
    return check(state, input, seat, state.secrets[seat] ?? null);
  },

  decide(state, action, { actor }, facts) {
    if (!provenBy(action, seatOf(state, actor), facts))
      return { ok: false, code: 'invalid-facts' };
    return {
      ok: true,
      value: {
        actor,
        action,
        secret: action.type === 'commit' ? (facts as Secret | null) : null,
        matches: action.type === 'reveal' ? (facts as boolean) : null,
      },
    };
  },

  reduce(state, event) {
    const { secret } = event;
    const seat = seatOf(state, event.actor);
    const next = apply(state, event, state.secrets[seat] ?? null);
    return secret
      ? { ...next, secrets: replace(next.secrets, seat, secret) }
      : next;
  },

  // Lists every public field, so that a new private one cannot slip through.
  project(state, viewer) {
    const seat = viewer.kind === 'player' ? seatOf(state, viewer.playerId) : -1;
    return {
      kind: 'view',
      ...(state.options && { options: state.options }),
      players: state.players,
      commitments: state.commitments,
      shots: packShots(state.shots),
      end: state.end,
      openings: state.openings,
      withheld: state.withheld,
      verdict: state.verdict,
      seat: seat < 0 ? null : seat,
      own: state.secrets[seat] ?? null,
    };
  },

  projectEvent(event, viewer) {
    const { actor, action, secret, matches } = event;
    const owner = viewer.kind === 'player' && viewer.playerId === actor;
    return { actor, action, secret: owner ? secret : null, matches };
  },

  reduceView(view, event) {
    const owner = seatOf(view, event.actor) === view.seat;
    const next = apply(matchOf(view), event, owner ? view.own : null);
    return {
      ...next,
      kind: 'view',
      shots: packShots(next.shots),
      seat: view.seat,
      own: owner && event.secret ? event.secret : view.own,
    };
  },

  result: ({ verdict, players }) =>
    verdict && { winners: verdict.winners.map((seat) => players[seat]!) },
};
