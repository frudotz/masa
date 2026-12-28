import { canonical } from '@masa/game-engine';
import type {
  FullState,
  GameModule,
  Json,
  Viewer,
  ViewState,
} from '@masa/game-sdk';

export type GameTrace<Config, InitFacts> = {
  readonly config: Config;
  readonly initializationFacts: InitFacts;
  readonly players: readonly string[];
  readonly steps: readonly {
    readonly actor: string;
    readonly action: unknown;
    readonly facts: unknown;
    readonly at: number;
  }[];
};

function equal(left: Json, right: Json, message: string): void {
  if (canonical(left) !== canonical(right)) throw new Error(message);
}

/** Run in any test runner. Supply legal traces and the roster for every game variant. */
export function gameConformance<
  S extends FullState & Json,
  A extends Json,
  E extends Json,
  V extends ViewState & Json,
  P extends Json,
  C extends Json,
  F extends Json,
>(
  game: GameModule<S, A, E, V, P, C, F>,
  trace: GameTrace<NoInfer<C>, NoInfer<F>>,
): void {
  const { config, initializationFacts, players, steps } = trace;
  const viewers: Viewer[] = [
    ...players.map((playerId): Viewer => ({ kind: 'player', playerId })),
    { kind: 'spectator' },
  ];
  let state = game.create(config, initializationFacts);
  equal(
    state,
    game.create(config, initializationFacts),
    'Non-deterministic initialization',
  );
  if (
    state.kind !== 'full' ||
    !players.every((seat) => game.hasPlayer(state, seat))
  )
    throw new Error('Incorrect initial roster or full-state discriminant');
  let views = viewers.map((viewer) => game.project(state, viewer));

  for (const step of steps) {
    const before = canonical(state);
    const context = { actor: step.actor };
    const action = game.validate(state, step.action, context);
    if (!action.ok)
      throw new Error('Conformance trace contains an invalid action');
    equal(
      action,
      game.validate(state, step.action, context),
      'Non-deterministic validation',
    );
    const event = game.decide(state, action.value, context, step.facts);
    if (!event.ok) throw new Error('Conformance trace contains invalid facts');
    equal(
      event,
      game.decide(state, action.value, context, step.facts),
      'Non-deterministic decision',
    );
    const next = game.reduce(state, event.value, step.at);
    equal(
      next,
      game.reduce(state, event.value, step.at),
      'Non-deterministic full reduction',
    );
    if (before !== canonical(state))
      throw new Error('Game mutated input state');

    views = viewers.map((viewer, index) => {
      const prior = views[index];
      if (prior?.kind !== 'view')
        throw new Error('Incorrect view discriminant');
      const priorBytes = canonical(prior);
      const projected = game.projectEvent(event.value, viewer);
      const replayed = game.reduceView(prior, projected, step.at);
      const expected = game.project(next, viewer);
      equal(replayed, expected, 'Projected replay differs from snapshot');
      if (priorBytes !== canonical(prior))
        throw new Error('Game mutated input view');
      return replayed;
    });
    state = next;
  }
}

/**
 * Run for every game with hidden information. `twin` is the same match as seen by `unaware`: it may
 * differ only in facts and actions these viewers must not learn. Everything they get must be equal.
 */
export function gameSecrecy<
  S extends FullState & Json,
  A extends Json,
  E extends Json,
  V extends ViewState & Json,
  P extends Json,
  C extends Json,
  F extends Json,
>(
  game: GameModule<S, A, E, V, P, C, F>,
  trace: GameTrace<NoInfer<C>, NoInfer<F>>,
  twin: GameTrace<NoInfer<C>, NoInfer<F>>,
  unaware: readonly Viewer[],
): void {
  if (trace.steps.length !== twin.steps.length || unaware.length === 0)
    throw new Error('Twin traces need equal length and at least one viewer');
  let differed = false;
  const run = ({ config, initializationFacts, steps }: typeof trace) => {
    const seen: Json[] = [];
    let state = game.create(config, initializationFacts);
    const hidden: Json[] = [state];
    const look = () => {
      for (const viewer of unaware) seen.push(game.project(state, viewer));
    };
    look();
    for (const { actor, action, facts, at } of steps) {
      const checked = game.validate(state, action, { actor });
      if (!checked.ok) throw new Error('Twin trace contains an invalid action');
      const event = game.decide(state, checked.value, { actor }, facts);
      if (!event.ok) throw new Error('Twin trace contains invalid facts');
      for (const viewer of unaware)
        seen.push(game.projectEvent(event.value, viewer));
      state = game.reduce(state, event.value, at);
      hidden.push(state);
      look();
    }
    return { seen, hidden };
  };
  const left = run(trace);
  const right = run(twin);
  left.hidden.forEach((state, index) => {
    if (canonical(state) !== canonical(right.hidden[index])) differed = true;
  });
  if (!differed) throw new Error('Twin traces hide nothing');
  left.seen.forEach((item, index) =>
    equal(item, right.seen[index]!, 'A viewer can tell hidden facts apart'),
  );
}
