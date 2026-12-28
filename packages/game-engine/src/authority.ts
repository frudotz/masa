import type {
  FullState,
  GameError,
  GameModule,
  Json,
  Manifest,
  Outcome,
  Viewer,
  ViewState,
} from '@masa/game-sdk';
import { canonical, copyJson, hash } from './canonical';
import type { Sha256 } from './canonical';

export const ENGINE_VERSION = 1;
export type Head = {
  readonly version: typeof ENGINE_VERSION;
  readonly matchId: string;
  readonly epoch: number;
  readonly revision: number;
  readonly at: number;
};
export type ActionRequest = {
  readonly version: number;
  readonly matchId: string;
  readonly epoch: number;
  readonly expectedRevision: number;
  /** Positive, monotonically increasing sequence scoped to the authenticated actor and match. */
  readonly actionId: number;
  readonly action: unknown;
};
export type Receipt = {
  readonly actor: string;
  readonly actionId: number;
  readonly actionHash: string;
  readonly revision: number;
};
export type AuthorityEntry<Event extends Json> = {
  readonly head: Head;
  readonly previousEntryHash: string;
  readonly entryHash: string;
  readonly stateHash: string;
  readonly event: Event;
  readonly receipt: Receipt;
};
export type Checkpoint<State extends FullState & Json> = {
  readonly head: Head;
  readonly players: readonly string[];
  readonly state: State;
  readonly stateHash: string;
  readonly entryHash: string;
  readonly watermarks: readonly Receipt[];
  readonly checkpointHash: string;
};
export type ViewSnapshot<View extends ViewState & Json> = {
  readonly head: Head;
  readonly view: View;
  readonly viewHash: string;
};
export type ViewCommit<ProjectedEvent extends Json> = {
  readonly head: Head;
  readonly event: ProjectedEvent;
  readonly viewHash: string;
};
export type EngineError =
  | GameError
  | 'version'
  | 'match'
  | 'epoch'
  | 'revision'
  | 'not-player'
  | 'action-id'
  | 'expired-action-id'
  | 'action-id-conflict';

type Prepared<Event extends Json, ProjectedEvent extends Json> =
  | { readonly duplicate: true; readonly receipt: Receipt }
  | {
      readonly duplicate: false;
      readonly entry: AuthorityEntry<Event>;
      forViewer(viewer: Viewer): Promise<ViewCommit<ProjectedEvent>>;
    };

export type Genesis<Config, InitFacts> = {
  readonly matchId: string;
  readonly players: readonly string[];
  readonly epoch: number;
  readonly at: number;
  readonly config: Config;
  readonly facts: InitFacts;
};

function natural(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0 && !Object.is(value, -0);
}

function identifier(value: string): boolean {
  return typeof value === 'string' && value.length > 0 && value.length <= 128;
}

function checkHead(head: Head): void {
  if (
    head.version !== ENGINE_VERSION ||
    !identifier(head.matchId) ||
    !natural(head.epoch) ||
    !natural(head.revision) ||
    !natural(head.at)
  )
    throw new TypeError('Invalid engine head');
}

function checkNext(previous: Head, next: Head): void {
  checkHead(next);
  if (
    next.matchId !== previous.matchId ||
    next.epoch !== previous.epoch ||
    next.revision !== previous.revision + 1 ||
    next.at < previous.at
  )
    throw new TypeError('Noncontiguous engine entry');
}

function checkPlayers(players: readonly string[]): void {
  if (
    players.length === 0 ||
    players.length > 8 ||
    !players.every(identifier) ||
    new Set(players).size !== players.length
  )
    throw new TypeError('Invalid engine roster');
}

function stateHash(
  sha256: Sha256,
  manifest: Manifest,
  head: Head,
  players: readonly string[],
  state: Json,
) {
  return hash(sha256, 'authority-state', [manifest, head, players, state]);
}

