import { canonical } from '@masa/game-engine';
import { matchOf, verifyMatch } from '@masa/game-fleet';
import type { Verdict } from '@masa/game-fleet';
import type { Options as Rules } from '@masa/game-sdk';
import { systemClock } from '@masa/lobby';
import { Session } from '@masa/network';
import type {
  LinkChoice,
  SessionOptions,
  SessionSnapshot,
  StartError,
} from '@masa/network';
import { Storage } from '@masa/storage';
import { Cards } from './cards';
import { Batak } from './batak';
import { Pisti } from './pisti';
import { Tiles } from './tiles';
import { Yuzbir } from './okey-101';
import { Replay } from './replay';
import { Port, tableOf } from './port';
import { Local, localKey } from './local';
import type { Person } from './local';
import {
  canPlace,
  chairs,
  commitFleet,
  isWon,
  legal,
  optionsFor,
  readSettings,
  supports,
  terms,
  turns,
  variant,
} from './rules';
import type { GameId, Action, View, Projection, Result } from './rules';

export type { GameId, Action, View, Person, Rules };
export type Options = Partial<Omit<SessionOptions, 'game'>> & {
  storage?: Storage;
  thinkMs?: number;
  /** Bots wait until `shown` reaches the revision on the table. */
  paced?: boolean;
  /** The player's choice of connection, read when an online table is set up and in `relink`. */
  link?: () => LinkChoice;
};
export type Answer =
  'accepted' | 'busy' | 'illegal-action' | 'storage' | 'not-playing';
export type Snapshot = {
  readonly room: SessionSnapshot | null;
  readonly game: GameId | null;
  /** The house rules of the match, or in a lobby those that the table shows. Null if unknown. */
  readonly rules: Rules | null;
  readonly mode: SessionSnapshot['mode'] | 'local' | 'idle';
  readonly revision: number;
  readonly view: View | null;
  readonly seat: number | null;
  readonly names: readonly string[];
  /** By seat, like `names`: which of them this device plays by itself. */
  readonly bots: readonly boolean[];
  readonly order: readonly number[];
  readonly turn: number | null;
  readonly due: readonly number[];
  readonly events: readonly Projection[];
  /** Every event of the match, for the games that list their moves. Else empty. */
  readonly past: readonly Projection[];
  readonly legal: readonly Action[];
  readonly busy: boolean;
  readonly handoff: boolean;
  readonly result: Result | null;
  readonly verdict: Verdict | null;
  readonly wins: readonly number[];
  readonly waiting: readonly (
    | 'away'
    | 'stalled'
    | 'quota'
    | 'closed'
    | 'relay'
    | 'storage'
    | 'lost-layout'
    | 'handoff'
    | 'bot'
  )[];
  readonly suggestNewRoom: boolean;
};
type Score = {
  wins: Record<number, number>;
  completed: string[];
  relayed: boolean;
};
type Table = {
  readonly game: GameId;
  readonly first: number;
  readonly options: Rules;
};
const empty = (): Score => ({ wins: {}, completed: [], relayed: false });
const idle: Snapshot = {
  room: null,
  game: null,
  rules: null,
  mode: 'idle',
  revision: 0,
  view: null,
  seat: null,
  names: [],
  bots: [],
  order: [],
  turn: null,
  due: [],
  events: [],
  past: [],
  legal: [],
  busy: false,
  handoff: false,
  result: null,
  verdict: null,
  wins: [],
  waiting: [],
  suggestNewRoom: false,
};
/** A screen only offers what the game declares, so anything else is a mistake of this page. */
function checked(game: GameId, rules?: Rules): Rules {
  const options = optionsFor(game, rules);
  if (!options) throw new RangeError('Unknown rules');
  return options;
}
type Listener = (snapshot: Snapshot) => void;

