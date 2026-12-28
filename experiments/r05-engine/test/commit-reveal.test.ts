import { expect, it } from "vitest";
import { diceCommitment, evaluateDice } from "../src/commit-reveal.ts";
import type { DiceMessage, DiceRound } from "../src/commit-reveal.ts";

const round: DiceRound = {
  matchId: "dice-fixture", epoch: 3, round: 2, players: ["a", "b"], commitDeadline: 10, revealDeadline: 20,
};
const a = "01".repeat(32);
const b = "02".repeat(32);

const commits: readonly DiceMessage[] = [
  { type: "commit", player: "a", at: 4, digest: diceCommitment(round, "a", a) },
  { type: "commit", player: "b", at: 5, digest: diceCommitment(round, "b", b) },
];
const revealA = { type: "reveal", player: "a", at: 12, nonce: a } as const;
const revealB = { type: "reveal", player: "b", at: 12, nonce: b } as const;

it("binds commitments to participant, match, epoch, round, deadlines and roster order", () => {
  const base = diceCommitment(round, "a", a);
  expect(diceCommitment(round, "b", a)).not.toBe(base);
  for (const context of [
    { matchId: "other" }, { epoch: 4 }, { round: 3 }, { commitDeadline: 9 },
    { revealDeadline: 19 }, { players: ["b", "a"] },
  ]) {
    expect(diceCommitment({ ...round, ...context }, "a", a)).not.toBe(base);
  }
  expect(() => diceCommitment(round, "a", "01")).toThrow("Invalid dice contribution");
});

it("validates transcript order, locked participants, openings, duplicates and deadlines", () => {
  expect(() => evaluateDice(round, [commits[0]!, revealA], 12)).toThrow("Invalid dice reveal");
  expect(() => evaluateDice(round, [...commits, { ...revealA, nonce: b }], 12)).toThrow("Invalid dice reveal");
  expect(() => evaluateDice(round, [...commits, revealA, revealA], 12)).toThrow("Invalid dice reveal");
  expect(() => evaluateDice(round, [...commits, { ...revealA, at: 21 }], 21)).toThrow("Invalid dice reveal");
  expect(() => evaluateDice(round, [...commits, { ...revealA, player: "c" }], 12)).toThrow("Invalid dice message order");
  expect(() => evaluateDice(round, [commits[0]!, { ...commits[1]!, at: 11 }], 12)).toThrow("Invalid dice commitment");
  expect(evaluateDice(round, [commits[0]!], 11)).toEqual({ status: "aborted", phase: "commit", missing: ["b"] });
  const complete = evaluateDice(round, [...commits, revealA, revealB], 12);
  expect(complete).toMatchObject({ status: "rolled" });
  if (complete.status !== "rolled") throw new Error("Expected a completed roll");
  expect(complete.die).toBeGreaterThanOrEqual(1);
  expect(complete.die).toBeLessThanOrEqual(6);
  expect(evaluateDice(round, [commits[1]!, { ...commits[0]!, at: 6 }, revealB, revealA], 12)).toEqual(complete);
});

it("demonstrates the selective-abort limit with a withheld final reveal", () => {
  const prefix = [...commits, revealA];
  expect(evaluateDice(round, [...prefix, revealB], 20)).toMatchObject({ status: "rolled" });
  expect(evaluateDice(round, prefix, 20)).toEqual({ status: "pending", phase: "reveal", missing: ["b"] });
  expect(evaluateDice(round, prefix, 21)).toEqual({ status: "aborted", phase: "reveal", missing: ["b"] });
});
