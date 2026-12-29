import { Authority, ENGINE_VERSION } from '@masa/game-engine';
import type { AuthorityEntry, Checkpoint } from '@masa/game-engine';
import { defaultsOf, readOptions } from '@masa/game-sdk';
import type { GameModule, Json, Manifest, Options } from '@masa/game-sdk';
import { webCryptoP256, fleetCommitment } from '@masa/protocol';
import {
  backgammon,
  betweenGames,
  throwsPair as tavlaThrowsPair,
  legalActions as throws,
  chooseAction as roam,
} from '@masa/game-backgammon';
import {
  batak,
  chooseAction as take,
  legalActions as batakMoves,
  needsShuffle as needsDeck,
  cardCount as deckSize,
  type BatakAction,
  type BatakView,
} from '@masa/game-batak';
import { checkers, legalActions as jumps } from '@masa/game-checkers';
import { chess, legalActions as moves } from '@masa/game-chess';
import {
  colorCards,
  legalActions as plays,
  chooseAction as play,
  needsShuffle,
} from '@masa/game-color-cards';
import type { CardState, CardAction } from '@masa/game-color-cards';
import {
  fleet,
  duty,
  matchOf,
  targets,
  placeFleet,
  chooseAction as shoot,
  opens,
  isLayout,
  isLegalLayout,
} from '@masa/game-fleet';
import type { Layout, Secret, FleetState } from '@masa/game-fleet';
import {
  okey,
  legalActions as calls,
  chooseAction as sit,
  needsShuffle as needsDeal,
  tileCount,
} from '@masa/game-okey';
import type { OkeyAction, OkeyState, OkeyView } from '@masa/game-okey';
import {
  okey101,
  chooseAction as sitDown,
  needsShuffle as needsTiles,
} from '@masa/game-okey-101';
import type {
  Okey101Action,
  Okey101State,
  Okey101View,
} from '@masa/game-okey-101';
import {
  pisti,
  legalActions as turnsOf,
  chooseAction as throwOne,
  needsShuffle as needsPack,
  cardCount,
} from '@masa/game-pisti';
import type { PistiAction, PistiState, PistiView } from '@masa/game-pisti';
import {
  raceBoard,
  legalActions as steps,
  chooseAction as step,
} from '@masa/game-race-board';

const modules = {
  backgammon,
  batak,
  checkers,
  chess,
  fleet,
  'color-cards': colorCards,
  okey,
  'okey-101': okey101,
  pisti,
  'race-board': raceBoard,
};
export type GameId = keyof typeof modules;
type Rules = (typeof modules)[GameId];
export type View = ReturnType<Rules['project']>;
export type Action =
  | Parameters<Rules['decide']>[1]
  | { readonly type: 'place'; readonly layout?: Layout };
type State = ReturnType<Rules['create']>;
type Event = Parameters<Rules['reduce']>[1];
export type Projection = ReturnType<Rules['projectEvent']>;
type Config = {
  players: readonly string[];
  first?: number;
  options?: Options;
};
export type Save = Checkpoint<State>;
export type Result = { readonly winners: readonly number[] };
export type Entry = AuthorityEntry<Event>;
export const sha = webCryptoP256(crypto.subtle).sha256;
export const name = (seat: number) => 'seat-' + seat;
export const player = (seat: number) =>
  ({ kind: 'player', playerId: name(seat) }) as const;
export const spectator = { kind: 'spectator' } as const;

const manifestOf = (game: GameId): Manifest => modules[game].manifest;
/** The choice, or null unless it is whole and known. Without an input the defaults. */
export function optionsFor(game: GameId, input?: unknown): Options | null {
  const known = manifestOf(game).options ?? [];
  return input === undefined ? defaultsOf(known) : readOptions(known, input);
}
/** What every seat signs. A game without options has the settings it always had. */
export function terms(game: GameId, first = 0, options = optionsFor(game)!) {
  const { information, version: rules, options: known } = manifestOf(game);
  const settings = known ? { first, options } : { first };
  return { game, information, rules, settings };
}
/** Earlier saves may still carry the former settings. Live offers use readSettings. */
export function readSavedSettings(game: GameId, settings: unknown) {
  if (typeof settings !== 'object' || settings === null) return null;
  const first = (settings as { first?: unknown }).first;
  if (
    (game === 'backgammon' || game === 'race-board') &&
    Reflect.ownKeys(settings).join() === 'first'
  ) {
    const chosen = readSettings(game, { first, options: optionsFor(game) });
    return chosen && { first: chosen.first, options: {} };
  }
  if (
    game === 'race-board' &&
    Reflect.ownKeys(settings).sort().join() === 'first,options'
  ) {
    const options = (settings as { options?: unknown }).options;
    const old = readOptions(
      modules['race-board'].manifest.options!.slice(0, 2),
      options,
    );
    const chosen =
      old && readSettings(game, { first, options: { ...old, block: 'no' } });
    return chosen && { first: chosen.first, options: old };
  }
  return null;
}