/** One table per runtime. No Session or browser networking is constructed for local games. */
export class Runtime {
  private readonly store: Storage;
  private readonly listeners = new Set<Listener>();
  private local: Local | null = null;
  private session: Session | null = null;
  private snapshot = idle;
  private score = empty();
  private scoreRoom: string | null = null;
  private storageFailed = false;
  private submitting = false;
  private cancel = () => {};
  private timedOut: Verdict | null = null;
  private lastMatch: string | null = null;
  private judged: string | null = null;
  private relayUsed = false;
  private seen = -1;
  private tableKept = '';
  /** Also of players who left the room: a running match keeps their seat numbers. */
  private readonly names = new Map<number, string>();
  constructor(private readonly options: Options = {}) {
    this.store = options.storage ?? new Storage();
  }
  getSnapshot() {
    return this.snapshot;
  }
  subscribe(fn: Listener) {
    this.listeners.add(fn);
    fn(this.snapshot);
    return () => {
      this.listeners.delete(fn);
    };
  }
  private reset() {
    this.cancel();
    this.session?.close();
    this.session = null;
    this.local = null;
    this.lastMatch = null;
    this.judged = null;
    this.relayUsed = false;
    this.names.clear();
    this.scoreRoom = null;
    this.score = empty();
    this.storageFailed = false;
    this.timedOut = null;
    this.seen = -1;
    this.tableKept = '';
    this.snapshot = idle;
  }
  async startLocal(game: GameId, people: readonly Person[], rules?: Rules) {
    this.reset();
    this.local = await Local.start(
      this.store,
      game,
      people,
      checked(game, rules),
    );
    this.publish();
  }
  async restoreLocal() {
    this.reset();
    this.local = await Local.restore(this.store);
    this.publish();
    return !!this.local;
  }
  reveal() {
    this.local?.reveal();
    this.publish();
  }
  /** The table has shown everything up to this revision. Only a paced runtime waits for it. */
  shown(revision: number) {
    if (revision <= this.seen) return;
    this.seen = revision;
    if (this.options.paced && this.local && this.local.mover !== -1)
      this.publish();
  }
  private online() {
    this.reset();
    const { service, link, ...options } = this.options;
    if (!service) throw new Error('Room service required');
    const session = (this.session = new Session({
      ...options,
      ...link?.(),
      service,
      game: (start, me, seats) => {
        const table = tableOf(start, me, seats, this.store);
        if (!table) return null;
        if (table.game === 'color-cards') return new Cards(table);
        if (table.game === 'batak') return new Batak(table);
        if (table.game === 'pisti') return new Pisti(table);
        if (table.game === 'okey-101') return new Yuzbir(table);
        return table.game === 'okey' ? new Tiles(table) : new Replay(table);
      },
    }));
    session.subscribe((room) => this.changed(room));
    return session;
  }
  /** Call when the choice behind `link` has changed. An open table follows it at once. */
  relink() {
    const { link } = this.options;
    if (link) this.session?.chooseLink(link());
  }
  async createRoom(game: GameId, playerName: string, rules?: Rules) {
    const agreed = terms(game, 0, checked(game, rules));
    return this.online().createRoom({ ...agreed, playerName });
  }
  joinByInvite(input: Parameters<Session['joinByInvite']>[0]) {
    return this.online().joinByInvite(input);
  }
  joinByCode(input: Parameters<Session['joinByCode']>[0]) {
    return this.online().joinByCode(input);
  }
  resume(room?: string) {
    // A table is only this page's own note, so without it the owner chooses once more.
    return this.online().resume(room, async (room) => {
      const table = await this.store.update<Table>('table:' + room);
      if (!table || !supports(table.game, 2)) return null;
      const options = optionsFor(table.game, table.options);
      return options && terms(table.game, table.first, options);
    });
  }
  /** What the owner has put on the table, for after a reload. */
  private keepTable(room: SessionSnapshot) {
    const { agreed } = this;
    const isOwner = room.seats.some((s) => s.isLocal && s.role === 'host');
    if (!room.room || !agreed || !isOwner || room.matchStatus !== 'lobby')
      return;
    const text = canonical({ room: room.room, ...agreed });
    if (text === this.tableKept) return;
    this.tableKept = text;
    void this.store
      .update<Table>('table:' + room.room, () => agreed)
      .catch(() => undefined);
  }
  say(text: string) {
    return this.session?.say(text) ?? false;
  }
  /**
   * Yes to the game and rules on the table. Nobody can say yes to rules that this page does not
   * know, because it could not show them.
   */
  setReady(ready = true) {
    if (ready && !this.agreed) return;
    this.session?.setReady(ready);
  }
  /** Game, first seat and rules that the table shows, if this page understands them. */
  private get agreed() {
    const room = this.session?.getSnapshot();
    if (!room?.gameId || !supports(room.gameId, 2)) return null;
    const settings = readSettings(room.gameId, room.settings);
    return settings && { game: room.gameId, ...settings };
  }
  /** Other rules for the next match. Everybody has to say again that they are ready. */
  changeRules(rules: Rules): StartError | null {
    const { agreed } = this;
    if (!this.session || !agreed) return 'not-ready';
    const { game, first, options } = agreed;
    const next = checked(game, rules);
    if (canonical(next) === canonical(options)) return null;
    return this.session.nextGame(terms(game, first, next));
  }
  /** The next four say false if the room cannot hear it now, so that the screen can tell. */
  admit(knock: string, yes: boolean) {
    return this.session?.admit(knock, yes) ?? false;
  }
  lock(yes: boolean) {
    return this.session?.lock(yes) ?? false;
  }
  rotateInvite() {
    return this.session?.rotateInvite() ?? false;
  }
  removeSeat(seat: number) {
    return this.session?.removeSeat(seat) ?? false;
  }
  continueWithoutSeat() {
    // Okey, 101, Pişti and Batak need everybody: the match then ends at its deadline.
    if (
      ['okey', 'okey-101', 'pisti', 'batak'].includes(this.snapshot.game ?? '')
    )
      return false;
    return this.session?.continueWithoutSeat() ?? false;
  }
  /** Also after a storage error: a bot's or an automatic move is tried again. */
  retryConnection() {
    this.storageFailed = false;
    this.session?.retryConnection();
    this.publish();
  }
  startMatch(): StartError | null {
    const room = this.session?.getSnapshot();
    if (!room?.gameId || !supports(room.gameId, room.seats.length))
      return 'not-ready';
    const { agreed } = this;
    if (!agreed) return 'not-ready';
    const { first, options } = agreed;
    const count = chairs(room.gameId, room.seats.length);
    if (first >= count) {
      // Somebody left after the turn moved on. Everybody has to agree to the new first seat.
      const next = terms(room.gameId, first % count, options);
      return this.session!.nextGame(next) ?? 'not-ready';
    }
    return this.session!.startMatch();
  }
  async changeGame(game: GameId): Promise<StartError | null> {
    if (this.local) {
      this.cancel();
      this.local = await this.local.rematch(game);
      // Revisions start again, so what was shown of the last match says nothing.
      this.seen = -1;
      this.publish();
      return null;
    }
    if (!this.session) return 'not-owner';
    const { game: now, rules } = this.snapshot;
    const kept = game === now && rules ? rules : undefined;
    return this.session.nextGame(terms(game, 0, kept));
  }
  async rematch(): Promise<StartError | null> {
    if (this.local) {
      if (!this.local.result) return 'match-running';
      return this.changeGame(this.local.record.game);
    }
    const port = this.port;
    const count = this.snapshot.room?.seats.length;
    if (!port || !count) return 'not-ready';
    return this.session!.nextGame(
      terms(
        port.table.game,
        (port.table.first + 1) % chairs(port.table.game, count),
        port.table.options,
      ),
    );
  }
  async leave() {
    this.cancel();
    if (this.local) await this.store.update(localKey, () => undefined);
    const room = this.session?.getSnapshot().room;
    await this.session?.leaveRoom();
    if (room)
      await this.store
        .update('table:' + room, () => undefined)
        .catch(() => undefined);
    this.reset();
    this.publish();
  }
  close() {
    this.reset();
    this.listeners.clear();
  }
  private get port() {
    const port = this.session?.match?.gamePort;
    return port instanceof Port ? port : null;
  }

