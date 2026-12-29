export type Seat = 0 | 1;
export type Dice = readonly [number, number];
export type Position = {
  /** Points 1–24, indexed from 0. Positive counts belong to seat 0. */
  readonly board: readonly number[];
  readonly bar: readonly [number, number];
  readonly off: readonly [number, number];
};
export type Step = {
  readonly from: number | 'bar';
  readonly to: number | 'off';
  readonly die: number;
};
export type Move = { readonly type: 'move'; readonly steps: readonly Step[] };

export const checkerCount = 15;
export const other = (seat: Seat): Seat => (seat === 0 ? 1 : 0);
export const distance = (seat: Seat, point: number): number =>
  seat === 0 ? point : 25 - point;

export function startPosition(): Position {
  const board = Array<number>(24).fill(0);
  for (const [point, count] of [
    [24, 2],
    [13, 5],
    [8, 3],
    [6, 5],
  ] as const) {
    board[point - 1] = count;
    board[24 - point] = -count;
  }
  return { board, bar: [0, 0], off: [0, 0] };
}

function farthest(position: Position, seat: Seat): number {
  if (position.bar[seat]) return 25;
  const index =
    seat === 0
      ? position.board.findLastIndex((count) => count > 0)
      : position.board.findIndex((count) => count < 0);
  return index === -1 ? 0 : distance(seat, index + 1);
}

function destination(
  position: Position,
  seat: Seat,
  from: Step['from'],
  die: number,
  far: number,
): Step['to'] | null {
  const own = seat === 0 ? 1 : -1;
  if (from === 'bar') {
    if (!position.bar[seat]) return null;
  } else if (position.bar[seat] || !(position.board[from - 1]! * own > 0)) {
    return null;
  }

  const start = from === 'bar' ? 25 : distance(seat, from);
  const remaining = start - die;
  if (remaining <= 0)
    return far <= 6 && (remaining === 0 || start === far) ? 'off' : null;
  const to = distance(seat, remaining);
  return position.board[to - 1]! * own >= -1 ? to : null;
}

/** A roll passes only if neither die can start a legal turn. */
export function canMove(position: Position, seat: Seat, dice: Dice): boolean {
  const far = farthest(position, seat);
  return dice.some((die) =>
    position.bar[seat]
      ? destination(position, seat, 'bar', die, far) !== null
      : position.board.some(
          (_, index) =>
            destination(position, seat, index + 1, die, far) !== null,
        ),
  );
}

function advance(position: Position, seat: Seat, { from, to }: Step): Position {
  const board = [...position.board];
  const bar: [number, number] = [...position.bar];
  const off: [number, number] = [...position.off];
  const own = seat === 0 ? 1 : -1;
  if (from === 'bar') bar[seat]--;
  else board[from - 1] = board[from - 1]! - own;
  if (to === 'off') off[seat]++;
  else if (board[to - 1] === -own) {
    bar[other(seat)]++;
    board[to - 1] = own;
  } else board[to - 1] = board[to - 1]! + own;
  return { board, bar, off };
}

type Partial = { readonly position: Position; readonly left: number[] };
function replay(
  position: Position,
  seat: Seat,
  dice: Dice,
  steps: readonly Step[],
): Partial | null {
  const available =
    dice[0] === dice[1] ? Array<number>(4).fill(dice[0]) : [...dice];
  for (const step of steps) {
    const index = available.indexOf(step.die);
    if (
      index === -1 ||
      destination(
        position,
        seat,
        step.from,
        step.die,
        farthest(position, seat),
      ) !== step.to
    )
      return null;
    available.splice(index, 1);
    position = advance(position, seat, step);
  }
  return { position, left: available };
}

/** Replays the requested order, including any intermediate hits. */
export function playSteps(
  position: Position,
  seat: Seat,
  dice: Dice,
  steps: readonly Step[],
): Position | null {
  return replay(position, seat, dice, steps)?.position ?? null;
}

type Candidate = { readonly action: Move; readonly position: Position };

function key({ board, bar, off }: Position): string {
  return `${board.join(',')};${bar.join(',')};${off.join(',')}`;
}

/** One ordered play per end position. Prefer more dice, then the higher single die.
 * Within that priority, visit high-die-first orders and ascending board points first.
 */
