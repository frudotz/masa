import { canonical } from '@masa/game-engine';
import type { Json } from '@masa/game-sdk';
import {
  diceCommitment,
  diceRound,
  eventDigest,
  openCommittedRoll,
  retryDice,
} from '@masa/protocol';
import type { DiceRound } from '@masa/protocol';
import type { Decision, Position } from '@masa/network';
import type { Secret } from '@masa/game-fleet';
import { fleet } from '@masa/game-fleet';
import {
  Engine,
  commitFleet,
  fleetFacts,
  initial,
  layout,
  name,
  player,
  salt,
  sha,
  spectator,
  throwsPair,
} from './rules';
import type { Action, Entry } from './rules';
import { Port } from './port';
import type { Intent, Proposal, Table } from './port';

type Detail = { c?: string; s?: string };
type Draft = {
  die: number | [number, number] | null;
  public: Detail;
  future: string | null;
};
type Step = {
  entry: Entry | null;
  forced: Entry | null;
  round: DiceRound | null;
  requested: boolean;
  draft: Draft;
  result: Proposal['result'];
  event: string;
};
const validHash = (value: string | undefined) =>
  typeof value === 'string' &&
  /^masa-json-i1-sha256-v1:[a-f0-9]{64}$/.test(value);

/**
 * The dice that a commitment and its nonce stand for. A pair takes the second die from the same
 * opening under attempt 0: real attempts are numbered by epoch, from 1, so the two never share a
 * hash input and neither can be chosen after the nonce is known.
 */
export async function openRoll(
  round: DiceRound,
  seat: number,
  nonce: string,
  secret: string,
  pair: boolean,
): Promise<number | [number, number] | null> {
  const first = await openCommittedRoll(sha, round, seat, nonce, secret);
  if (first === null || !pair) return first;
  const other = { ...round, attempt: 0 };
  const second = await openCommittedRoll(sha, other, seat, nonce, secret);
  return second === null ? null : [first, second];
}

/** Every voter runs an Authority. Only the public projection has to agree in fleet. */
export class Replay extends Port {
  private readonly engine: Promise<Engine>;
  private round: DiceRound | null = null;
  private future: string | null = null;
  private requested = false;
  private rolls = 0;
  /** This seat has chosen its fleet. The rival's commitment may have taken the revision. */
  private placed = false;
  constructor(table: Table) {
    super(table);
    this.view = initial(table.game, table.order, table.me, table.options);
    this.engine = Engine.create(
      table.game,
      table.start.match,
      table.order,
      table.first,
      table.options,
    );
  }
  request(action: NonNullable<Intent>) {
    const round = this.round;
    if (
      !round ||
      !this.view ||
      !('rolled' in this.view) ||
      this.requested ||
      action.epoch !== round.epoch ||
      action.seat !== round.authority ||
      this.table.order[this.view.turn] !== round.authority ||
      canonical(action.payload) !== canonical({ type: 'roll' })
    )
      return null;
    return round.contributor;
  }
  async reply(action: NonNullable<Intent>) {
    const round = this.round!;
    const nonce = await this.table.storage.once(
      ['nonce', action.start, round.roll, round.attempt].join(':'),
      salt,
    );
    return { type: 'roll', nonce };
  }
  override get automatic(): Action | null {
    const { view } = this;
    if (
      this.placed &&
      view &&
      'shots' in view &&
      !view.end &&
      !view.commitments[this.seat]
    )
      return { type: 'place' };
    return this.requested && this.round?.contributor === this.table.me
      ? { type: 'roll' }
      : null;
  }
  override get waiting() {
    return (
      this.view !== null &&
      'rolled' in this.view &&
      (this.requested ||
        (!this.round && this.view.rolled === null && !this.view.end))
    );
  }

