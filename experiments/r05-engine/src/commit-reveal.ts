import { HASH_VERSION, hash } from "./canonical.ts";
import { validateRoster } from "./toy-common.ts";

const noncePattern = /^[0-9a-f]{64}$/;
const digestPattern = new RegExp("^" + HASH_VERSION + ":[0-9a-f]{64}$");

export type DiceRound = {
  readonly matchId: string;
  readonly epoch: number;
  readonly round: number;
  readonly players: readonly string[];
  readonly commitDeadline: number;
  readonly revealDeadline: number;
};

export type DiceMessage =
  | { readonly type: "commit"; readonly player: string; readonly at: number; readonly digest: string }
  | { readonly type: "reveal"; readonly player: string; readonly at: number; readonly nonce: string };

export type DiceOutcome =
  | { readonly status: "pending"; readonly phase: "commit" | "reveal"; readonly missing: readonly string[] }
  | { readonly status: "aborted"; readonly phase: "commit" | "reveal"; readonly missing: readonly string[] }
  | { readonly status: "rolled"; readonly die: number };

function isTick(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0 && !Object.is(value, -0);
}

function validateRound(round: DiceRound): void {
  validateRoster(round.players, 4);
  if (typeof round.matchId !== "string" || round.matchId.length === 0 || round.matchId.length > 128 ||
    ![round.epoch, round.round, round.commitDeadline, round.revealDeadline].every(isTick) ||
    round.commitDeadline >= round.revealDeadline) {
    throw new Error("Invalid dice round");
  }
}

function roundScope(round: DiceRound) {
  return [round.matchId, round.epoch, round.round, round.players, round.commitDeadline, round.revealDeadline] as const;
}

export function diceCommitment(round: DiceRound, player: string, nonce: string): string {
  validateRound(round);
  if (!round.players.includes(player) || !noncePattern.test(nonce)) throw new Error("Invalid dice contribution");
  return hash("open-dice-commitment", [roundScope(round), player, nonce]);
}

export function evaluateDice(round: DiceRound, transcript: readonly DiceMessage[], asOf: number): DiceOutcome {
  validateRound(round);
  if (!isTick(asOf)) throw new Error("Invalid transcript tick");
  const commitments = new Map<string, string>();
  const reveals = new Map<string, string>();
  let previousAt = 0;

  for (const message of transcript) {
    if (!round.players.includes(message.player) || !isTick(message.at) || message.at < previousAt || message.at > asOf) {
      throw new Error("Invalid dice message order");
    }
    previousAt = message.at;
    if (message.type === "commit") {
      if (message.at > round.commitDeadline || commitments.has(message.player) || !digestPattern.test(message.digest)) {
        throw new Error("Invalid dice commitment");
      }
      commitments.set(message.player, message.digest);
    } else {
      if (message.type !== "reveal" || commitments.size !== round.players.length || message.at > round.revealDeadline ||
        reveals.has(message.player) || commitments.get(message.player) !== diceCommitment(round, message.player, message.nonce)) {
        throw new Error("Invalid dice reveal");
      }
      reveals.set(message.player, message.nonce);
    }
  }

  if (commitments.size < round.players.length) {
    return incomplete(round, commitments, "commit", asOf > round.commitDeadline);
  }
  if (reveals.size < round.players.length) {
    return incomplete(round, reveals, "reveal", asOf > round.revealDeadline);
  }

  const contributions = round.players.map((player) => reveals.get(player)!);
  for (let counter = 0; ; counter++) {
    const digest = hash("open-dice-outcome", [roundScope(round), contributions, counter]).split(":")[1]!;
    for (let index = 0; index < digest.length; index += 2) {
      const byte = Number.parseInt(digest.slice(index, index + 2), 16);
      if (byte < 252) return { status: "rolled", die: (byte % 6) + 1 };
    }
  }
}

function incomplete(round: DiceRound, contributions: ReadonlyMap<string, string>,
  phase: "commit" | "reveal", expired: boolean): DiceOutcome {
  return {
    status: expired ? "aborted" : "pending",
    phase,
    missing: round.players.filter((player) => !contributions.has(player)),
  };
}
