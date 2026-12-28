import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { Link, delay } from "../src/link.ts";
import { launch } from "./engines.ts";

test("bounded jitter, UTF-8 size and bufferedAmount policy", async () => {
  for (let i = 0; i < 1000; i++) {
    const ceiling = Math.min(2000, 100 * 2 ** (i % 20));
    const wait = delay(i % 20);
    assert.ok(wait >= ceiling / 2 && wait <= ceiling);
  }
  const link = Object.create(Link.prototype) as Link;
  const sent: string[] = [];
  const channel = {
    readyState: "open",
    bufferedAmount: 65536,
    send: (data: string) => sent.push(data),
  };
  Object.assign(link, {
    game: channel,
    preview: channel,
    pc: { sctp: { maxMessageSize: 4096 } },
  });
  assert.equal(await link.send("drop", true), false);
  const pending = link.send("deliver");
  assert.equal(await link.send("reject"), false);
  channel.bufferedAmount = 0;
  assert.equal(await pending, true);
  assert.equal(await link.send("🎲".repeat(1025)), false);
  assert.deepEqual(sent, ["deliver"]);
  channel.bufferedAmount = 65536;
  assert.equal(await link.send("timeout"), false);
});

declare global {
  interface Window {
    transport: { Link: typeof Link };
  }
}
test("native Chromium, reordered ICE then simultaneous ICE restarts and glare", async (t) => {
  const browser = await launch("chromium");
  t.after(() => browser.close());
  const page = await browser.newPage();
  const script = (
    await build({
      entryPoints: ["src/link.ts"],
      bundle: true,
      globalName: "transport",
      write: false,
    })
  ).outputFiles[0].text;
  await page.addScriptTag({ content: script });
  const outcome = await page.evaluate(async () => {
    const wait = async (test: () => boolean) => {
      const deadline = performance.now() + 5000;
      while (!test()) {
        if (performance.now() > deadline) throw Error("negotiation timeout");
        await new Promise((r) => setTimeout(r, 5));
      }
    };
    const links: Link[] = [];
    let hold = true;
    let inbox: {
      dest: number;
      kind: string;
      payload: RTCIceCandidateInit | RTCSessionDescriptionInit;
    }[] = [];
    const received: string[] = [];
    for (const i of [0, 1]) {
      links.push(
        new window.transport.Link(
          { iceServers: [] },
          !!i,
          (kind, value) => {
            const payload = value as
              RTCIceCandidateInit | RTCSessionDescriptionInit;
            if (hold) inbox.push({ dest: 1 - i, kind, payload });
            else links[1 - i].accept(kind, payload);
          },
          (data) => received.push(data),
        ),
      );
    }
    function flush() {
      hold = false;
      for (const m of inbox) links[m.dest].accept(m.kind, m.payload);
      inbox = [];
    }
    await wait(
      () =>
        inbox.some((m) => m.kind === "ICE") &&
        inbox.some((m) => m.kind === "OFFER"),
    );
    inbox.sort((a, b) => Number(b.kind === "ICE") - Number(a.kind === "ICE"));
    flush();
    await wait(() => links.every((l) => l.open));
    const previous =
      links[0].pc.localDescription!.sdp.match(/a=ice-ufrag:.+/)?.[0];
    hold = true;
    for (const l of links) l.pc.restartIce();
    await wait(() => inbox.filter((m) => m.kind === "OFFER").length === 2);
    flush();
    await wait(
      () =>
        links.every(
          (l) =>
            l.pc.signalingState === "stable" &&
            ["connected", "completed"].includes(l.pc.iceConnectionState),
        ) && links[0].ignored > 0,
    );
    const changed =
      !!previous && !links[0].pc.localDescription!.sdp.includes(previous);
    const preview = await links[0].send("sample", true);
    await links[0].send("ping");
    await wait(() => received.includes("ping"));
    links.forEach((l) => l.close());
    return {
      changed,
      preview,
      ignored: links[0].ignored,
      errors: links.map((l) => l.errors),
    };
  });
  assert.deepEqual(outcome, {
    changed: true,
    preview: true,
    ignored: 1,
    errors: [0, 0],
  });
});
