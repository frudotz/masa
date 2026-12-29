import { readOptions } from '@masa/game-sdk';
import type { FullState, GameModule, Outcome, ViewState } from '@masa/game-sdk';
import {
  canMove,
  checkerCount,
  pipCount,
  legalTurns,
  other,
  playSteps,
  startPosition,
} from './moves';
import type { Dice, Move, Position, Seat, Step } from './moves';
import {
  backgammonOptions,
  defaultOptions,
  type BackgammonOptions,
} from './options';

/**
 * Includes opening dice. Only applies to scored matches. A safety net that keeps a match finite, far
 * beyond the 38 to 65 rolls of the measured games, not a rule that people should ever meet.
 */
export const gameRollLimit = 300;

export type BackgammonAction =
  { readonly type: 'roll' } | Move | { readonly type: 'resign' };
/** One authority die per seat at opening, two per playing roll, null otherwise. */
export type BackgammonFacts = number | Dice | null;
export type BackgammonConfig = {
  readonly players: readonly string[];
  readonly options?: BackgammonOptions;
};
export type BackgammonEvent = {
  readonly seat: Seat;
  readonly action: BackgammonAction;
  readonly rolled: BackgammonFacts;
};

export type BackgammonEnd = {
  readonly winner: Seat;
  readonly points: 1 | 2 | 3;
  readonly reason: 'borne-off' | 'roll-limit' | 'resignation';
};
type Match = Position & {
  readonly options?: BackgammonOptions;
  /** Present only in a match for points. */
  readonly series?: {
    readonly score: readonly [number, number];
    readonly rolls: number;
    readonly last: BackgammonEnd | null;
  };
  readonly players: readonly [string, string];
  readonly turn: Seat;
  /** Opening dice in seat order. Ties reset both values for the next attempt. */
  readonly opening: readonly [number | null, number | null];
  /** Playing dice awaiting a move. A blocked roll passes automatically. */
  readonly rolled: Dice | null;
  readonly end: BackgammonEnd | null;
};
export type BackgammonState = Match & FullState;
export type BackgammonView = Match & ViewState;

export const optionsOf = (match: Match): BackgammonOptions =>
  match.options ?? defaultOptions;

export const betweenGames = (match: Match): BackgammonEnd | null =>
  match.end ? null : (match.series?.last ?? null);

export const throwsPair = (match: Match): boolean =>
  !betweenGames(match) && match.opening[1] !== null;

function finish<M extends Match>(match: M, result: BackgammonEnd): M {
  if (!match.series) return { ...match, end: result };
  const { winner, points } = result;
  const score: [number, number] = [...match.series.score];
  score[winner] += points;
  return {
    ...match,
    turn: 0,
    series: { ...match.series, score, last: result },
    end: score[winner] >= optionsOf(match).target ? result : null,
  };
}

function atLimit<M extends Match>(match: M): M {
  if (!match.series || match.series.rolls < gameRollLimit) return match;
  const first = pipCount(match, 0);
  const second = pipCount(match, 1);
  // On a pip tie the parity of the score gives a deterministic tie-break.
  const tied =
    (match.series.score[0] + match.series.score[1]) % 2 === 0 ? 1 : 0;
  const winner = first === second ? tied : first < second ? 0 : 1;
  return finish(match, { winner, points: 1, reason: 'roll-limit' });
}

function bearOffPoints(
  match: Match,
  position: Position,
  winner: Seat,
): 1 | 2 | 3 {
  const loser = other(winner);
  if (position.off[loser] !== 0) return 1;
  if (match.series && optionsOf(match).mars === 3) {
    const home =
      winner === 0 ? position.board.slice(0, 6) : position.board.slice(-6);
    if (
      position.bar[loser] > 0 ||
      home.some((count) => (winner === 0 ? count < 0 : count > 0))
    )
      return 3;
  }
  return 2;
}

export function legalActions(
  match: BackgammonState | BackgammonView,
): BackgammonAction[] {
  if (match.end) return [];
  if (!match.rolled) return [{ type: 'roll' }];
  return legalTurns(match, match.turn, match.rolled).map(
    ({ action }) => action,
  );
}

const integerIn = (value: unknown, max: number): value is number =>
  typeof value === 'number' &&
  Number.isInteger(value) &&
  value >= 1 &&
  value <= max;
const isDie = (value: unknown): value is number => integerIn(value, 6);
const isDice = (value: unknown): value is Dice =>
  Array.isArray(value) &&
  value.length === 2 &&
  isDie(value[0]) &&
  isDie(value[1]);

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return (
    value !== null &&
    typeof value === 'object' &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}

function isStep(value: unknown): value is Step {
  return (
    isRecord(value) &&
    Object.keys(value).length === 3 &&
    Object.hasOwn(value, 'from') &&
    (value.from === 'bar' || integerIn(value.from, 24)) &&
    Object.hasOwn(value, 'to') &&
    (value.to === 'off' || integerIn(value.to, 24)) &&
    Object.hasOwn(value, 'die') &&
    isDie(value.die)
  );
}

