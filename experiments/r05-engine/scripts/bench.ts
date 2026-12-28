import { fileURLToPath } from "node:url";
import { performance } from "node:perf_hooks";
import { gzipSync } from "node:zlib";
import { build } from "esbuild";
import { canonicalBytes, hash } from "../src/canonical.ts";
import { committed, newDraw, newRace } from "../test/scenarios.ts";
import { drawFixture, drawPlayers, raceFixture, racePlayers } from "./fixture.ts";

const race = raceFixture();
const draw = drawFixture();
const batches = 9;
const matchesPerBatch = 400;
const hashesPerBatch = 20_000;

function measure(operation: () => void, operationsPerBatch: number) {
  operation(); // Warm-up using one full batch.
  const nsPerOp = Array.from({ length: batches }, () => {
    const start = performance.now();
    operation();
    return ((performance.now() - start) * 1e6) / operationsPerBatch;
  }).sort((a, b) => a - b);
  return {
    samples: batches * operationsPerBatch,
    batches,
    nsPerOpMin: Math.round(nsPerOp[0]!),
    nsPerOpMedian: Math.round(nsPerOp[Math.floor(batches / 2)]!),
    nsPerOpMax: Math.round(nsPerOp[batches - 1]!),
    perSecondFromMedian: Math.round(1e9 / nsPerOp[Math.floor(batches / 2)]!),
  };
}

const raceCommits = measure(() => {
  for (let i = 0; i < matchesPerBatch; i++) {
    const authority = newRace(racePlayers);
    for (const { actor, request, input } of race.commands) committed(authority.commit(actor, request, () => input));
  }
}, matchesPerBatch * race.commands.length);

const drawCommits = measure(() => {
  for (let i = 0; i < matchesPerBatch; i++) {
    const authority = newDraw(drawPlayers);
    for (const { actor, request, input } of draw.commands) committed(authority.commit(actor, request, () => input));
  }
}, matchesPerBatch * draw.commands.length);

let digest = "";
const hashCost = measure(() => {
  for (let i = 0; i < hashesPerBatch; i++) digest = hash("authority-state", ["toy-draw/1", draw.final.head, draw.final.state]);
}, hashesPerBatch);
if (digest !== draw.final.stateHash) throw new Error("Unexpected result in hash benchmark");

function sizes(values: readonly unknown[]) {
  const sorted = values.map((value) => canonicalBytes(value).byteLength).sort((a, b) => a - b);
  return {
    samples: sorted.length,
    min: sorted[0],
    median: sorted[Math.floor(sorted.length / 2)],
    max: sorted.at(-1),
  };
}

function frame(kind: string, senderId: string, seq: number, payload: unknown) {
  return {
    protocolVersion: 1,
    roomId: "room-fixture-0001",
    matchId: kind === "ACTION_PROPOSE" && typeof payload === "object" && payload !== null && "matchId" in payload
      ? payload.matchId : "draw",
    epoch: 3,
    senderId,
    messageId: "msg-" + seq,
    seq,
    kind,
    payload,
  };
}

const { outputFiles: [bundle] } = await build({
  entryPoints: [fileURLToPath(new URL("../src/index.ts", import.meta.url))],
  write: false,
  bundle: true,
  minify: true,
  platform: "browser",
  format: "esm",
  target: "es2024",
});
if (!bundle) throw new Error("Missing core bundle");

console.log(JSON.stringify({
  node: process.version,
  raceCommits,
  drawCommits,
  hashCost,
  bytes: {
    actionTarget: 4 * 1024,
    actionEnvelope: sizes([...race.commands, ...draw.commands].map(({ actor, request }, index) =>
      frame("ACTION_PROPOSE", actor, index, request))),
    raceCommitEnvelope: sizes(race.events.map((commit, index) => ({
      ...frame("ACTION_COMMIT", "authority", index, commit), matchId: "race",
    }))),
    drawCommitEnvelope: sizes(draw.streams.flatMap(({ events }) => events.map((commit, index) =>
      frame("ACTION_COMMIT", "authority", index, commit)))),
    raceSnapshotEnvelope: sizes([race.start, race.visible].map((snapshot, index) => ({
      ...frame("SNAPSHOT", "authority", index, snapshot), matchId: "race",
    }))),
    drawSnapshotEnvelope: sizes(draw.snapshots.map((snapshot, index) => frame("SNAPSHOT", "authority", index, snapshot))),
    authorityEvents: sizes([...race.entries, ...draw.entries]),
    finalAuthorityCheckpoints: { race: canonicalBytes(race.final).byteLength, draw: canonicalBytes(draw.final).byteLength },
    coreMinified: bundle.contents.length,
    coreGzip: gzipSync(bundle.contents, { level: 9 }).length,
  },
}, null, 2));
