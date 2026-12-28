import { readFile, writeFile } from "node:fs/promises";
import type { trial } from "./trial.ts";
type Run = Awaited<ReturnType<typeof trial>> & {
  mode: string;
  engines: string[];
  minute: boolean;
};
type File = { environment: object; rows: Run[] };
const read = async (name: string): Promise<File> =>
  JSON.parse(await readFile("results/" + name + ".json", "utf8"));
const distribution = (ns: number[]) => {
  const sorted = ns.slice().sort((a, b) => a - b);
  const at = (p: number) => sorted[Math.ceil(p * sorted.length) - 1];
  return { n: sorted.length, p50: at(0.5), p95: at(0.95) };
};
export async function summarize() {
  const matrix = await read("matrix"),
    recovery = await read("recovery");
  const modes = ["direct", "relay"].map((mode) => {
    const rows = recovery.rows.filter(
      (t) => t.engines.length === 3 && t.mode === mode,
    );
    const ok = rows.filter((t) => t.status === "PASS");
    return {
      mode,
      attempts: rows.length,
      passed: ok.length,
      joinMs: distribution(ok.flatMap((t) => t.joinMs!)),
      firstActionRttMs: distribution(ok.flatMap((t) => t.rttMs!.slice(0, 2))),
      offlineRttMs: distribution(ok.map((t) => t.offlineRttMs!)),
      signalMs: distribution(ok.map((t) => t.signalMs!)),
      reloadMs: distribution(ok.map((t) => t.reloadMs!)),
      transferMs: distribution(ok.map((t) => t.transferMs!)),
      singleWinners: rows.filter((t) => t.winners === 1).length,
      staleRejected: rows.filter((t) => t.staleRejected).length,
      ...(mode === "relay"
        ? {
            burstBytesPerAction: distribution(
              ok.map((t) => t.bytes! / t.actions!),
            ),
            burstActions: ok.reduce((n, t) => n + t.actions!, 0),
          }
        : {}),
    };
  });
  const minute = matrix.rows.find((t) => t.minute);
  const counts = matrix.rows
    .filter(
      (t) => !t.minute && new Set(t.engines).size === 1 && t.status === "PASS",
    )
    .map((t) => ({
      browser: t.engines[0],
      players: t.engines.length,
      mode: t.mode,
      lifecycle: t.lifecycle,
    }));
  const summary = {
    environment: matrix.environment,
    modes,
    minute: {
      bytes: minute?.minuteBytes,
      actions: minute?.minuteActions,
      ms: minute?.minuteMs,
    },
    counts,
    matrix: {
      attempts: matrix.rows.length,
      passed: matrix.rows.filter((r) => r.status === "PASS").length,
    },
    recovery: {
      attempts: recovery.rows.length,
      passed: recovery.rows.filter((r) => r.status === "PASS").length,
    },
  };
  await writeFile(
    "results/summary.json",
    JSON.stringify(summary, null, 2) + "\n",
  );
}
if (import.meta.main) await summarize();
