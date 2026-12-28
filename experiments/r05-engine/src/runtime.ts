import { canonical, freezeJson, hash } from "./canonical.ts";
import type { Json } from "./canonical.ts";
import type { FullState, GameError, GameModule, Rejected, Viewer, ViewState } from "./contract.ts";

export const PROTOCOL_VERSION = 1;

export type AuthorityHead = {
  readonly version: typeof PROTOCOL_VERSION;
  readonly matchId: string;
  readonly epoch: number;
  readonly revision: number;
  readonly at: number;
};

export type Proposal = {
  readonly version: number;
  readonly matchId: string;
  readonly epoch: number;
  readonly expectedRevision: number;
  readonly actionId: string;
  readonly action: unknown;
};

type Receipt = {
  readonly actor: string;
  readonly actionId: string;
  readonly requestHash: string;
  readonly revision: number;
};

export type AuthorityEntry<Event extends Json> = {
  readonly head: AuthorityHead;
  readonly receipt: Receipt;
  readonly event: Event;
  readonly stateHash: string;
};

export type Checkpoint<State extends Json> = {
  readonly head: AuthorityHead;
  readonly state: State;
  readonly stateHash: string;
  readonly receipts: readonly Receipt[];
  readonly checkpointHash: string;
};

export type ViewSnapshot<View extends ViewState & Json> = {
  readonly head: AuthorityHead;
  readonly view: View;
  readonly viewHash: string;
};

export type ViewCommit<ProjectedEvent extends Json> = {
  readonly head: AuthorityHead;
  readonly event: ProjectedEvent;
  readonly viewHash: string;
};

export type RejectCode =
  | GameError
  | "version"
  | "match"
  | "epoch"
  | "revision"
  | "action-id"
  | "action-id-conflict"
  | "not-player";

type Ack = {
  readonly actionId: string;
  readonly revision: number;
};

type Committed<Event extends Json, ProjectedEvent extends Json> = {
  readonly ok: true;
  readonly duplicate: false;
  readonly ack: Ack;
  readonly entry: AuthorityEntry<Event>;
  forViewer(viewer: Viewer): ViewCommit<ProjectedEvent>;
};

export type CommitOutcome<Event extends Json, ProjectedEvent extends Json> =
  | Rejected<RejectCode>
  | { readonly ok: true; readonly duplicate: true; readonly ack: Ack }
  | Committed<Event, ProjectedEvent>;

function safeNatural(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0 && !Object.is(value, -0);
}

function isIdentifier(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 128;
}

function validateHead(head: AuthorityHead): void {
  if (head.version !== PROTOCOL_VERSION || !isIdentifier(head.matchId) ||
    !safeNatural(head.epoch) || !safeNatural(head.revision) || !safeNatural(head.at)) {
    throw new Error("Invalid log head");
  }
}

function follow(previous: AuthorityHead, next: AuthorityHead): void {
  validateHead(next);
  if (next.matchId !== previous.matchId || next.epoch !== previous.epoch ||
    next.revision !== previous.revision + 1 || next.at < previous.at) {
    throw new Error("Noncontiguous commit");
  }
}

function stateDigest(game: string, head: AuthorityHead, state: Json): string {
  return hash("authority-state", [game, head, state]);
}

function viewDigest(game: string, viewer: Viewer, head: AuthorityHead, view: Json): string {
  return hash("viewer-state", [game, viewer, head, view]);
}

function gameKey(manifest: { readonly id: string; readonly version: number }): string {
  return manifest.id + "/" + manifest.version;
}