  async act(action: Action): Promise<Answer> {
    const { view, seat, legal: offered, busy } = this.snapshot;
    // Any seat with a legal action may act, also while another one is on turn.
    if (busy) return 'busy';
    if (!view || seat === null) return 'not-playing';
    const allowed = offered.some(
      (item) =>
        canonical(item) === canonical(action) ||
        (item.type === 'place' && action.type === 'place') ||
        (item.type === 'play' &&
          action.type === 'play' &&
          !('announce' in action && action.announce) &&
          canonical({ ...item, announce: false }) ===
            canonical({ ...action, announce: false })),
    );
    if (!allowed && !variant(view, seat, action)) return 'illegal-action';
    if (
      action.type === 'place' &&
      action.layout !== undefined &&
      !canPlace(action.layout)
    )
      return 'illegal-action';
    return this.send(action);
  }

  private async send(action?: Action): Promise<Answer> {
    this.submitting = true;
    this.publish();
    try {
      if (this.local) {
        if (!(await this.local.move(action))) return 'illegal-action';
        this.storageFailed = false;
        return 'accepted';
      }
      const match = this.session?.match;
      const port = this.port;
      if (!port || !match || !action) return 'not-playing';
      const { epochs } = match.state;
      const { members, number: epoch } = epochs.at(-1)!;
      const revision = match.state.head.revision + 1;
      const move = await port.submit(
        { members, epoch, epochs, revision, start: match.start, at: 0 },
        action,
      );
      if (!move) return 'illegal-action';
      const done = await match.act(move.payload, {
        epoch,
        revision,
        ...(move.opening !== undefined ? { opening: move.opening } : {}),
      });
      if (!done) return 'busy';
      this.storageFailed = false;
      return 'accepted';
    } catch {
      this.storageFailed = true;
      return 'storage';
    } finally {
      this.submitting = false;
      this.publish();
    }
  }