/** Settings as somebody else sent them: exactly the known keys and values, or null. */
export function readSettings(game: GameId, settings: unknown) {
  if (typeof settings !== 'object' || settings === null) return null;
  const { first, options: input } = settings as Record<string, unknown>;
  const known = manifestOf(game).options;
  if (
    Reflect.ownKeys(settings).length !== (known ? 2 : 1) ||
    !Object.hasOwn(settings, 'first') ||
    (known && !Object.hasOwn(settings, 'options')) ||
    typeof first !== 'number' ||
    !Number.isInteger(first) ||
    Object.is(first, -0) ||
    first < 0
  )
    return null;
  const options = known ? readOptions(known, input) : optionsFor(game);
  return options && { first, options };
}
/** Between how many people a game can start. In the dealt games but the cards, bots take empty chairs. */
export function supports(game: string, count: number): game is GameId {
  const most =
    game === 'color-cards'
      ? 6
      : ['okey', 'okey-101', 'batak', 'pisti', 'race-board'].includes(game)
        ? 4
        : 2;
  return Object.hasOwn(modules, game) && count >= 2 && count <= most;
}
/** Both are played by four with the same 106 tiles. */
export const isTileGame = (game: string) =>
  game === 'okey' || game === 'okey-101';
/** How many seats the rules get for so many people. Pişti is for two, or for two pairs. */
export const chairs = (game: string, people: number) =>
  isTileGame(game) || game === 'batak' || (game === 'pisti' && people > 2)
    ? 4
    : people;
/** Whether partners sit opposite each other and win together. */
export const isPaired = (game: string, seats: number, options: Options) =>
  (game === 'pisti' && seats === 4) ||
  (game === 'batak' && options['form'] === 'pairs');
/** Whether these winners won: a single seat, or both partners. A match shared by all is no win. */
export const isWon = (
  game: string,
  seats: number,
  { winners }: Result,
  options: Options = {},
) => winners.length === (isPaired(game, seats, options) ? 2 : 1);
/** A dealer shuffles. The order round the table never changes, only who begins. */
export const isDealt = (game: GameId) =>
  game === 'color-cards' ||
  isTileGame(game) ||
  game === 'batak' ||
  game === 'pisti';
/** The dealt games all keep what everybody sees in `table`. */
export const isTiles = (view: View): view is OkeyView =>
  'table' in view && 'indicator' in view.table && !('rows' in view.table);
export const isYuzbir = (view: View): view is Okey101View =>
  'table' in view && 'rows' in view.table;
const isBatak = (view: View): view is BatakView =>
  'table' in view && 'tricks' in view.table;
export const isPisti = (view: View): view is PistiView =>
  'table' in view && 'faceUp' in view.table;
export const tavlaBreak = (view: View) =>
  'bar' in view ? betweenGames(view) : null;
/** A hand is over, and the next one waits for somebody to deal. */
export const isBetween = (view: View) =>
  'table' in view &&
  'phase' in view.table &&
  view.table.phase === 'over' &&
  !view.table.end;
const isPistiState = (state: State): state is PistiState =>
  'table' in state && 'faceUp' in state.table;
const isTileState = (state: State): state is OkeyState =>
  'table' in state && 'indicator' in state.table && !('rows' in state.table);
const isYuzbirState = (state: State): state is Okey101State =>
  'table' in state && 'rows' in state.table;
