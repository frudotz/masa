import { convertV4MiniflareOptions, Miniflare, Log, LogLevel } from "miniflare";
import { build } from "esbuild";
import { createServer } from "node:net";
import { lookup } from "node:dns/promises";
import { once } from "node:events";
import { zero, type Counts } from "../src/metrics.ts";

export const loopback = (await lookup("localhost", { family: 4 })).address;
if (!loopback.startsWith("127.")) throw Error("loopback required");
export async function local(
  config = { TICKET_MS: 15000, LEASE_MS: 120000, EMPTY_MS: 900 },
) {
  const probe = createServer().listen(0, loopback);
  await once(probe, "listening");
  const address = probe.address();
  if (!address || typeof address === "string") throw Error("port");
  const port = address.port;
  const origin = "http://" + loopback + ":" + port;
  probe.close();
  const counts = zero();
  const bundle = await build({
    entryPoints: ["src/worker.ts"],
    bundle: true,
    format: "esm",
    external: ["cloudflare:workers"],
    write: false,
  });
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      name: "lab",
      host: loopback,
      port,
      log: new Log(LogLevel.NONE),
      modules: true,
      script: bundle.outputFiles[0].text,
      compatibilityDate: "2026-09-01",
      durableObjects: { ROOMS: { className: "Room", useSQLite: true } },
      bindings: { ORIGIN: origin, ...config },
      serviceBindings: {
        METER: async (req) => {
          const delta = (await req.json()) as Counts;
          for (const k of Object.keys(counts) as (keyof Counts)[])
            counts[k] += delta[k];
          return new Response(null);
        },
      },
    }),
  );
  await mf.ready;
  return { mf, origin, counts };
}