export function legalTurns(
  position: Position,
  seat: Seat,
  dice: Dice,
): Candidate[] {
  const high = Math.max(...dice);
  const low = Math.min(...dice);
  const orders =
    high === low
      ? [[high, high, high, high]]
      : [
          [high, low],
          [low, high],
        ];
  const best = new Map<string, Candidate>();
  let priority = 0;
  for (const order of orders) {
    const visited = order.map(() => new Set<string>());
    const steps: Step[] = [];
    function visit(current: Position): void {
      const die = order[steps.length];
      const currentKey = key(current);
      if (die !== undefined) {
        const seen = visited[steps.length]!;
        if (seen.has(currentKey)) return;
        seen.add(currentKey);
        const far = farthest(current, seat);
        let continued = false;
        function tryFrom(from: Step['from']): void {
          const to = destination(current, seat, from, die!, far);
          if (to === null) return;
          const step = { from, to, die: die! };
          continued = true;
          steps.push(step);
          visit(advance(current, seat, step));
          steps.pop();
        }
        if (current.bar[seat]) tryFrom('bar');
        else for (let from = 1; from <= 24; from++) tryFrom(from);
        if (continued) return;
      }
      if (steps.length === 0) return;
      const rank = steps.length * 7 + (steps.length === 1 ? steps[0]!.die : 0);
      if (rank < priority) return;
      if (rank > priority) {
        priority = rank;
        best.clear();
      }
      if (!best.has(currentKey))
        best.set(currentKey, {
          action: { type: 'move', steps: [...steps] },
          position: current,
        });
    }
    visit(position);
  }
  return [...best.values()];
}

/** What one more die can do, whether or not the whole turn can still be completed. */
function singleSteps({ position, left }: Partial, seat: Seat): Step[] {
  const far = farthest(position, seat);
  const starts: Step['from'][] = position.bar[seat]
    ? ['bar']
    : position.board.map((_, index) => index + 1);
  return [...new Set(left)].flatMap((die) =>
    starts.flatMap((from) => {
      const to = destination(position, seat, from, die, far);
      return to === null ? [] : [{ from, to, die }];
    }),
  );
}

function after({ position, left }: Partial, seat: Seat, step: Step): Partial {
  const rest = [...left];
  rest.splice(rest.indexOf(step.die), 1);
  return { position: advance(position, seat, step), left: rest };
}

/** Whether `count` more dice can be played, or the last checker borne off on the way. */
function reaches(
  now: Partial,
  seat: Seat,
  count: number,
  dead: Set<string>,
): boolean {
  const missing = checkerCount - now.position.off[seat];
  if (missing === 0 || count === 0) return true;
  // Without enough dice to win or to go on there is nothing to look for.
  if (count > now.left.length && missing > now.left.length) return false;
  const seen = `${now.left.join()};${count};${key(now.position)}`;
  if (dead.has(seen)) return false;
  if (
    singleSteps(now, seat).some((step) =>
      reaches(after(now, seat, step), seat, count - 1, dead),
    )
  )
    return true;
  dead.add(seen);
  return false;
}

/**
 * The steps that may follow `steps` in this turn: each still leads to a turn that the rules
 * accept. The list is empty when the turn is complete, blocked, or `steps` cannot be played.
 */
export function nextSteps(
  position: Position,
  seat: Seat,
  dice: Dice,
  steps: readonly Step[] = [],
): Step[] {
  const now = replay(position, seat, dice, steps);
  const required = legalTurns(position, seat, dice)[0]?.action.steps;
  if (!now || !required || now.position.off[seat] === checkerCount) return [];
  const due = required.length - steps.length;
  const dead = new Set<string>();
  return singleSteps(now, seat).filter((step) => {
    const next = after(now, seat, step);
    if (next.position.off[seat] === checkerCount) return true;
    // A lone step has to use the die that the rules ask for, unless it wins.
    if (due < 1 || (required.length === 1 && step.die !== required[0]!.die))
      return false;
    return reaches(next, seat, due - 1, dead);
  });
}

/** Pips to go: what the dice still have to add up to. */
export function pipCount({ board, bar }: Position, seat: Seat): number {
  const own = seat === 0 ? 1 : -1;
  return board.reduce(
    (sum, count, index) =>
      count * own > 0 ? sum + count * own * distance(seat, index + 1) : sum,
    25 * bar[seat],
  );
}