export function rotate<T>(items: readonly T[], first: number) {
  return [...items.slice(first), ...items.slice(0, first)];
}
export function random(sides: number) {
  const limit = Math.floor(2 ** 32 / sides) * sides;
  let word: number;
  do word = crypto.getRandomValues(new Uint32Array(1))[0]!;
  while (word >= limit);
  return word % sides;
}
export function salt() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (v) =>
    v.toString(16).padStart(2, '0'),
  ).join('');
}
export function shuffle(game: GameId) {
  const length = isTileGame(game)
    ? tileCount
    : game === 'pisti'
      ? cardCount
      : game === 'batak'
        ? deckSize
        : 108;
  const order = Array.from({ length }, (_, id) => id);
  for (let i = order.length - 1; i > 0; i--) {
    const j = random(i + 1);
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return order;
}
export const canPlace = (input: unknown) =>
  isLayout(input) && isLegalLayout(input);
export function layout(input?: Layout): Secret {
  const ships = input ?? placeFleet(random);
  if (!canPlace(ships)) throw new Error('Invalid layout');
  return { layout: ships, salt: salt() };
}
export const commitFleet =
  (start: string) => (seat: number, ships: Layout, value: string) =>
    fleetCommitment(sha, start, seat, ships, value);

/** One die, or two at once in Tavla after the opening. */
export function rollFacts(state: State | View): number | [number, number] {
  const die = () => random(6) + 1;
  return throwsPair(state) ? [die(), die()] : die();
}
export const throwsPair = (state: State | View): boolean =>
  'bar' in state && tavlaThrowsPair(state);

export function turns(view: View): readonly number[] {
  if ('table' in view && isBetween(view))
    return view.table.players.map((_, seat) => seat);
  if ('table' in view) return view.table.end ? [] : [view.table.turn];
  if ('shots' in view) return duty(matchOf(view)).seats;
  return view.end ? [] : [view.turn];
}
export function legal(view: View, seat: number): Action[] {
  if (seat < 0 || turns(view).length === 0) return [];
  const resign = { type: 'resign' } as const;
  if (isBatak(view)) return [...batakMoves(view), resign];
  if (isTiles(view)) return [...calls(view), resign];
  if (isPisti(view)) return [...turnsOf(view), resign];
  // Finding every way to lay a rack takes too long for each snapshot: `variant` judges those.
  if (isYuzbir(view)) {
    const { phase, turn, stock } = view.table;
    if (phase === 'over') return [{ type: 'deal' }, resign];
    if (turn !== seat) return [resign];
    if (phase === 'draw')
      return stock > 0 ? [{ type: 'draw' }, resign] : [resign];
    return [
      ...view.hand.map((tile) => ({ type: 'discard', tile }) as const),
      resign,
    ];
  }
  if ('table' in view)
    return view.table.status[seat] === 'playing'
      ? [...plays(view), resign]
      : [];
  if ('shots' in view) {
    const match = matchOf(view);
    const { phase, seats } = duty(match);
    const actions: Action[] = view.end ? [] : [resign];
    if (!seats.includes(seat)) return actions;
    if (phase === 'placing') actions.unshift({ type: 'place' });
    else if (phase === 'fire')
      return [
        ...targets(match, seat).map(
          (cell) => ({ type: 'fire', cell }) as const,
        ),
        ...actions,
      ];
    else {
      const move = shoot(view, view.players[seat]!);
      if (move) actions.unshift(move);
      if (phase === 'opening') actions.push({ type: 'withhold', seat });
    }
    return actions;
  }
  const own = view.turn === seat;
  if ('pawns' in view)
    return view.status[seat] === 'playing'
      ? [...(own ? steps(view) : []), resign]
      : [];
  if ('bar' in view) return [...(own ? throws(view) : []), resign];
  const actions: Action[] = own
    ? 'ep' in view
      ? moves(view)
      : jumps(view)
    : [];
  if (view.offer === -1) actions.push({ type: 'offer-draw' });
  else if (view.offer !== seat) actions.push({ type: 'accept-draw' });
  return [...actions, resign];
}

/** Moves that `legal` cannot list in full: a named claim, a turn in another order, tiles laid in 101. */
export function variant(view: View, seat: number, action: Action): boolean {
  if (isYuzbir(view))
    return okey101.validate(
      {
        kind: 'full',
        table: view.table,
        hands: view.table.players.map((_, i) => (i === seat ? view.hand : [])),
        stock: [],
      },
      action,
      { actor: view.table.players[seat]! },
    ).ok;
  if (action.type === 'finish')
    // The sets as they stand on the rack, which can differ from the ones that `legal` found.
    return (
      isTiles(view) &&
      okey.validate(
        {
          kind: 'full',
          table: view.table,
          hands: view.table.players.map((_, i) =>
            i === seat ? view.hand : [],
          ),
          stock: [],
        },
        action,
        { actor: view.table.players[seat]! },
      ).ok
    );
  if (action.type === 'claim-draw' && 'ep' in view)
    return chess.validate({ ...view, kind: 'full' }, action, {
      actor: view.players[seat]!,
    }).ok;
  if (action.type === 'move' && 'bar' in view)
    return backgammon.validate({ ...view, kind: 'full' }, action, {
      actor: view.players[seat]!,
    }).ok;
  return false;
}

/** Bots consume exactly the same projection as a player. */
export function choose(view: View, seat: number): Action | null {
  if (isBatak(view)) return take(view);
  if (isTiles(view)) return sit(view);
  if (isPisti(view)) return throwOne(view);
  if (isYuzbir(view)) return sitDown(view);
  if ('table' in view) return play(view);
  if ('pawns' in view) return step(view, view.players[seat]!);
  if ('bar' in view) return roam(view, view.players[seat]!);
  if ('shots' in view)
    return duty(matchOf(view)).phase === 'placing'
      ? { type: 'place' }
      : shoot(view, view.players[seat]!);
  if (view.turn !== seat) return null;
  if ('ep' in view) {
    const actions = moves(view);
    return (
      actions.find((move) => move.type === 'claim-draw') ??
      actions.find(
        (move) => move.type === 'move' && view.board[move.to] !== '.',
      ) ??
      actions[0] ??
      null
    );
  }
  return jumps(view)[0] ?? null;
}

/** A single module owns all the state and events of this engine for its lifetime. */
export class Engine {
  private constructor(
    readonly rules: GameModule<
      State,
      Json,
      Event,
      View,
      Projection,
      Config,
      readonly number[] | null
    >,
    private readonly engine: Authority<
      State,
      Json,
      Event,
      View,
      Projection,
      Config,
      readonly number[] | null
    >,
    public state: State,
  ) {}
  static async create(
    game: GameId,
    id: string,
    order: readonly number[],
    first: number,
    options: Options,
    facts: readonly number[] | null = null,
    saved?: Save,
  ) {
    const rules: Engine['rules'] = modules[game];
    const players = order.map(name);
    const engine = saved
      ? await Authority.resume(rules, sha, saved)
      : await Authority.create(rules, sha, {
          matchId: id,
          players,
          epoch: 1,
          at: 0,
          config:
            manifestOf(game).options && Object.keys(options).length > 0
              ? { players, first, options }
              : { players, first },
          facts,
        });
    return new Engine(rules, engine, (await engine.checkpoint()).state);
  }
  project(seat: number | null) {
    return this.rules.project(
      this.state,
      seat === null ? spectator : player(seat),
    );
  }
  save() {
    return this.engine.checkpoint();
  }
  private async advanceTo(epoch: number) {
    while (this.engine.position.epoch < epoch)
      await this.engine.openEpoch(this.engine.position.epoch + 1);
  }
  async prepare(
    actor: number,
    action: Json,
    at: number,
    epoch: number,
    facts: Json,
  ) {
    await this.advanceTo(epoch);
    const { revision, matchId } = this.engine.position;
    const prepared = await this.engine.prepare(
      name(actor),
      {
        version: ENGINE_VERSION,
        matchId,
        epoch,
        expectedRevision: revision,
        actionId: revision + 1,
        action,
      },
      () => ({ at, facts }),
    );
    if (!prepared.ok || prepared.value.duplicate) return null;
    return prepared.value.entry;
  }
  next(entry: Entry) {
    return this.rules.reduce(this.state, entry.event, entry.head.at);
  }
  /** A roll authorizes its sole mandatory move. A choice always needs a fresh player action. */
  async forced(roll: Entry, actor: number) {
    if (!('rolled' in roll.event) || roll.event.rolled === null) return null;
    const next = this.next(roll);
    if (!('pawns' in next) || next.rolled === null) return null;
    const options = steps(next);
    if (options.length !== 1) return null;
    const fork = await Authority.resume(this.rules, sha, await this.save(), [
      roll,
    ]);
    const candidate = new Engine(this.rules, fork, next);
    const entry = await candidate.prepare(
      actor,
      options[0]!,
      roll.head.at,
      roll.head.epoch,
      null,
    );
    if (!entry) throw new Error('Invalid forced move');
    return entry;
  }
  async apply(entry: Entry) {
    await this.advanceTo(entry.head.epoch);
    await this.engine.applyCertified(entry);
    this.state = this.next(entry);
  }
  result(state = this.state): Result | null {
    const result = this.rules.result(state);
    return (
      result && {
        winners: result.winners
          .map((id) => Number(id.slice(5)))
          .sort((a, b) => a - b),
      }
    );
  }
}

/** A fresh order if this move needs one. Only for a move that the rules have accepted. */
export function dealFacts(state: State, action: Action) {
  if ('table' in state && 'tricks' in state.table)
    return needsDeck(action as BatakAction) ? shuffle('batak') : null;
  if (isTileState(state))
    return needsDeal(action as OkeyAction) ? shuffle('okey') : null;
  if (isYuzbirState(state))
    return needsTiles(action as Okey101Action) ? shuffle('okey-101') : null;
  if (isPistiState(state))
    return needsPack(action as PistiAction) ? shuffle('pisti') : null;
  return needsShuffle(state as CardState, action as CardAction)
    ? shuffle('color-cards')
    : null;
}
export async function fleetFacts(
  state: FleetState,
  start: string,
  seat: number,
  action: Action,
  secret: Secret | null,
) {
  if (action.type === 'commit') return secret;
  if (action.type === 'reveal')
    return opens(commitFleet(start), state, seat, action.layout, action.salt);
  return null;
}

export function initial(
  game: GameId,
  order: readonly number[],
  me: number,
  options: Options,
) {
  const rules: Engine['rules'] = modules[game];
  return rules.project(
    rules.create(
      {
        players: order.map(name),
        ...(manifestOf(game).options && { options }),
      },
      null,
    ),
    player(me),
  );
}