  private changed(room: SessionSnapshot) {
    const { match } = room;
    const key = room.room;
    for (const { seat, name } of room.seats) this.names.set(seat, name);
    if (this.lastMatch !== (match?.start ?? null)) {
      this.lastMatch = match?.start ?? null;
      this.judged = null;
      this.timedOut = null;
    }
    this.relayUsed ||= room.mode === 'relay';
    this.keepTable(room);
    if (key && key !== this.scoreRoom) {
      this.scoreRoom = key;
      void this.store
        .update<Score>('score:' + key)
        .then((saved) => {
          if (this.scoreRoom !== key || !saved) return;
          this.score = saved;
          this.publish();
        })
        .catch(() => this.failed());
    }
    if (
      match &&
      (match.result || match.ended) &&
      key &&
      !this.score.completed.includes(match.start)
    ) {
      const add = (old = empty()): Score => {
        if (old.completed.includes(match.start)) return old;
        const wins = { ...old.wins };
        const table = this.port?.table;
        if (
          table &&
          match.result &&
          isWon(table.game, table.order.length, match.result, table.options)
        )
          for (const seat of match.result.winners)
            wins[seat] = (wins[seat] ?? 0) + 1;
        return {
          wins,
          completed: [...old.completed, match.start],
          relayed: old.relayed || this.relayUsed,
        };
      };
      this.score = add(this.score);
      void this.store
        .update<Score>('score:' + key, add)
        .then((saved) => {
          if (this.scoreRoom === key && saved) {
            this.score = saved;
            this.publish();
          }
        })
        .catch(() => this.failed());
    }
    if (match?.ended) this.judge(match.start);
    this.publish();
  }
  /** The verdict of a fleet match that ended before both layouts were open. */
  private judge(start: string) {
    const view = this.port?.view;
    if (
      this.judged === start ||
      !view ||
      !('shots' in view) ||
      !view.end ||
      view.verdict
    )
      return;
    this.judged = start;
    const missing = view.openings.flatMap((item, i) => (item ? [] : [i]));
    // With none open nobody can tell who held back: one seat alone cannot commit its opening.
    const withheld = missing.length === 1 ? missing[0]! : null;
    void verifyMatch(commitFleet(start), matchOf(view), withheld).then(
      (verdict) => {
        if (this.lastMatch !== start) return;
        this.timedOut = verdict;
        this.publish();
      },
    );
  }
  private failed() {
    this.storageFailed = true;
    this.publish();
  }

