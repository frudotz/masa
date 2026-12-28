import test from "node:test";
import assert from "node:assert/strict";
import { Transport, type Packet } from "../src/transport.ts";
import { local } from "./local.ts";
import { chromium } from "playwright";
import { signedMatch } from "./moves.ts";
import { build } from "esbuild";

test("pending actions replay on ICE recovery, reordered delivery and late ACK are idempotent", () => {
  const relay: Packet[] = [],
    direct: Packet[] = [],
    acks: Packet[] = [],
    applied: string[] = [];
  const a = new Transport(
    3,
    (p) => {
      relay.push(p);
    },
    () => {},
  );
  const b = new Transport(
    3,
    (p) => {
      acks.push(p);
    },
    (v) => applied.push(v),
  );
  a.action("one");
  assert.equal(relay.length, 0);
  a.directFailed();
  b.directFailed();
  a.action("two");
  a.directReady((p) => {
    direct.push(p);
  });
  b.directReady((p) => {
    acks.push(p);
  });
  b.receive({ ...relay[0], epoch: 2 });
  b.receive(direct[1]);
  b.receive(relay[0]);
  b.receive(direct[0]);
  b.receive(relay[1]);
  for (const p of acks.reverse()) a.receive(p);
  assert.equal(a.outstanding, 0);
  assert.deepEqual(applied, ["one", "two"]);
});
test("Worker 1027/429, DO start and denied lease pause relay with a reason, retain outbox", () => {
  for (const error of [
    1027,
    429,
    "start",
    "daily quota",
    "budget unknown",
    "relay disabled",
  ] as const) {
    const a = new Transport(
      1,
      () => {},
      () => {},
    );
    a.directFailed();
    a.action("pending");
    a.serverError(error);
    assert.equal(a.mode, "paused");
    assert.ok(a.reason.length > 10);
    assert.throws(() => a.action("later"));
    const delivered: Packet[] = [];
    a.directReady((p) => {
      delivered.push(p);
    });
    assert.equal(delivered.length, 1);
  }
});
test("a signed direct match reaches a verified terminal certificate during a quota-only outage", async () => {
  let relayCalls = 0,
    frames = 0;
  const relay = () => {
    relayCalls++;
    throw Error("quota");
  };
  const inbox: string[] = [];
  const peers = [0, 1].map(
    (i) =>
      new Transport(1, relay, (value) => {
        inbox[i] = value;
      }),
  );
  peers.forEach((p, i) =>
    p.directReady((packet) => peers[1 - i].receive(packet)),
  );
  const server = () => (frames % 2 ? 1027 : 429);
  const committed = await signedMatch(
    "offline",
    2,
    150,
    false,
    async (from, _to, body) => {
      if (frames++ >= 4) for (const peer of peers) peer.serverError(server());
      peers[from].action(Buffer.from(body).toString("base64"));
      return [new Uint8Array(Buffer.from(inbox[1 - from], "base64"))];
    },
  );
  assert.equal(committed, 150);
  assert.equal(frames, 600);
  assert.equal(peers[0].outstanding + peers[1].outstanding + relayCalls, 0);
});

