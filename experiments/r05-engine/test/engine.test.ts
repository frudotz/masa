import { describe, expect, expectTypeOf, it } from "vitest";
import * as fc from "fast-check";
import { canonical, canonicalBytes, parseCanonical } from "../src/canonical.ts";
import { Authority, replayView } from "../src/runtime.ts";
import { toyRace } from "../src/toy-race.ts";
import { cardIds, toyDraw } from "../src/toy-draw.ts";
import type { DrawState, DrawView } from "../src/toy-draw.ts";
import type { Checkpoint } from "../src/runtime.ts";
import { committed, drawLog, drawStep, newDraw, newRace, player, proposal, roster, spectator } from "./scenarios.ts";

const parameters = { numRuns: 1_000, seed: Number(process.env.FC_SEED ?? 50900) };
const playersArb = fc.integer({ min: 2, max: 6 }).map(roster);
const deckArb = fc.shuffledSubarray([...cardIds], { minLength: cardIds.length, maxLength: cardIds.length });
const preferenceArb = fc.array(fc.integer({ min: 0, max: 31 }), { minLength: 8, maxLength: 55 });
const scenario = fc.tuple(playersArb, deckArb, preferenceArb);

describe("authority invariants", () => {
  it("leaves authority bytes unchanged after a rule-illegal action", () => {
    fc.assert(fc.property(scenario, ([players, deck, preferences]) => {
      const { engine } = drawLog(players, deck, preferences.slice(0, 16));
      const before = engine.checkpoint();
      const currentHand = before.state.hands[before.state.turn]!;
      const actor = players[before.state.turn]!;
      const missing = cardIds.filter((card) => !currentHand.includes(card));
      const unavailable = missing[preferences[0]! % missing.length]!;
      const outcome = engine.commit(actor, proposal(engine.position, "illegal", { type: "play", card: unavailable }),
        () => { throw new Error("Invalid actions must not consume authority facts"); });
      expect(outcome).toEqual({ ok: false, code: "illegal-action" });
      expect(canonicalBytes(engine.checkpoint())).toEqual(canonicalBytes(before));
    }), parameters);
  });

  it("acknowledges duplicate action IDs with one effect across turns and checkpoint recovery", () => {
    fc.assert(fc.property(scenario, ([players, deck, preferences]) => {
      const engine = newDraw(players, deck);
      const first = proposal(engine.position, "same", { type: "draw" });
      const accepted = committed(engine.commit(players[0]!, first, () => ({ at: 1, facts: null })));
      for (const preference of preferences.slice(0, 7)) drawStep(engine, preference);
      const before = engine.checkpoint();
      const restored = new Authority(toyDraw, { checkpoint: before, tail: [] });
      const unused = () => { throw new Error("Duplicates must not consume authority facts"); };
      const expected = { ok: true, duplicate: true, ack: accepted.ack };
      expect(engine.commit(players[0]!, first, unused)).toEqual(expected);
      expect(restored.commit(players[0]!, first, unused)).toEqual(expected);
      expect(engine.commit(players[0]!, { ...first, action: { type: "play", card: 1 } }, unused))
        .toEqual({ ok: false, code: "action-id-conflict" });
      expect(restored.checkpoint()).toEqual(before);
      expect(engine.checkpoint()).toEqual(before);
    }), parameters);
  });

  it("replays the same config and committed events to identical authority bytes and hashes", () => {
    fc.assert(fc.property(scenario, ([players, deck, preferences]) => {
      const { engine, entries } = drawLog(players, deck, preferences);
      const initial = newDraw(players, deck).checkpoint();
      const replayed = new Authority(toyDraw, { checkpoint: initial, tail: entries });
      expect(replayed.checkpoint()).toEqual(engine.checkpoint());
      expect(canonical(replayed.checkpoint())).toBe(canonical(engine.checkpoint()));
    }), parameters);
  });

  it("restores a serialized checkpoint plus tail to the same state and receipts as full replay", () => {
    fc.assert(fc.property(scenario, fc.nat(), ([players, deck, preferences], index) => {
      const { engine, entries } = drawLog(players, deck, preferences);
      const initial = newDraw(players, deck).checkpoint();
      const split = index % (entries.length + 1);
      const prefix = new Authority(toyDraw, { checkpoint: initial, tail: entries.slice(0, split) });
      const checkpoint = parseCanonical(canonicalBytes(prefix.checkpoint())) as unknown as Checkpoint<DrawState>;
      const resumed = new Authority(toyDraw, { checkpoint, tail: entries.slice(split) });
      const replayed = new Authority(toyDraw, { checkpoint: initial, tail: entries });
      expect(canonical(resumed.checkpoint())).toBe(canonical(replayed.checkpoint()));
      expect(resumed.checkpoint().stateHash).toBe(engine.checkpoint().stateHash);

      const original = proposal(initial.head, "step-0", { type: "draw" });
      expect(resumed.commit(players[0]!, original, () => { throw new Error("Restored ID was forgotten"); }))
        .toEqual({ ok: true, duplicate: true, ack: { actionId: "step-0", revision: 1 } });
    }), parameters);
  });

  it("conserves exact inventory and unique card IDs at every revision", () => {
    fc.assert(fc.property(scenario, ([players, deck, preferences]) => {
      const { entries } = drawLog(players, deck, preferences);
      let state = toyDraw.create({ players }, deck);
      for (const { event, head } of entries) {
        state = toyDraw.reduce(state, event, head.at);
        const inventory = [...state.pile, ...state.discard, ...state.hands.flat()];
        expect(inventory.toSorted((a, b) => a - b)).toEqual(cardIds);
        expect(new Set(inventory).size).toBe(cardIds.length);
      }
    }), parameters);
  });

  it("rejects stale epoch, wrong match and stale or ahead revisions without writing", () => {
    fc.assert(fc.property(fc.integer({ min: 1, max: 5000 }), playersArb, (delta, players) => {
      const engine = newDraw(players);
      drawStep(engine, delta);
      engine.advanceEpoch(3 + delta);
      const before = engine.checkpoint();
      const current = proposal(before.head, "next", { type: "draw" });
      const actor = before.state.players[before.state.turn]!;
      const unused = () => { throw new Error("Fenced actions must not consume authority facts"); };
      expect(engine.commit(actor, { ...current, epoch: 3 }, unused)).toEqual({ ok: false, code: "epoch" });
      expect(engine.commit(actor, { ...current, matchId: "draw-" + delta }, unused)).toEqual({ ok: false, code: "match" });
      expect(engine.commit(actor, { ...current, expectedRevision: 0 }, unused)).toEqual({ ok: false, code: "revision" });
      expect(engine.commit(actor, { ...current, expectedRevision: 1 + delta }, unused)).toEqual({ ok: false, code: "revision" });
      expect(engine.checkpoint()).toEqual(before);
    }), parameters);
  });
});

