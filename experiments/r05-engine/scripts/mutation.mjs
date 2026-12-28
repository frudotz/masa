import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const source = new URL("../src/toy-draw.ts", import.meta.url);
const original = readFileSync(source, "utf8");
const guard = 'viewer.kind === "player" && viewer.playerId === event.actor ? event.card : null';
if (original.split(guard).length !== 2) throw new Error("The event redaction guard changed");

try {
  writeFileSync(source, original.replace(guard, "event.card"));
  const run = spawnSync(process.execPath, [
    "node_modules/vitest/vitest.mjs", "run", "test/engine.test.ts", "-t", "keeps hidden hands",
  ], { encoding: "utf8" });
  if (run.error) throw run.error;
  const output = run.stdout + run.stderr;
  const counterexample = output.match(/\{ seed: -?\d+, path: "[^"]+"/u);
  if (run.status !== 1 || !counterexample || !output.includes("keeps hidden hands") || !output.includes("AssertionError")) {
    throw new Error("Mutation did not produce the expected differential assertion failure\n" + output);
  }
  console.log("Expected FAIL: an opponent-draw disclosure was detected. " + counterexample[0] + " }");
} finally {
  writeFileSync(source, original);
}