type Checked = {
  readonly seat: Seat;
  readonly action: BackgammonAction;
  readonly position?: Position;
};
function check(match: Match, input: unknown, seat: number): Outcome<Checked> {
  const invalid = { ok: false, code: 'invalid-action' } as const;
  const illegal = { ok: false, code: 'illegal-action' } as const;
  if (match.end) return { ok: false, code: 'match-ended' };
  if (
    (seat !== 0 && seat !== 1) ||
    !isRecord(input) ||
    !Object.hasOwn(input, 'type')
  )
    return invalid;
  if (input.type === 'resign')
    return Object.keys(input).length === 1
      ? { ok: true, value: { seat, action: { type: 'resign' } } }
      : invalid;
  if (seat !== match.turn) return { ok: false, code: 'not-your-turn' };
  if (input.type === 'roll') {
    if (Object.keys(input).length !== 1) return invalid;
    return match.rolled
      ? illegal
      : { ok: true, value: { seat, action: { type: 'roll' } } };
  }
  if (
    input.type !== 'move' ||
    Object.keys(input).length !== 2 ||
    !Object.hasOwn(input, 'steps')
  )
    return invalid;
  const steps: unknown = input.steps;
  if (!Array.isArray(steps) || steps.length < 1 || steps.length > 4)
    return invalid;
  const path: Step[] = [];
  for (const step of steps) {
    if (!isStep(step)) return invalid;
    const { from, to, die } = step;
    path.push({ from, to, die });
  }
  if (!match.rolled) return illegal;
  const position = playSteps(match, seat, match.rolled, path);
  if (!position) return illegal;
  // Nothing is left to play after the last checker, so a winning turn needs no other die.
  if (position.off[seat] !== checkerCount) {
    const required = legalTurns(match, seat, match.rolled)[0]?.action.steps;
    if (
      path.length !== required?.length ||
      (path.length === 1 && path[0]!.die !== required[0]!.die)
    )
      return illegal;
  }
  return {
    ok: true,
    value: { seat, action: { type: 'move', steps: path }, position },
  };
}

function checkedFacts(
  match: Match,
  action: BackgammonAction,
  facts: unknown,
): Outcome<BackgammonFacts> {
  if (action.type !== 'roll' && facts === null)
    return { ok: true, value: null };
  if (action.type === 'roll') {
    if (!throwsPair(match) && isDie(facts)) return { ok: true, value: facts };
    if (throwsPair(match) && isDice(facts))
      return { ok: true, value: [facts[0], facts[1]] };
  }
  return { ok: false, code: 'invalid-facts' };
}

function apply<M extends Match>(match: M, event: BackgammonEvent): M {
  const checked = check(match, event.action, event.seat);
  if (!checked.ok) throw new Error('Invalid backgammon event');
  const { action, seat, position } = checked.value;
  const facts = checkedFacts(match, action, event.rolled);
  if (!facts.ok) throw new Error('Invalid backgammon facts');

  if (action.type === 'resign')
    return {
      ...match,
      rolled: null,
      end: { winner: other(seat), points: 1, reason: 'resignation' },
    };
  const rolled = facts.value;
  if (rolled !== null && match.series) {
    if (betweenGames(match))
      match = {
        ...match,
        ...startPosition(),
        opening: [null, null],
        series: { ...match.series, rolls: 0, last: null },
      };
    const series = match.series!;
    match = { ...match, series: { ...series, rolls: series.rolls + 1 } };
  }
  if (typeof rolled === 'number') {
    if (seat === 0) return { ...match, turn: 1, opening: [rolled, null] };
    const first = match.opening[0]!;
    if (first === rolled)
      return atLimit<M>({ ...match, turn: 0, opening: [null, null] });
    return atLimit<M>({
      ...match,
      turn: first > rolled ? 0 : 1,
      opening: [first, rolled],
    });
  }
  if (rolled)
    return canMove(match, seat, rolled)
      ? { ...match, rolled }
      : atLimit<M>({ ...match, turn: other(seat) });
  if (!position) throw new Error('Missing backgammon move');
  const next = { ...match, ...position, rolled: null, turn: other(seat) };
  if (position.off[seat] === checkerCount)
    return finish<M>(
      { ...next, turn: seat },
      {
        winner: seat,
        points: bearOffPoints(match, position, seat),
        reason: 'borne-off',
      },
    );
  return atLimit<M>(next);
}

export const backgammon: GameModule<
  BackgammonState,
  BackgammonAction,
  BackgammonEvent,
  BackgammonView,
  BackgammonEvent,
  BackgammonConfig,
  null
> = {
  manifest: {
    id: 'backgammon',
    version: 1,
    information: 'open',
    options: backgammonOptions,
  },
  create({ players, options }, facts) {
    const [first, second] = players;
    if (
      players.length !== 2 ||
      first === second ||
      ![first, second].every(
        (id) => typeof id === 'string' && id.length > 0 && id.length <= 128,
      )
    )
      throw new Error('Invalid player roster');
    if (facts !== null) throw new Error('Backgammon takes no initial facts');
    if (options !== undefined && !readOptions(backgammonOptions, options))
      throw new Error('Unknown options');
    return {
      kind: 'full',
      ...(options && { options: { ...options } }),
      ...(options &&
        options.target !== 1 && {
          series: { score: [0, 0], rolls: 0, last: null },
        }),
      players: [first!, second!],
      ...startPosition(),
      turn: 0,
      opening: [null, null],
      rolled: null,
      end: null,
    };
  },
  hasPlayer: (state, playerId) => state.players.includes(playerId),
  validate(state, input, { actor }) {
    const checked = check(state, input, state.players.indexOf(actor));
    return checked.ok ? { ok: true, value: checked.value.action } : checked;
  },
  decide(state, action, { actor }, facts) {
    const seat = state.players.indexOf(actor);
    if (seat !== 0 && seat !== 1) return { ok: false, code: 'invalid-action' };
    const checked = checkedFacts(state, action, facts);
    return checked.ok
      ? { ok: true, value: { seat, action, rolled: checked.value } }
      : checked;
  },
  reduce: apply,
  project: (state) => ({ ...state, kind: 'view' }),
  projectEvent: (event) => event,
  reduceView: apply,
  result: ({ end, players }) => end && { winners: [players[end.winner]] },
};
