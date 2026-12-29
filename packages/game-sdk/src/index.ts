export type Json =
  | null
  | boolean
  | number
  | string
  | readonly Json[]
  | { readonly [key: string]: Json };

export type Reducer<State, Event> = (state: State, event: Event) => State;

export type Viewer =
  | { readonly kind: 'player'; readonly playerId: string }
  | { readonly kind: 'spectator' };
export type Context = { readonly actor: string };
export type GameError =
  | 'invalid-action'
  | 'not-your-turn'
  | 'illegal-action'
  | 'match-ended'
  | 'invalid-facts';
export type Rejected<Code extends string> = {
  readonly ok: false;
  readonly code: Code;
};
export type Outcome<T, Code extends string = GameError> =
  { readonly ok: true; readonly value: T } | Rejected<Code>;

export type FullState = { readonly kind: 'full' };
export type ViewState = { readonly kind: 'view' };
/** Everyone who shares the win. A draw names all players in it; nobody won an empty list. */
export type GameResult = { readonly winners: readonly string[] };
/**
 * One difference between house rules that players choose before a match: plain data next to the
 * rules. See docs/rules/OPTIONS.md.
 */
export type GameOption = {
  readonly id: string;
  readonly values: readonly OptionValue[];
  readonly default: OptionValue;
};
export type OptionValue = string | number;
/** One value for every option of a game. */
export type Options = { readonly [id: string]: OptionValue };
export type Manifest = {
  readonly id: string;
  readonly version: number;
  readonly information: 'open' | 'hidden';
  readonly options?: readonly GameOption[];
};

export const defaultsOf = (known: readonly GameOption[]): Options =>
  Object.fromEntries(known.map(({ id, default: value }) => [id, value]));

/** The choice if it names every known option once, with an allowed value, and nothing else. */
export function readOptions(
  known: readonly GameOption[],
  input: unknown,
): Options | null {
  if (typeof input !== 'object' || input === null || Array.isArray(input))
    return null;
  if (Reflect.ownKeys(input).length !== known.length) return null;
  const read: [string, OptionValue][] = [];
  for (const { id, values } of known) {
    const value = Object.getOwnPropertyDescriptor(input, id)?.value as unknown;
    const allowed = values.find((item) => Object.is(item, value));
    if (allowed === undefined) return null;
    read.push([id, allowed]);
  }
  return Object.fromEntries(read);
}

/** Randomness and time are supplied as explicit authority facts. All methods must be pure. */
export interface GameModule<
  State extends FullState & Json,
  Action extends Json,
  Event extends Json,
  View extends ViewState & Json,
  ProjectedEvent extends Json,
  Config extends Json,
  InitFacts extends Json,
> {
  readonly manifest: Manifest;
  create(config: Config, facts: InitFacts): State;
  hasPlayer(state: State, playerId: string): boolean;
  validate(state: State, input: unknown, context: Context): Outcome<Action>;
  decide(
    state: State,
    action: Action,
    context: Context,
    facts: unknown,
  ): Outcome<Event>;
  reduce(state: State, event: Event, at: number): State;
  project(state: State, viewer: Viewer): View;
  projectEvent(event: Event, viewer: Viewer): ProjectedEvent;
  reduceView(view: View, event: ProjectedEvent, at: number): View;
  result(state: State): GameResult | null;
}