describe("viewer non-interference", () => {
  it("keeps hidden hands, deck order, and opponent draws out of equivalent viewer bytes", () => {
    fc.assert(fc.property(playersArb, deckArb, fc.nat(), (players, deck, choice) => {
      const viewer = choice % players.length === 0 ? spectator : player(players[choice % players.length]!);
      const left = newDraw(players, deck);
      const swapped = [...deck];
      [swapped[0], swapped[players.length]] = [swapped[players.length]!, swapped[0]!];
      const right = newDraw(players, swapped);
      expect(canonicalBytes(left.snapshot(viewer))).toEqual(canonicalBytes(right.snapshot(viewer)));

      for (let i = 0; i < players.length; i++) {
        const a = drawStep(left, 0);
        const b = drawStep(right, 0);
        if (i === 0) expect(a.entry.event).not.toEqual(b.entry.event);
        expect(canonicalBytes(a.forViewer(viewer))).toEqual(canonicalBytes(b.forViewer(viewer)));
      }
      expect(left.checkpoint().state.hands[0]).not.toEqual(right.checkpoint().state.hands[0]);
      expect(left.checkpoint().state.pile).not.toEqual(right.checkpoint().state.pile);
      expect(left.checkpoint().stateHash).not.toBe(right.checkpoint().stateHash);
      expect(canonicalBytes(left.snapshot(viewer))).toEqual(canonicalBytes(right.snapshot(viewer)));

      const nextA = drawStep(left, 0);
      const nextB = drawStep(right, 0);
      expect(nextA.entry.event).not.toEqual(nextB.entry.event);
      expect(canonicalBytes(nextA.forViewer(viewer))).toEqual(canonicalBytes(nextB.forViewer(viewer)));
      expect(canonicalBytes(left.snapshot(viewer))).toEqual(canonicalBytes(right.snapshot(viewer)));
    }), parameters);
  });

  it("keeps recycled order and the recycled card out of opponent and spectator bytes", () => {
    fc.assert(fc.property(playersArb, deckArb, (players, discard) => {
      const state: DrawState = {
        ...toyDraw.create({ players }, discard),
        pile: [],
        discard,
      };
      const results = [discard, [...discard].reverse()].map((permutation) => {
        const accepted = toyDraw.decide(state, { type: "draw" }, { actor: players[0]! }, permutation);
        if (!accepted.ok) throw new Error(accepted.code);
        return { event: accepted.value, next: toyDraw.reduce(state, accepted.value, 1) };
      });
      const [left, right] = results as [typeof results[number], typeof results[number]];
      expect(left.event).not.toEqual(right.event);
      for (const viewer of [spectator, ...players.slice(1).map(player)]) {
        expect(canonicalBytes(toyDraw.projectEvent(left.event, viewer))).toEqual(canonicalBytes(toyDraw.projectEvent(right.event, viewer)));
        expect(canonicalBytes(toyDraw.project(left.next, viewer))).toEqual(canonicalBytes(toyDraw.project(right.next, viewer)));
      }
      expect(toyDraw.project(left.next, player(players[0]!)).hand).toEqual([discard[0]]);
    }), parameters);
  });
});