function viewHash(
  sha256: Sha256,
  manifest: Manifest,
  viewer: Viewer,
  head: Head,
  view: Json,
) {
  return hash(sha256, 'viewer-state', [manifest, viewer, head, view]);
}

export class Authority<
  State extends FullState & Json,
  Action extends Json,
  Event extends Json,
  View extends ViewState & Json,
  ProjectedEvent extends Json,
  Config extends Json,
  InitFacts extends Json,
> {
  private readonly identity: Manifest;

  private constructor(
    private readonly game: GameModule<
      State,
      Action,
      Event,
      View,
      ProjectedEvent,
      Config,
      InitFacts
    >,
    private readonly sha256: Sha256,
    private readonly players: readonly string[],
    private head: Head,
    private state: State,
    private digest: string,
    private entryHash: string,
    private readonly watermarks = new Map<string, Receipt>(),
  ) {
    this.identity = copyJson(game.manifest);
  }

  static async create<
    S extends FullState & Json,
    A extends Json,
    E extends Json,
    V extends ViewState & Json,
    P extends Json,
    C extends Json,
    F extends Json,
  >(
    game: GameModule<S, A, E, V, P, C, F>,
    sha256: Sha256,
    genesis: Genesis<C, F>,
  ) {
    const head = copyJson<Head>({
      version: ENGINE_VERSION,
      matchId: genesis.matchId,
      epoch: genesis.epoch,
      at: genesis.at,
      revision: 0,
    });
    const players = copyJson(genesis.players);
    checkHead(head);
    checkPlayers(players);
    const state = copyJson(game.create(genesis.config, genesis.facts));
    if (
      state.kind !== 'full' ||
      !players.every((player) => game.hasPlayer(state, player))
    )
      throw new TypeError('Roster does not match initial state');
    const digest = await stateHash(sha256, game.manifest, head, players, state);
    return new Authority(
      game,
      sha256,
      players,
      head,
      state,
      digest,
      await hash(sha256, 'authority-genesis', digest),
    );
  }

  static async resume<
    S extends FullState & Json,
    A extends Json,
    E extends Json,
    V extends ViewState & Json,
    P extends Json,
    C extends Json,
    F extends Json,
  >(
    game: GameModule<S, A, E, V, P, C, F>,
    sha256: Sha256,
    checkpoint: Checkpoint<NoInfer<S>>,
    tail: readonly AuthorityEntry<NoInfer<E>>[] = [],
  ) {
    const saved = copyJson(checkpoint);
    const entries = tail.map(copyJson);
    const {
      head,
      players,
      state,
      stateHash: digest,
      entryHash,
      watermarks,
      checkpointHash,
    } = saved;
    checkHead(head);
    checkPlayers(players);
    if (
      state.kind !== 'full' ||
      watermarks.length > players.length ||
      (head.revision === 0
        ? watermarks.length !== 0
        : !watermarks.some((receipt) => receipt.revision === head.revision)) ||
      digest !==
        (await stateHash(sha256, game.manifest, head, players, state)) ||
      checkpointHash !==
        (await hash(sha256, 'authority-checkpoint', [
          digest,
          entryHash,
          watermarks,
        ]))
    )
      throw new TypeError('Invalid engine checkpoint');

    const authority = new Authority(
      game,
      sha256,
      players,
      head,
      state,
      digest,
      entryHash,
    );
    const revisions = new Set<number>();
    for (const receipt of watermarks) {
      if (revisions.has(receipt.revision) || receipt.revision > head.revision)
        throw new TypeError('Invalid checkpoint watermarks');
      authority.checkReceipt(receipt, receipt.revision);
      if (authority.watermarks.has(receipt.actor))
        throw new TypeError('Duplicate actor watermark');
      authority.watermarks.set(receipt.actor, receipt);
      revisions.add(receipt.revision);
    }
    for (const entry of entries) await authority.applyCertified(entry);
    return authority;
  }

  get position(): Head {
    return this.head;
  }

  result() {
    const result = this.game.result(this.state);
    return result === null ? null : copyJson(result);
  }

  async checkpoint(): Promise<Checkpoint<State>> {
    const { head, state, digest, entryHash } = this;
    const watermarks = this.players.flatMap((actor) => {
      const receipt = this.watermarks.get(actor);
      return receipt ? [receipt] : [];
    });
    return copyJson({
      head,
      players: this.players,
      state,
      stateHash: digest,
      entryHash,
      watermarks,
      checkpointHash: await hash(this.sha256, 'authority-checkpoint', [
        digest,
        entryHash,
        watermarks,
      ]),
    });
  }

  async snapshot(viewer: Viewer): Promise<ViewSnapshot<View>> {
    const audience = copyJson(viewer);
    const { head, state } = this;
    const view = copyJson(this.game.project(state, audience));
    return copyJson({
      head,
      view,
      viewHash: await viewHash(
        this.sha256,
        this.identity,
        audience,
        head,
        view,
      ),
    });
  }

  /** Call after the epoch machine certifies a base and the authority has applied that base. */
  async openEpoch(epoch: number): Promise<void> {
    const previous = this.head;
    if (!natural(epoch) || epoch !== previous.epoch + 1)
      throw new TypeError('Invalid engine epoch');
    const head = copyJson({ ...previous, epoch });
    const digest = await stateHash(
      this.sha256,
      this.identity,
      head,
      this.players,
      this.state,
    );
    if (previous !== this.head) throw new Error('Engine head changed');
    this.head = head;
    this.digest = digest;
  }

  /** Prepares private authority data. A network adapter must certify before applying it. */
  async prepare(
    actor: string,
    request: ActionRequest,
    supply: () => { readonly at: number; readonly facts: unknown },
  ): Promise<Outcome<Prepared<Event, ProjectedEvent>, EngineError>> {
    const { head: previous, state, entryHash: previousEntryHash } = this;
    const { version, matchId, epoch, expectedRevision, actionId, action } =
      request;
    if (version !== ENGINE_VERSION) return { ok: false, code: 'version' };
    if (matchId !== previous.matchId) return { ok: false, code: 'match' };
    if (epoch !== previous.epoch) return { ok: false, code: 'epoch' };
    if (!this.players.includes(actor)) return { ok: false, code: 'not-player' };
    if (!natural(actionId) || actionId === 0)
      return { ok: false, code: 'action-id' };
    const last = this.watermarks.get(actor);
    if (last && actionId < last.actionId)
      return { ok: false, code: 'expired-action-id' };

    let input: Json;
    try {
      input = JSON.parse(canonical(action)) as Json;
    } catch (error) {
      if (error instanceof TypeError)
        return { ok: false, code: 'invalid-action' };
      throw error;
    }
    const actionHash = await hash(this.sha256, 'action-request', [
      actor,
      actionId,
      input,
    ]);
    if (previous !== this.head) return { ok: false, code: 'revision' };
    if (last?.actionId === actionId) {
      if (last.actionHash !== actionHash)
        return { ok: false, code: 'action-id-conflict' };
      return { ok: true, value: { duplicate: true, receipt: last } };
    }
    if (expectedRevision !== previous.revision)
      return { ok: false, code: 'revision' };
    if (!this.game.hasPlayer(state, actor))
      return { ok: false, code: 'not-player' };
    const context = { actor };
    const validated = this.game.validate(state, input, context);
    if (!validated.ok) return validated;
    const { at, facts } = supply();
    if (previous !== this.head) return { ok: false, code: 'revision' };
    if (!natural(at) || at < previous.at || !natural(previous.revision + 1))
      return { ok: false, code: 'invalid-facts' };
    const decided = this.game.decide(state, validated.value, context, facts);
    if (!decided.ok) return decided;

    const head = { ...previous, revision: previous.revision + 1, at };
    const event = copyJson(decided.value);
    const next = copyJson(this.game.reduce(state, event, at));
    const content = {
      head,
      event,
      previousEntryHash,
      stateHash: await stateHash(
        this.sha256,
        this.identity,
        head,
        this.players,
        next,
      ),
      receipt: { actor, actionId, actionHash, revision: head.revision },
    };
    const entry = copyJson({
      ...content,
      entryHash: await hash(this.sha256, 'authority-entry', content),
    });
    if (previous !== this.head) return { ok: false, code: 'revision' };
    return {
      ok: true,
      value: {
        duplicate: false,
        entry,
        forViewer: async (viewer) => {
          const audience = copyJson(viewer);
          const projected = copyJson(
            this.game.projectEvent(entry.event, audience),
          );
          const view = this.game.project(next, audience);
          return copyJson({
            head: entry.head,
            event: projected,
            viewHash: await viewHash(
              this.sha256,
              this.identity,
              audience,
              entry.head,
              view,
            ),
          });
        },
      },
    };
  }

  /** Applies an entry from the local coordinator or an already verified and durably committed log. */
  async applyCertified(input: AuthorityEntry<Event>): Promise<void> {
    const previous = this.head;
    const entry = copyJson(input);
    checkNext(previous, entry.head);
    this.checkReceipt(entry.receipt, entry.head.revision);
    const { entryHash, ...content } = entry;
    if (
      entry.previousEntryHash !== this.entryHash ||
      entryHash !== (await hash(this.sha256, 'authority-entry', content))
    )
      throw new TypeError('Invalid engine entry chain');
    if (previous !== this.head) throw new Error('Engine head changed');
    const state = copyJson(
      this.game.reduce(this.state, entry.event, entry.head.at),
    );
    if (
      state.kind !== 'full' ||
      entry.stateHash !==
        (await stateHash(
          this.sha256,
          this.identity,
          entry.head,
          this.players,
          state,
        ))
    )
      throw new TypeError('Authority state hash mismatch');
    if (previous !== this.head) throw new Error('Engine head changed');
    this.watermarks.set(entry.receipt.actor, entry.receipt);
    this.head = entry.head;
    this.state = state;
    this.digest = entry.stateHash;
    this.entryHash = entry.entryHash;
  }

  private checkReceipt(receipt: Receipt, revision: number): void {
    const last = this.watermarks.get(receipt.actor);
    if (
      !this.players.includes(receipt.actor) ||
      !natural(receipt.actionId) ||
      receipt.actionId <= (last?.actionId ?? 0) ||
      !natural(revision) ||
      revision === 0 ||
      receipt.revision !== revision ||
      !/^masa-json-i1-sha256-v1:[0-9a-f]{64}$/.test(receipt.actionHash)
    )
      throw new TypeError('Invalid engine receipt');
  }
}

