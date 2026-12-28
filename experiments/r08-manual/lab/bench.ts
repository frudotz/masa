import { performance } from "node:perf_hooks";
import type { Browser } from "playwright";
import { trial } from "./browser-flow.ts";
import { configs, launch } from "./engines.ts";
import { serve } from "./server.ts";

const STEPS = [5, 15, 30, 60, 120];
function result(value: unknown) {
  console.log(JSON.stringify(value));
}

const server = await serve();
const start = performance.now();
let failures = 0;
try {
  await Promise.all(
    configs
      .filter(
        (config) =>
          !process.env.R08_ENGINE ||
          `${config.engine}-${config.mode}` === process.env.R08_ENGINE,
      )
      .map(async (config) => {
        let browser: Browser;
        try {
          browser = await launch(config);
        } catch {
          failures++;
          result({ ...config, status: "BLOCKED", outcome: "browser-launch" });
          return;
        }
        try {
          result({ ...config, browser: browser.version() });
          const initial = await Promise.all(
            [false, true].map(async (stun) => {
              const bench = async (guests: number) => {
                const row = await trial(browser, server.url, stun, guests, 0);
                result({ ...config, stun, guests, wait: 0, ...row });
                if (row.status !== "PASS") failures++;
                return row.status === "PASS";
              };
              const viable = await bench(1);
              await bench(2);
              return { stun, viable };
            }),
          );
          if (!process.env.R08_QUICK)
            await Promise.all(
              initial.flatMap(({ stun, viable }) =>
                STEPS.map(async (wait) => {
                  if (!viable) {
                    result({
                      ...config,
                      stun,
                      guests: 1,
                      wait,
                      status: "BLOCKED",
                      outcome: "baseline-failed",
                    });
                    return;
                  }
                  const row = await trial(browser, server.url, stun, 1, wait);
                  if (row.status !== "PASS") failures++;
                  result({ ...config, stun, guests: 1, wait, ...row });
                }),
              ),
            );
        } finally {
          await browser.close();
        }
      }),
  );
} finally {
  server.close();
}
result({
  elapsedSeconds: Math.round((performance.now() - start) / 100) / 10,
  failures,
});
process.exitCode = failures ? 1 : 0;
