import { Authority, PROTOCOL_VERSION } from "../src/runtime.ts";
import type { AuthorityHead, CommitOutcome, Proposal } from "../src/runtime.ts";
import type { Json } from "../src/canonical.ts";
import type { Viewer } from "../src/contract.ts";
import { cardIds, toyDraw } from "../src/toy-draw.ts";
import type { CardId } from "../src/toy-draw.ts";
import { toyRace } from "../src/toy-race.ts";

export const spectator: Viewer = { kind: "spectator" };
export const player = (playerId: string): Viewer => ({ kind: "player", playerId });

export function roster(size: number): string[] {
  return Array.from({ length: size }, (_, seat) => "p" + seat);
}

export function proposal(position: AuthorityHead, actionId: string, action: unknown): Proposal {
  return {
    version: PROTOCOL_VERSION,
    matchId: position.matchId,
    epoch: position.epoch,
    expectedRevision: position.revision,
    actionId,
    action,
  };
}

export function committed<Event extends Json, ProjectedEvent extends Json>(outcome: CommitOutcome<Event, ProjectedEvent>) {
  if (!outcome.ok || outcome.duplicate) throw new Error(outcome.ok ? "Unexpected duplicate" : outcome.code);
  return outcome;
}

export function newDraw(players: readonly string[], facts: readonly CardId[] = cardIds) {
  return new Authority(toyDraw, { matchId: "draw", epoch: 3, at: 0, config: { players }, facts });
}

export function newRace(players: readonly string[]) {
  return new Authority(toyRace, { matchId: "race", epoch: 3, at: 0, config: { players }, facts: null });
}

export function drawStep(engine: ReturnType<typeof newDraw>, preference: number) {
  const publicView = engine.snapshot(spectator).view;
  const actor = publicView.players[publicView.turn]!;
  const hand = engine.snapshot(player(actor)).view.hand!;
  const canDraw = hand.length < 3 && publicView.pileCount + publicView.discard.length > 0;
  const draw = canDraw && (hand.length === 0 || preference % 3 < 2);
  const action = draw ? { type: "draw" } : { type: "play", card: hand[preference % hand.length]! };
  const id = "step-" + engine.position.revision;
  const facts = draw && publicView.pileCount === 0 ? [...publicView.discard].reverse() : null;
  const at = engine.position.at + 1;
  return committed(engine.commit(actor, proposal(engine.position, id, action), () => ({ at, facts })));
}

export function drawLog(players: readonly string[], deck: readonly CardId[], preferences: readonly number[]) {
  const engine = newDraw(players, deck);
  const entries = [];
  for (const preference of preferences) {
    if (engine.result()) break;
    entries.push(drawStep(engine, preference).entry);
  }
  return { engine, entries };
}
