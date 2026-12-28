import { summarize } from "./summary.ts";
import { writeFile } from "node:fs/promises";
import { arch, platform, release } from "node:os";
import { engines, launch, type Engine } from "./engines.ts";
import type { Browser } from "playwright";
import { turn } from "./turn.ts";
import { trial } from "./trial.ts";

const browsers = new Map<Engine, Browser>();
const environment = {
  date: new Date().toISOString(),
  node: process.version,
  platform: platform(),
  release: release(),
  arch: arch(),
  browserMajors: {} as Record<string, string>,
};
const { server, ice } = await turn();
type Row = {
  engines: Engine[];
  mode: string;
  faults: boolean;
  minute: boolean;
} & (Awaited<ReturnType<typeof trial>> | { status: "BLOCKED"; stage: string });
const save = async (name: string, rows: Row[]) =>
  writeFile(
    "results/" + name + ".json",
    JSON.stringify(
      { environment, rows },
      (_, v) => (typeof v === "number" ? Math.round(v * 1000) / 1000 : v),
      2,
    ) + "\n",
  );
async function run(
  names: Engine[],
  relay: boolean,
  faults = false,
  minute = false,
): Promise<Row> {
  const input = {
    engines: names,
    mode: relay ? "relay" : "direct",
    faults,
    minute,
  };
  if (names.some((n) => !browsers.has(n)))
    return { ...input, status: "BLOCKED", stage: "launch" };
  const result = await trial(
    names.map((n) => browsers.get(n)!),
    relay ? ice : undefined,
    faults,
    minute,
  );
  console.log(
    names.join("+"),
    input.mode,
    faults ? "recovery" : "clean",
    result.status,
    "stage" in result ? result.stage : "",
  );
  return { ...input, ...result };
}

try {
  for (const e of engines) {
    try {
      const browser = await launch(e);
      browsers.set(e, browser);
      environment.browserMajors[e] = browser.version().split(".")[0];
    } catch {
      console.log(e, "BLOCKED launch");
    }
  }
  const matrix: Row[] = [],
    recovery: Row[] = [];
  const oneMinute = run(["chromium", "chromium"], true, false, true);
  for (const e of engines) {
    for (const n of [2, 3, 4]) {
      for (const relay of [false, true]) {
        if (e === "chromiumPlain" && relay) continue;
        matrix.push(await run(Array<Engine>(n).fill(e), relay));
        await save("matrix", matrix);
      }
    }
  }
  for (const guest of ["firefox", "webkit"] as const)
    for (const relay of [false, true])
      matrix.push(await run(["chromium", guest], relay));
  matrix.push(await oneMinute);
  await save("matrix", matrix);
  for (const n of [2, 4, ...Array<number>(30).fill(3)]) {
    for (const relay of [false, true]) {
      recovery.push(await run(Array<Engine>(n).fill("chromium"), relay, true));
      await save("recovery", recovery);
    }
  }
  await summarize();
  if (
    recovery.some((r) => r.status !== "PASS") ||
    matrix.some((r) => r.status !== "PASS")
  )
    process.exitCode = 1;
} finally {
  await Promise.allSettled([...browsers.values()].map((b) => b.close()));
  server.stop();
}