  override async submit(at: Position, action: Action) {
    const { storage, me } = this.table;
    if (action.type === 'place') {
      if (
        !this.view ||
        !('shots' in this.view) ||
        this.view.commitments[this.seat]
      )
        return null;
      const secret = await storage.once('fleet:' + at.start, () =>
        layout(action.layout),
      );
      this.placed = true;
      const commitment = await commitFleet(at.start)(
        this.seat,
        secret.layout,
        secret.salt,
      );
      return { payload: { type: 'commit', commitment } };
    }
    if (action.type === 'commit' || action.type === 'remove-seat') return null;
    if (action.type === 'roll') {
      const r = this.round;
      if (!r || r.epoch !== at.epoch || Object.keys(action).length !== 1)
        return null;
      if (r.contributor === me) {
        const nonce = await storage.once(
          ['nonce', at.start, r.roll, r.attempt].join(':'),
          salt,
        );
        return { payload: { type: 'roll', nonce } };
      }
    }
    return { payload: action };
  }

  async decide(
    at: Position,
    action: Intent,
    _opening?: Json,
    asked?: number | null,
  ): Promise<Decision | null> {
    // A contributor cannot start a host roll. The hub must have stored its own request first.
    if (
      action &&
      this.round &&
      this.view &&
      'rolled' in this.view &&
      this.table.order[this.view.turn] === this.round.authority &&
      (action.payload as Action | null)?.type === 'roll' &&
      asked !== action.seat
    )
      return null;
    const step = await this.compute(at, action);
    return (
      step && { event: step.event, result: step.result, secret: step.draft }
    );
  }
  detail(secret: Json): Json {
    const draft = secret as Draft;
    return draft.public ?? secret;
  }
  async check(at: Position, entry: Proposal, action: Intent, detail: Json) {
    try {
      if (!detail || typeof detail !== 'object' || Array.isArray(detail))
        return false;
      const step = await this.compute(at, action, detail as Detail);
      return (
        !!step &&
        step.event === entry.event &&
        canonical(step.result) === canonical(entry.result)
      );
    } catch {
      return false;
    }
  }
  async apply(at: Position, body: Proposal, action: Intent, secret: Json) {
    const engine = await this.engine;
    const step = await this.compute(at, action, this.detail(secret) as Detail);
    if (!step || step.event !== body.event)
      throw new Error('Invalid committed entry');
    if (step.entry) {
      await engine.apply(step.entry);
      if (step.forced) await engine.apply(step.forced);
      this.view = engine.project(this.table.me);
      this.events = [
        engine.rules.projectEvent(step.entry.event, player(this.table.me)),
        ...(step.forced
          ? [
              engine.rules.projectEvent(
                step.forced.event,
                player(this.table.me),
              ),
            ]
          : []),
      ];
      this.revision = at.revision;
      if (this.table.game === 'chess') this.past.push(this.events[0]!);
      if ('shots' in this.view && !this.view.commitments[this.seat])
        this.placed = !!(await this.table.storage.update('fleet:' + at.start));
    } else {
      this.events = [];
      this.revision = at.revision;
    }
    if (step.draft.public.s) this.rolls++;
    if (step.draft.public.c) this.future = (secret as Draft).future ?? null;
    this.round = step.round;
    this.requested = step.requested;
  }