describe("runtime boundaries", () => {
  it("uses distinct full-state and view types", () => {
    expectTypeOf<DrawView>().not.toExtend<DrawState>();
    expectTypeOf<DrawState>().not.toExtend<DrawView>();
  });

  it("fences old epochs and restores receipts in the new epoch", () => {
    const engine = newRace(["a", "b"]);
    const original = proposal(engine.position, "one", { type: "roll" });
    const authority = () => ({ at: 1, facts: 4 });
    const saved = committed(engine.commit("a", original, authority));
    engine.advanceEpoch(8);
    const transferred = new Authority(toyRace, { checkpoint: engine.checkpoint(), tail: [] });
    expect(transferred.commit("a", original, authority)).toEqual({ ok: false, code: "epoch" });
    expect(transferred.commit("a", { ...original, epoch: 8 }, authority))
      .toEqual({ ok: true, duplicate: true, ack: saved.ack });
    const bob = committed(transferred.commit("b", proposal(transferred.position, "one", { type: "roll" }), authority));
    expect(bob.ack.revision).toBe(2);
  });

  it("rejects spoofing, malformed input, invalid facts and invalid turn", () => {
    const engine = newRace(["a", "b"]);
    const start = engine.checkpoint();
    const cmd = proposal(engine.position, "plain", { type: "roll" });
    const facts = () => ({ at: 1, facts: 1 });
    expect(engine.commit("ghost", cmd, facts)).toEqual({ ok: false, code: "not-player" });
    expect(engine.commit("b", cmd, facts)).toEqual({ ok: false, code: "not-your-turn" });
    expect(engine.commit("a", { ...cmd, version: 999 }, facts)).toEqual({ ok: false, code: "version" });
    expect(engine.commit("a", { ...cmd, action: { type: "roll", die: 6 } }, facts)).toEqual({ ok: false, code: "invalid-action" });
    expect(engine.commit("a", { ...cmd, action: undefined }, facts)).toEqual({ ok: false, code: "invalid-action" });
    expect(engine.commit("a", cmd, () => ({ at: -1, facts: 4 }))).toEqual({ ok: false, code: "invalid-facts" });
    expect(engine.commit("a", cmd, () => ({ at: 1, facts: 0 }))).toEqual({ ok: false, code: "invalid-facts" });
    expect(engine.checkpoint()).toEqual(start);
  });

  it("rejects authority hash mismatch, malformed checkpoint and missing commits", () => {
    const engine = newDraw(["a", "b"]);
    const initial = engine.checkpoint();
    const entry = drawStep(engine, 0).entry;
    const invalid = { ...entry, stateHash: initial.stateHash };
    expect(() => new Authority(toyDraw, { checkpoint: initial, tail: [invalid] })).toThrow("Authority state hash mismatch");
    expect(() => new Authority(toyDraw, { checkpoint: initial, tail: [drawStep(engine, 0).entry] })).toThrow("Noncontiguous");
    expect(() => new Authority(toyDraw, { checkpoint: { ...initial, checkpointHash: "bad" }, tail: [] })).toThrow("Invalid checkpoint");
  });

  it("checks view chain continuity, hash and audience binding", () => {
    const engine = newDraw(["a", "b"]);
    const initial = engine.snapshot(spectator);
    const next = drawStep(engine, 0).forViewer(spectator);
    expect(replayView(toyDraw, spectator, initial, [next])).toEqual(engine.snapshot(spectator));
    expect(() => replayView(toyDraw, player("a"), initial, [])).toThrow("Snapshot view hash mismatch");
    expect(() => replayView(toyDraw, spectator, initial, [{ ...next, viewHash: initial.viewHash }]))
      .toThrow("Commit view hash mismatch");
    engine.advanceEpoch(4);
    const afterTransfer = drawStep(engine, 0).forViewer(spectator);
    expect(() => replayView(toyDraw, spectator, initial, [next, afterTransfer])).toThrow("Noncontiguous");
  });

  it("exposes public plays and the acting player's own draw without the private entry", () => {
    const engine = newDraw(["a", "b"]);
    const a = player("a");
    const b = player("b");
    const drawn = drawStep(engine, 0);
    expect(Object.keys(drawn.forViewer(a)).sort()).toEqual(["event", "head", "viewHash"]);
    expect(drawn.forViewer(a).event).toEqual({ type: "drawn", actor: "a", card: 1, recycled: false });
    expect(drawn.forViewer(b).event).toEqual({ type: "drawn", actor: "a", card: null, recycled: false });
    drawStep(engine, 0);
    const played = drawStep(engine, 2);
    expect(played.forViewer(spectator).event).toEqual({ type: "played", actor: "a", card: 1 });
    expect(engine.snapshot(player("unknown")).view.hand).toBeNull();
  });

  it("finishes a draw match at the score limit and rejects the next turn", () => {
    const engine = newDraw(["a", "b"]);
    for (let index = 0; index < 160 && engine.result() === null; index++) {
      drawStep(engine, index % 4 < 2 ? 0 : 2);
    }
    const final = engine.snapshot(spectator).view;
    expect(engine.result()).toEqual({ winner: final.winner });
    expect(Math.max(...final.scores)).toBeGreaterThanOrEqual(40);
    const actor = final.players[final.turn]!;
    expect(engine.commit(actor, proposal(engine.position, "end", { type: "draw" }), () => ({ at: 161, facts: null })))
      .toEqual({ ok: false, code: "match-ended" });
  });

  it("finishes an open race with an independently specified result", () => {
    const engine = newRace(["a", "b"]);
    const start = engine.snapshot(spectator);
    const log = [];
    for (let i = 0; i < 7; i++) {
      const actor = i % 2 === 0 ? "a" : "b";
      const step = committed(engine.commit(actor, proposal(engine.position, "roll-" + i, { type: "roll" }),
        () => ({ at: i + 1, facts: actor === "a" ? 6 : 1 })));
      expect(step.forViewer(spectator).event).toEqual(step.entry.event);
      log.push(step.forViewer(spectator));
    }
    const played = replayView(toyRace, spectator, start, log);
    expect(played.view.positions).toEqual([24, 3]);
    expect(engine.result()).toEqual({ winner: "a" });
    expect(engine.commit("b", proposal(engine.position, "end", { type: "roll" }), () => ({ at: 8, facts: 3 })))
      .toEqual({ ok: false, code: "match-ended" });
  });
});