function receiptKey(actor: string, actionId: string): string {
  return canonical([actor, actionId]);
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
  private readonly key: string;
  private readonly module: GameModule<State, Action, Event, View, ProjectedEvent, Config, InitFacts>;
  private head: AuthorityHead;
  private state: State;
  private stateHash: string;
  private readonly receipts = new Map<string, Receipt>();

  constructor(
    module: GameModule<State, Action, Event, View, ProjectedEvent, Config, InitFacts>,
    initialization:
      | { readonly matchId: string; readonly epoch: number; readonly at: number; readonly config: Config; readonly facts: InitFacts }
      | { readonly checkpoint: Checkpoint<State>; readonly tail: readonly AuthorityEntry<Event>[] },
  ) {
    this.module = module;
    this.key = gameKey(module.manifest);
    if ("checkpoint" in initialization) {
      const { head, state, stateHash, receipts, checkpointHash } = structuredClone(initialization.checkpoint);
      validateHead(head);
      if (stateHash !== stateDigest(this.key, head, state) ||
        checkpointHash !== hash("checkpoint", [stateHash, receipts]) ||
        receipts.length !== head.revision) {
        throw new Error("Invalid checkpoint");
      }
      this.head = freezeJson(head);
      this.state = freezeJson(state);
      this.stateHash = stateHash;
      receipts.forEach((receipt, index) => this.recordReceipt(receipt, index + 1));
      for (const entry of initialization.tail) this.replay(entry);
    } else {
      const { matchId, epoch, at, config, facts } = initialization;
      this.head = freezeJson({ version: PROTOCOL_VERSION, matchId, epoch, at, revision: 0 });
      validateHead(this.head);
      this.state = freezeJson(module.create(config, facts));
      this.stateHash = stateDigest(this.key, this.head, this.state);
    }
  }

  get position(): AuthorityHead {
    return this.head;
  }

  result() {
    return this.module.result(this.state);
  }

  checkpoint(): Checkpoint<State> {
    const receipts = [...this.receipts.values()];
    return freezeJson({
      head: this.head,
      state: this.state,
      stateHash: this.stateHash,
      receipts,
      checkpointHash: hash("checkpoint", [this.stateHash, receipts]),
    });
  }

  snapshot(viewer: Viewer): ViewSnapshot<View> {
    const view = this.module.project(this.state, viewer);
    return freezeJson({ head: this.head, view, viewHash: viewDigest(this.key, viewer, this.head, view) });
  }

  advanceEpoch(epoch: number): void {
    if (!safeNatural(epoch) || epoch <= this.head.epoch) throw new Error("Invalid authority epoch");
    const head = freezeJson({ ...this.head, epoch });
    const stateHash = stateDigest(this.key, head, this.state);
    this.head = head;
    this.stateHash = stateHash;
  }

  commit(actor: string, proposal: Proposal, supply: () => { readonly at: number; readonly facts: unknown }):
    CommitOutcome<Event, ProjectedEvent> {
    if (proposal.version !== PROTOCOL_VERSION) return { ok: false, code: "version" };
    if (proposal.matchId !== this.head.matchId) return { ok: false, code: "match" };
    if (proposal.epoch !== this.head.epoch) return { ok: false, code: "epoch" };
    if (!this.module.hasPlayer(this.state, actor)) return { ok: false, code: "not-player" };
    if (!isIdentifier(proposal.actionId)) return { ok: false, code: "action-id" };
    if (!safeNatural(proposal.expectedRevision)) return { ok: false, code: "revision" };

    let action: string;
    try {
      action = canonical(proposal.action);
    } catch (error) {
      if (error instanceof TypeError) return { ok: false, code: "invalid-action" };
      throw error;
    }
    const requestHash = hash("action-proposal", [proposal.expectedRevision, action]);
    const previous = this.receipts.get(receiptKey(actor, proposal.actionId));
    if (previous) {
      if (previous.requestHash !== requestHash) return { ok: false, code: "action-id-conflict" };
      return { ok: true, duplicate: true, ack: { actionId: previous.actionId, revision: previous.revision } };
    }
    if (proposal.expectedRevision !== this.head.revision) return { ok: false, code: "revision" };
    return this.commitNew(actor, proposal.actionId, requestHash, JSON.parse(action) as unknown, supply);
  }

  private commitNew(actor: string, actionId: string, requestHash: string, action: unknown,
    supply: () => { readonly at: number; readonly facts: unknown }): CommitOutcome<Event, ProjectedEvent> {
    const context = { actor };
    const validated = this.module.validate(this.state, action, context);
    if (!validated.ok) return validated;
    const previous = this.head;
    const { at, facts } = supply();
    if (previous !== this.head) return { ok: false, code: "revision" };
    if (!safeNatural(at) || at < previous.at || !safeNatural(previous.revision + 1)) {
      return { ok: false, code: "invalid-facts" };
    }
    const decided = this.module.decide(this.state, validated.value, context, facts);
    if (!decided.ok) return decided;

    const head = { ...previous, at, revision: previous.revision + 1 };
    const state = freezeJson(this.module.reduce(this.state, decided.value, at));
    const stateHash = stateDigest(this.key, head, state);
    const receipt = { actor, actionId, requestHash, revision: head.revision };
    const entry = freezeJson({ head, receipt, event: decided.value, stateHash });
    this.apply(entry, state);

    return {
      ok: true,
      duplicate: false,
      ack: { actionId, revision: head.revision },
      entry,
      forViewer: (viewer) => freezeJson({
        head,
        event: this.module.projectEvent(entry.event, viewer),
        viewHash: viewDigest(this.key, viewer, head, this.module.project(state, viewer)),
      }),
    };
  }

  private recordReceipt(receipt: Receipt, revision: number): void {
    const key = receiptKey(receipt.actor, receipt.actionId);
    if (receipt.revision !== revision || !this.module.hasPlayer(this.state, receipt.actor) ||
      !isIdentifier(receipt.actionId) || this.receipts.has(key)) {
      throw new Error("Invalid receipt");
    }
    this.receipts.set(key, freezeJson(receipt));
  }

  private apply(entry: AuthorityEntry<Event>, state: State): void {
    this.recordReceipt(entry.receipt, entry.head.revision);
    this.head = entry.head;
    this.state = state;
    this.stateHash = entry.stateHash;
  }

  private replay(input: AuthorityEntry<Event>): void {
    follow(this.head, input.head);
    const entry = freezeJson(structuredClone(input));
    const state = freezeJson(this.module.reduce(this.state, entry.event, entry.head.at));
    if (entry.stateHash !== stateDigest(this.key, entry.head, state)) throw new Error("Authority state hash mismatch");
    this.apply(entry, state);
  }
}

type ClientModule<View, Event> = {
  readonly manifest: { readonly id: string; readonly version: number };
  reduceView(view: View, event: Event, at: number): View;
};

export function replayView<View extends ViewState & Json, Event extends Json>(
  module: ClientModule<View, Event>, viewer: Viewer, start: ViewSnapshot<View>, tail: readonly ViewCommit<Event>[],
): ViewSnapshot<View> {
  validateHead(start.head);
  const key = gameKey(module.manifest);
  if (start.viewHash !== viewDigest(key, viewer, start.head, start.view)) throw new Error("Snapshot view hash mismatch");
  let current = freezeJson(structuredClone(start));
  for (const input of tail) {
    const commit = structuredClone(input);
    follow(current.head, commit.head);
    const view = module.reduceView(current.view, commit.event, commit.head.at);
    const viewHash = viewDigest(key, viewer, commit.head, view);
    if (commit.viewHash !== viewHash) throw new Error("Commit view hash mismatch");
    current = freezeJson({ head: commit.head, view, viewHash });
  }
  return current;
}
