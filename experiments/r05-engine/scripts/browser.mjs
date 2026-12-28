import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { chromium, firefox, webkit } from "playwright";
import { runFixture } from "./fixture.ts";

const expected = runFixture();
console.log("Node " + process.version + " V8 " + process.versions.v8, JSON.stringify(expected));
const { outputFiles: [bundle] } = await build({
  entryPoints: [fileURLToPath(new URL("./fixture.ts", import.meta.url))],
  write: false,
  bundle: true,
  platform: "browser",
  format: "iife",
  globalName: "R05Fixture",
  target: "es2024",
});
const results = await Promise.allSettled([chromium, firefox, webkit].map(async (engine) => {
  // Isolate Firefox app data from the user's installation on macOS.
  const data = engine === firefox && process.platform === "darwin"
    ? await mkdtemp(fileURLToPath(new URL("../node_modules/.r05-firefox-", import.meta.url)))
    : undefined;
  let browser;
  try {
    if (data) {
      // Existing directories avoid macOS adding deny-delete ACLs to a disposable home.
      await mkdir(join(data, "Downloads"));
      await mkdir(join(data, "Library", "Application Support"), { recursive: true });
    }
    browser = await engine.launch(data ? { env: { ...process.env, CFFIXED_USER_HOME: data } } : {});
    const page = await browser.newPage({ offline: true });
    await page.addScriptTag({ content: bundle.text });
    const actual = await page.evaluate("R05Fixture.runFixture()");
    assert.deepEqual(actual, expected);
    console.log(engine.name() + " " + browser.version() + " PASS all fixture hashes");
  } finally {
    try {
      await browser?.close();
    } finally {
      if (data) await rm(data, { recursive: true, force: true });
    }
  }
}));

for (const [index, result] of results.entries()) {
  if (result.status === "rejected") {
    console.error([chromium, firefox, webkit][index].name(), result.reason);
    process.exitCode = 1;
  }
}
