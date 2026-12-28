import { canonical, canonicalBytes, hash, parseCanonical } from "../src/canonical.ts";
import { diceCommitment, evaluateDice } from "../src/commit-reveal.ts";
import type { DiceMessage, DiceRound } from "../src/commit-reveal.ts";
import { Authority, replayView } from "../src/runtime.ts";
import type { AuthorityEntry, Checkpoint, Proposal, ViewCommit, ViewSnapshot } from "../src/runtime.ts";
import { cardIds, toyDraw } from "../src/toy-draw.ts";
import type { DrawEvent, DrawState, DrawView, DrawViewEvent } from "../src/toy-draw.ts";
import { toyRace } from "../src/toy-race.ts";
import type { RaceEvent } from "../src/toy-race.ts";
import { committed, newDraw, newRace, player, proposal, roster, spectator } from "../test/scenarios.ts";

type Command = {
  readonly actor: string;
  readonly request: Proposal;
  readonly input: { readonly at: number; readonly facts: unknown };
};

export const racePlayers = roster(4);
export const drawPlayers = roster(6);
const raceDice = [4, 2, 3, 1, 3, 3, 2, 1, 4, 1, 1, 2, 5, 1, 1, 2, 6];

export function raceFixture() {
  const engine = newRace(racePlayers);
  const initial = engine.checkpoint();
  const start = engine.snapshot(spectator);
  const commands: Command[] = [];
  const entries: AuthorityEntry<RaceEvent>[] = [];
  const events: ViewCommit<RaceEvent>[] = [];

  raceDice.forEach((facts, index) => {
    const actor = racePlayers[index % racePlayers.length]!;
    const request = proposal(engine.position, "race-" + index, { type: "roll" });
    const input = { at: index + 1, facts };
    const step = committed(engine.commit(actor, request, () => input));
    commands.push({ actor, request, input });
    entries.push(step.entry);
    events.push(step.forViewer(spectator));
  });

  const final = engine.checkpoint();
  const rebuilt = new Authority(toyRace, { checkpoint: initial, tail: entries }).checkpoint();
  const visible = replayView(toyRace, spectator, start, events);
  if (canonical(final) !== canonical(rebuilt) || canonical(visible) !== canonical(engine.snapshot(spectator)) ||
    visible.view.winner !== "p0" || canonical(visible.view.positions) !== "[24,7,7,10]") {
    throw new Error("Race fixture did not reach its expected result");
  }
  return { final, visible, start, entries, commands, events };
}

export function drawFixture() {
  const engine = newDraw(drawPlayers, cardIds);
  const audiences = [spectator, ...drawPlayers.map(player)];
  const streams = audiences.map((viewer) => ({
    viewer, start: engine.snapshot(viewer), events: [] as ViewCommit<DrawViewEvent>[],
  }));
  const initial = engine.checkpoint();
  let checkpoint = initial;
  const commands: Command[] = [];
  const entries: AuthorityEntry<DrawEvent>[] = [];
  const snapshots: ViewSnapshot<DrawView>[] = streams.map(({ start }) => start);
  const split = 31;
  let recycled = 0;

  for (let index = 0; index < 72; index++) {
    const view = engine.snapshot(spectator).view;
    const actor = drawPlayers[view.turn]!;
    const playing = index % 36 >= 18;
    const hand = engine.snapshot(player(actor)).view.hand!;
    const action = playing ? { type: "play", card: hand[0]! } : { type: "draw" };
    const facts = !playing && view.pileCount === 0 ? view.discard.toReversed() : null;
    const request = proposal(engine.position, "draw-" + index, action);
    const input = { at: index + 1, facts };
    const step = committed(engine.commit(actor, request, () => input));
    if (step.entry.event.type === "drawn" && step.entry.event.replenished !== null) recycled++;
    commands.push({ actor, request, input });
    entries.push(step.entry);
    for (const { viewer, events } of streams) {
      events.push(step.forViewer(viewer));
      snapshots.push(engine.snapshot(viewer));
    }
    if (entries.length === split) {
      const wire = canonicalBytes(engine.checkpoint());
      checkpoint = parseCanonical(wire) as unknown as Checkpoint<DrawState>;
    }
  }

  const final = engine.checkpoint();
  const rebuilt = new Authority(toyDraw, { checkpoint, tail: entries.slice(split) }).checkpoint();
  const fullReplay = new Authority(toyDraw, { checkpoint: initial, tail: entries }).checkpoint();
  if (recycled !== 1 || canonical(final) !== canonical(rebuilt) || canonical(final) !== canonical(fullReplay) ||
    final.state.discard.length !== cardIds.length || final.state.hands.some((hand) => hand.length !== 0)) {
    throw new Error("Draw fixture did not recover the expected state");
  }

  const visible = streams.map(({ viewer, start, events }) => {
    const replayed = replayView(toyDraw, viewer, start, events);
    if (canonical(replayed) !== canonical(engine.snapshot(viewer))) throw new Error("View replay diverged");
    return replayed;
  });
  return { final, visible, entries, snapshots, streams, commands, recycled };
}

export function runFixture() {
  const race = raceFixture();
  const draw = drawFixture();
  const round: DiceRound = { matchId: "fixture", epoch: 3, round: 1, players: ["a", "b"], commitDeadline: 8, revealDeadline: 15 };
  const players = round.players.map((id, index) => ({ id, nonce: String(index + 1).repeat(64) }));
  const transcript: DiceMessage[] = [
    ...players.map(({ id, nonce }) => ({ type: "commit" as const, player: id, at: 1, digest: diceCommitment(round, id, nonce) })),
    ...players.map(({ id, nonce }) => ({ type: "reveal" as const, player: id, at: 10, nonce })),
  ];
  const die = evaluateDice(round, transcript, 10);
  return {
    raceCommits: race.entries.length,
    drawCommits: draw.entries.length,
    drawViewers: draw.streams.length,
    drawRecycles: draw.recycled,
    raceStateHash: race.final.stateHash,
    drawStateHash: draw.final.stateHash,
    fullTraceHash: hash("fixture-authority-traces", [race.entries, draw.entries]),
    viewerTraceHash: hash("fixture-viewer-traces", [race.events, draw.streams.map(({ events }) => events)]),
    viewerEndHash: hash("fixture-viewer-heads", [race.visible, draw.visible]),
    diceTranscriptHash: hash("fixture-open-dice", [round, transcript, die]),
  };
}