test(
  "Chromium: setup timeout, encrypted WS, then a real reliable ICE channel and no relay dependency",
  { timeout: 20000 },
  async (t) => {
    const lab = await local();
    t.after(() => lab.mf.dispose());
    const browser = await chromium.launch({
      args: ["--disable-features=WebRtcHideLocalIpsWithMdns"],
    });
    t.after(() => browser.close());
    const page = await browser.newPage();
    await page.goto(lab.origin);
    const script = await build({
      stdin: {
        contents: `
    import {Transport} from './src/transport.ts'
    import {identity,pub,endpoint} from './src/crypto.ts'
    Object.assign(window,{Transport,identity,pub,endpoint})
  `,
        resolveDir: process.cwd(),
      },
      bundle: true,
      write: false,
    });
    await page.addScriptTag({ content: script.outputFiles[0].text });
    // Create browser-owned identities and admit their public keys. Tickets
    // for this fixture never leave the page and only digests reach SQLite.
    const result = await page.evaluate(async () => {
      const api = window as unknown as typeof import("../src/crypto.ts") & {
        Transport: typeof Transport;
      };
      const keys = await Promise.all([api.identity(), api.identity()]);
      const b64 = (bytes: ArrayBuffer) =>
        btoa(String.fromCharCode(...new Uint8Array(bytes)));
      const enc = new TextEncoder(),
        dec = new TextDecoder();
      const tickets = keys.map(() => crypto.randomUUID().replaceAll("-", ""));
      const members = await Promise.all(
        keys.map(async (k, i) => ({
          key: b64(await api.pub(k)),
          ticketHash: b64(
            await crypto.subtle.digest("SHA-256", enc.encode(tickets[i])),
          ),
        })),
      );
      const { name } = await (
        await fetch("/create", {
          method: "POST",
          body: JSON.stringify(members),
        })
      ).json();
      const sockets = tickets.map(
        (id) => new WebSocket("/" + name + "/session", ["lab", id]),
      );
      const ciphers = await Promise.all(
        sockets.map(
          (ws, i) =>
            new Promise<Awaited<ReturnType<typeof api.endpoint>>>(
              (resolve, reject) => {
                ws.binaryType = "arraybuffer";
                ws.onerror = () => reject(Error("socket"));
                ws.onmessage = (e) => {
                  const roster = JSON.parse(e.data);
                  resolve(
                    api.endpoint(
                      name,
                      1,
                      i,
                      keys[i],
                      roster.keys.map(
                        (k: string) =>
                          Uint8Array.from(atob(k), (v) => v.charCodeAt(0))
                            .buffer,
                      ),
                    ),
                  );
                };
              },
            ),
        ),
      );
      const applied: string[] = [];
      let sent = 0;
      const peers = sockets.map(
        (ws, i) =>
          new api.Transport(
            1,
            async (p) => {
              if (p.kind === "ack") return; // lose the first ACK to force replay
              ws.send(
                await ciphers[i].send(1 - i, enc.encode(JSON.stringify(p))),
              );
              sent++;
            },
            (v) => applied.push(v),
          ),
      );
      sockets.forEach((ws, i) => {
        ws.onclose = () => peers[i].serverError("closed");
        ws.onmessage = async (e) => {
          if (typeof e.data === "string")
            peers[i].serverError(JSON.parse(e.data).reason);
          else
            peers[i].receive(
              JSON.parse(dec.decode(await ciphers[i].receive(e.data))),
            );
        };
      });
      const wait = async (f: () => boolean) => {
        const end = performance.now() + 5000;
        while (!f()) {
          if (performance.now() > end) throw Error("timeout");
          await new Promise((resolve) => setTimeout(resolve, 5));
        }
      };
      const pcs = [
        new RTCPeerConnection({ iceServers: [] }),
        new RTCPeerConnection({ iceServers: [] }),
      ];
      const channels = pcs.map((pc) =>
        pc.createDataChannel("game", {
          ordered: true,
          negotiated: true,
          id: 0,
        }),
      );
      channels.forEach((c, i) => peers[i].bindDirect(c));
      // Hold negotiation until our setup deadline has expired.
      await new Promise((resolve) => setTimeout(resolve, 20));
      peers.forEach((p) => p.directFailed());
      peers[1].action("opening");
      await wait(() => applied.length === 1);
      const exchange = async (i: number) => {
        await pcs[i].setLocalDescription();
        await wait(() => pcs[i].iceGatheringState === "complete");
        await pcs[1 - i].setRemoteDescription(pcs[i].localDescription!);
      };
      await exchange(0);
      await exchange(1);
      await wait(
        () => peers.every((p) => p.mode === "direct") && !peers[1].outstanding,
      );
      sockets.forEach((ws) => ws.close());
      for (let n = 1; n < 150; n++) {
        peers.forEach((p) => p.serverError(n % 2 ? 1027 : 429));
        peers[1].action(String(n));
        if (n % 32 === 0) await wait(() => !peers[1].outstanding);
      }
      await wait(() => !peers[1].outstanding);
      pcs.forEach((pc) => pc.close());
      return { sent, count: applied.length, unique: new Set(applied).size };
    });
    assert.deepEqual(result, { sent: 1, count: 150, unique: 150 });
    t.diagnostic("Chromium " + browser.version());
  },
);
