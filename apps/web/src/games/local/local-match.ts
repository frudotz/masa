import type { FullState, GameModule, Json, ViewState } from '@masa/game-sdk';
import type { MatchFeed, MatchFrame } from '../feed';
import type { ActResult, TableEvent } from '../types';

/** What this driver needs to know about a game besides its rules. */
export interface LocalGame<
  State extends FullState & Json,
  Action extends Json,
  Event extends Json,
  View extends ViewState & Json,
  Projected extends Json,
  Init extends Json,
> {
  readonly module: GameModule<
    State,
    Action,
    Event,
    View,
    Projected,
    { readonly players: readonly string[] },
    Init
  >;
  readonly init: () => Init;
  /** Randomness and other facts for one checked action. */
  readonly facts: (state: State, action: Action) => unknown;
  /** Null when this player has nothing to do. */
  readonly bot: (view: View, player: string) => Action | null;
  /** Seats that can act now; with several people on this device the first one is played. */
  readonly due: (state: State) => readonly number[];
}

export interface LocalOptions {
  readonly players: number;
  /** Seat of the person here, or `shared` when all seats are played on this device. */
  readonly seat: number | 'shared';
  /** Pause before a bot acts, in milliseconds. */
  readonly pace: number;
}

const keptEvents = 24;

/** A whole match in memory: the real rules, bots on the other seats, nothing on the network. */
export function playLocally<
  State extends FullState & Json,
  Action extends Json,
  Event extends Json,
  View extends ViewState & Json,
  Projected extends Json,
  Init extends Json,
>(
  game: LocalGame<State, Action, Event, View, Projected, Init>,
  { players: count, seat: own, pace }: LocalOptions,
): MatchFeed {
  const { module } = game;
  const players = Array.from({ length: count }, (_, i) => `seat-${i}`);
  let state = module.create({ players }, game.init());
  let revision = 0;
  let shown = 0;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let events: TableEvent<Projected>[] = [];
  let lastSeat = 0;
  const listeners = new Set<(frame: MatchFrame) => void>();

  const seatHere = (): number => {
    if (own !== 'shared') return own;
    lastSeat = game.due(state)[0] ?? lastSeat;
    return lastSeat;
  };
  const viewer = (seat: number) =>
    ({ kind: 'player', playerId: players[seat]! }) as const;
  const frame = (): MatchFrame => {
    const seat = seatHere();
    return {
      view: module.project(state, viewer(seat)),
      seat,
      events,
      busy: false,
    };
  };
  const tell = () => {
    const now = frame();
    for (const listener of listeners) listener(now);
  };

  function submit(seat: number, input: unknown): ActResult {
    const context = { actor: players[seat]! };
    const checked = module.validate(state, input, context);
    if (!checked.ok) return checked;
    const decided = module.decide(
      state,
      checked.value,
      context,
      game.facts(state, checked.value),
    );
    if (!decided.ok) return decided;
    // Projected before the change, like the engine does it for every viewer.
    const event = module.projectEvent(decided.value, viewer(seatHere()));
    state = module.reduce(state, decided.value, 0);
    revision++;
    events = [...events.slice(1 - keptEvents), { revision, event }];
    tell();
    plan();
    return { ok: true };
  }

  /** The next bot acts once the table has shown everything, after a moment to follow it. */
  function plan(): void {
    clearTimeout(timer);
    if (stopped || own === 'shared' || shown < revision) return;
    timer = setTimeout(() => {
      for (let seat = 0; seat < count; seat++) {
        if (seat === own) continue;
        const action = game.bot(
          module.project(state, viewer(seat)),
          players[seat]!,
        );
        if (action !== null && submit(seat, action).ok) return;
      }
    }, pace);
  }

  plan();
  return {
    subscribe(listener) {
      listeners.add(listener);
      listener(frame());
      return () => listeners.delete(listener);
    },
    act: async (intent) =>
      stopped ? { ok: false, code: 'match-ended' } : submit(seatHere(), intent),
    shown(at) {
      shown = Math.max(shown, at);
      plan();
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
      listeners.clear();
    },
  };
}

/** A fair number from 0 to `sides - 1`, from the browser's cryptographic source. */
export function randomBelow(sides: number): number {
  const limit = Math.floor(2 ** 32 / sides) * sides;
  const buffer = new Uint32Array(1);
  do crypto.getRandomValues(buffer);
  while (buffer[0]! >= limit);
  return buffer[0]! % sides;
}