  /** A GRANT is applied by Match before its members can appear in Position. No input supplies facts. */
  private async compute(
    at: Position,
    intent: Intent,
    received?: Detail,
  ): Promise<Step | null> {
    const engine = await this.engine;
    const { state } = engine;
    const { start, order, storage, me } = this.table;
    const { members, epoch } = at;
    const hub = members.includes(start.authority)
      ? start.authority
      : members[0]!;
    let round = this.round;
    let requested = this.requested;
    let actor = intent?.seat ?? hub;
    let input = intent?.payload as Action | null | undefined;
    let facts: Json = null;
    const detail: { c?: string; s?: string } = {};
    if (
      intent &&
      (!input || input.type === 'remove-seat' || !members.includes(actor))
    )
      return null;

    if ('rolled' in state) {
      // Only the race goes on without a seat. With two players a departure ends the match.
      const removed =
        'pawns' in state
          ? order.findIndex(
              (seat, i) =>
                !members.includes(seat) && state.status[i] !== 'removed',
            )
          : -1;
      if (removed >= 0) {
        if (intent || epoch <= 1) return null;
        input = { type: 'remove-seat', seat: removed };
        facts = { removed };
        // One seat leaves with each GRANT, and who replaces the contributor depends on the order.
        for (const { number, members, authority } of at.epochs)
          if (round && number > round.epoch) {
            round = retryDice(round, { epoch: number, members, authority });
            if (!round.commitment) requested = false;
          }
      } else if (!intent) {
        if (round || state.rolled !== null || state.end) return null;
      } else if (input?.type === 'roll') {
        if (!round || !round.commitment || state.rolled !== null) return null;
        const roller = order[state.turn]!;
        if (
          !requested &&
          actor === roller &&
          actor !== round.contributor &&
          actor !== hub
        ) {
          if (canonical(input) !== canonical({ type: 'roll' })) return null;
          // A signed roll request precedes a substitute's nonce, even when the host rolls.
          requested = true;
          input = null;
        } else {
          const nonce = (input as { nonce?: string }).nonce;
          if (
            (!requested && actor !== roller && roller !== hub) ||
            typeof nonce !== 'string' ||
            canonical(input) !== canonical({ type: 'roll', nonce })
          )
            return null;
          const secret = received ? received.s : this.future;
          if (typeof secret !== 'string') return null;
          facts = await openRoll(
            round,
            actor,
            nonce,
            secret,
            throwsPair(state),
          );
          if (facts === null) return null;
          detail.s = secret;
          actor = roller;
          input = { type: 'roll' };
          round = null;
          requested = false;
        }
      } else if (requested) return null;
    } else if (!intent) return null;
    if ('shots' in state && input) {
      const seat = order.indexOf(actor);
      if (!fleet.validate(state, input, { actor: name(actor) }).ok) return null;
      const held =
        actor === me && input.type === 'commit'
          ? await storage.update<Secret>('fleet:' + at.start)
          : null;
      facts = await fleetFacts(state, at.start, seat, input, held ?? null);
    }
    const entry = input
      ? await engine.prepare(actor, input, at.at, epoch, facts)
      : null;
    if (input && !entry) return null;
    const forced = entry ? await engine.forced(entry, actor) : null;
    const after = entry ? engine.next(entry) : state;
    const next = forced
      ? engine.rules.reduce(after, forced.event, at.at)
      : after;
    let future: string | null = null;
    // Seats that left before this one was taken out follow at once. The turn may still be theirs.
    const isSettled =
      !('pawns' in next) ||
      order.every(
        (seat, i) => members.includes(seat) || next.status[i] === 'removed',
      );
    if ('rolled' in next && !next.end && next.rolled === null && isSettled) {
      const roller = order[next.turn]!;
      if (round && !members.includes(round.roller)) {
        round = { ...round, roller };
        requested = false;
      }
      // A Tavla continuation is its first opening roll. The commitment can
      // be ready between games, but the nonce still follows the roll request.
      round ??= diceRound({
        room: start.room,
        start: at.start,
        epoch,
        authority: hub,
        members,
        roller,
        roll: this.rolls + (detail.s ? 2 : 1),
      });
      if (!round.commitment) {
        if (!received) future = salt();
        const c = received
          ? received.c
          : await diceCommitment(sha, at.start, round.roll, future!);
        if (
          !c ||
          !validHash(c) ||
          round.retired.some((item) => item.commitment === c)
        )
          return null;
        detail.c = c;
        round = { ...round, commitment: c };
      }
    }
    if (received && canonical(received) !== canonical(detail)) return null;
    const common =
      'shots' in next ? fleet.project(next, spectator) : (entry?.event ?? null);
    const event = await eventDigest(
      sha,
      'open',
      at,
      [common, forced?.event ?? null, detail, requested],
      null,
    );
    return {
      entry,
      forced,
      round,
      requested,
      draft: {
        die: detail.s ? (facts as Draft['die']) : null,
        public: detail,
        future,
      },
      result: engine.result(next),
      event,
    };
  }
}