  private publish() {
    this.cancel();
    const local = this.local,
      room = this.session?.getSnapshot() ?? null,
      port = this.port;
    const { match, service } = room ?? {};
    // A removed relay guest may still have only its pre-removal log on disk.
    const projected = local?.view ?? port?.view ?? null;
    const watchingCards = match?.watching && projected && 'hand' in projected;
    const view = watchingCards
      ? { ...projected, seat: null, hand: [] }
      : projected;
    const order =
      local?.record.order ??
      port?.table.order ??
      room?.seats.map((s) => s.seat) ??
      [];
    const viewer = local?.viewer;
    const seat = viewer != null ? order.indexOf(viewer) : (port?.seat ?? null);
    const due = view ? turns(view) : [];
    const machines = port?.table.bots ?? [];
    const names = order.map((id) => {
      const bot = machines.indexOf(id);
      if (bot !== -1) return `Masa Bot ${bot + 1}`;
      return local?.record.people[id]?.name ?? this.names.get(id) ?? '';
    });
    const outcome = local?.result ?? match?.result;
    const result = outcome
      ? { winners: outcome.winners.map((s) => order.indexOf(s)) }
      : null;
    const waiting: Snapshot['waiting'][number][] = [];
    if (local?.handoff) waiting.push('handoff');
    if (local?.bot) waiting.push('bot');
    if (room?.waitingForSeat != null) waiting.push('away');
    if (match?.stalled) waiting.push('stalled');
    if (room?.mode === 'relay') waiting.push('relay');
    if (
      room?.mode === 'quota-exhausted' ||
      (service &&
        'reason' in service &&
        ['quota', 'used-up'].includes(service.reason))
    )
      waiting.push('quota');
    if (service?.state === 'stopped') waiting.push('closed');
    if (this.storageFailed || match?.problem === 'storage')
      waiting.push('storage');
    if (
      view &&
      'shots' in view &&
      seat !== null &&
      view.commitments[seat] &&
      !view.own &&
      !view.end
    )
      waiting.push('lost-layout');
    const busy = !!(
      this.submitting ||
      local?.handoff ||
      match?.pending ||
      match?.watching ||
      match?.problem ||
      port?.waiting ||
      (port && match && port.revision !== match.revision) ||
      (room && room.matchStatus !== 'playing') ||
      !view ||
      result
    );
    const game =
      local?.record.game ??
      port?.table.game ??
      (room?.gameId && supports(room.gameId, 2) ? room.gameId : null);
    this.snapshot = structuredClone({
      room,
      mode: local ? 'local' : (room?.mode ?? 'idle'),
      seat,
      order,
      game,
      rules:
        local?.options ?? port?.table.options ?? this.agreed?.options ?? null,
      view,
      names,
      bots: order.map(
        (id) => machines.includes(id) || !!local?.record.people[id]?.bot,
      ),
      due,
      turn: due[0] ?? null,
      result,
      busy,
      waiting,
      revision:
        local?.record.save.head.revision ??
        port?.revision ??
        match?.revision ??
        0,
      events: watchingCards ? [] : (local?.events ?? port?.events ?? []),
      past: local?.record.past ?? port?.past ?? [],
      handoff: !!local?.handoff,
      verdict: view && 'shots' in view ? (view.verdict ?? this.timedOut) : null,
      legal:
        view && seat !== null && !busy
          ? [
              ...legal(view, seat),
              ...(local?.canAdvanceTavla && due[0] !== seat
                ? [{ type: 'roll' } as const]
                : []),
            ]
          : [],
      wins: order.map(
        (id) => local?.record.tally[id] ?? this.score.wins[id] ?? 0,
      ),
      suggestNewRoom:
        this.score.relayed || room?.obstacle?.reason === 'used-up',
    });
    if (!this.submitting && !this.storageFailed) {
      if (
        local &&
        local.mover !== -1 &&
        (!this.options.paced || this.seen >= this.snapshot.revision)
      ) {
        // A person gets time to call a missed card before a bot moves on.
        const open =
          !!view &&
          'table' in view &&
          'catchable' in view.table &&
          view.table.catchable !== null;
        this.cancel = (this.options.clock ?? systemClock).after(
          (this.options.thinkMs ?? 350) * (open ? 4 : 1),
          () => void this.send(),
        );
      }
      const automatic = port?.automatic;
      if (
        automatic &&
        room?.matchStatus === 'playing' &&
        !match?.pending &&
        !match?.problem
      )
        void this.send(automatic);
    }
    for (const listener of this.listeners) listener(this.snapshot);
  }
}