export async function replayView<
  View extends ViewState & Json,
  Event extends Json,
>(
  game: {
    readonly manifest: Manifest;
    reduceView(view: View, event: Event, at: number): View;
  },
  sha256: Sha256,
  viewer: Viewer,
  start: ViewSnapshot<NoInfer<View>>,
  tail: readonly ViewCommit<NoInfer<Event>>[],
): Promise<ViewSnapshot<View>> {
  const identity = copyJson(game.manifest);
  const audience = copyJson(viewer);
  let current: ViewSnapshot<View> = copyJson(start);
  const entries = tail.map(copyJson);
  checkHead(current.head);
  if (
    current.view.kind !== 'view' ||
    current.viewHash !==
      (await viewHash(sha256, identity, audience, current.head, current.view))
  )
    throw new TypeError('Snapshot view hash mismatch');
  for (const entry of entries) {
    checkNext(current.head, entry.head);
    const view = copyJson(
      game.reduceView(current.view, entry.event, entry.head.at),
    );
    const digest = await viewHash(sha256, identity, audience, entry.head, view);
    if (view.kind !== 'view' || entry.viewHash !== digest)
      throw new TypeError('Commit view hash mismatch');
    current = copyJson({ head: entry.head, view, viewHash: digest });
  }
  return current;
}
