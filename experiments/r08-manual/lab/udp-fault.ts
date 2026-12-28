import { createSocket, type RemoteInfo, type Socket } from "node:dgram";
import { setTimeout as sleep } from "node:timers/promises";
import { decode, encode } from "../src/codec.ts";
import {
  getAnswer,
  getOffer,
  noSignaling,
  openEndpoints,
  play,
  requireOpen,
  snapshot,
  submit,
} from "./browser-flow.ts";
import { launch } from "./engines.ts";
import { serve } from "./server.ts";

type Address = { address: string; port: number };

function singleHost(text: string) {
  const { description, session } = decode(text);
  const lines = description.sdp!.split("\r\n");
  const row = lines.find((line) =>
    /^a=candidate:\S+ 1 UDP \d+ (?:\d{1,3}\.){3}\d{1,3} \d+ typ host$/.test(
      line,
    ),
  );
  if (!row) throw new Error("no-ipv4-udp-host");
  const fields = row.split(" ");
  const endpoint = { address: fields[4], port: Number(fields[5]) };
  return {
    endpoint,
    via(port: number) {
      fields[5] = String(port);
      const updated = lines.filter((line) => !line.startsWith("a=candidate:"));
      updated.splice(
        updated.indexOf("a=end-of-candidates"),
        0,
        fields.join(" "),
      );
      return encode(
        { type: description.type, sdp: updated.join("\r\n") },
        session,
      );
    },
  };
}

async function bind(address: string) {
  const socket = createSocket("udp4");
  await new Promise<void>((resolve, reject) => {
    socket.once("error", reject);
    socket.bind(0, address, resolve);
  });
  return socket;
}

function sameEndpoint(info: RemoteInfo, endpoint: Address) {
  return info.address === endpoint.address && info.port === endpoint.port;
}

// A local, two-port fault injector for test packets only. No discovery, signaling,
// TURN, or application-facing service. Endpoints are the local browser sockets.
async function packetGate(host: Address) {
  const toHost = await bind(host.address);
  let toGuest: Socket;
  try {
    toGuest = await bind(host.address);
  } catch {
    toHost.close();
    throw new Error("gate-bind");
  }
  let guest: Address | undefined;
  const gate = {
    hostPort: toHost.address().port,
    guestPort: toGuest.address().port,
    blocked: false,
    forwarded: 0,
    dropped: 0,
    connectGuest(endpoint: Address) {
      if (endpoint.address !== host.address)
        throw new Error("different-local-interface");
      guest = endpoint;
    },
    close() {
      toHost.close();
      toGuest.close();
    },
  };
  function send(source: Socket, datagram: Buffer, destination: Address) {
    if (gate.blocked) gate.dropped++;
    else {
      gate.forwarded++;
      source.send(
        datagram,
        destination.port,
        destination.address,
        () => undefined,
      );
    }
  }
  toHost.on("message", (datagram, info) => {
    if (guest && sameEndpoint(info, guest)) send(toGuest, datagram, host);
  });
  toGuest.on("message", (datagram, info) => {
    if (guest && sameEndpoint(info, host)) send(toHost, datagram, guest);
  });
  return gate;
}

const server = await serve();
const browser = await launch({ engine: "chromium", mode: "lab" });
try {
  const rows = await Promise.all(
    [12, 45, 90].map(async (seconds) => {
      const endpoints = await openEndpoints(browser, server.url, false, 2);
      const [{ page: host }, { page: guest }] = endpoints;
      let gate: Awaited<ReturnType<typeof packetGate>> | undefined;
      let stage = "gate";
      try {
        const offer = singleHost((await getOffer(host, 1))[0]);
        gate = await packetGate(offer.endpoint);
        const answer = singleHost(
          await getAnswer(guest, offer.via(gate.hostPort)),
        );
        gate.connectGuest(answer.endpoint);
        await submit(host, 0, answer.via(gate.guestPort));
        await Promise.all([requireOpen(host, 1), requireOpen(guest, 1)]);
        if (!gate.forwarded) throw new Error("gate-not-selected");
        stage = "black-hole";
        const started = Date.now();
        gate.blocked = true;
        const forwardedBefore = gate.forwarded;
        await host.locator("#start").click({ timeout: 1000 });
        await sleep(seconds * 1000);
        const [hostDown, guestDown] = await Promise.all([
          snapshot(host),
          snapshot(guest),
        ]);
        const lostTurn = await guest.evaluate(
          () => window.r08?.game() === "waiting",
        );
        const forwardedDuring = gate.forwarded - forwardedBefore;
        const dropped = gate.dropped;
        gate.blocked = false;
        const actualSeconds = (Date.now() - started) / 1000;
        stage = "restore";
        const resumed = await guest
          .waitForFunction(
            () => window.r08?.game() === "your-turn",
            undefined,
            { timeout: 7000 },
          )
          .then(
            () => true,
            () => false,
          );
        const afterRestore = await Promise.all([
          snapshot(host),
          snapshot(guest),
        ]);
        let finished = false;
        let freshExchange = false;
        const failed = afterRestore.some(([link]) =>
          link.ice.some(({ state }) => state === "failed"),
        );
        if (resumed) {
          await guest.locator("#move").click({ timeout: 4500 });
          await host.waitForFunction(
            () => window.r08?.game() === "finished",
            undefined,
            { timeout: 4500 },
          );
          finished = true;
        } else {
          await Promise.all(
            [host, guest].map((page) => page.locator("#reset").click()),
          );
          const [freshOffer] = await getOffer(host, 1);
          await submit(host, 0, await getAnswer(guest, freshOffer));
          await play(host, [guest]);
          freshExchange = true;
        }
        const traffic = noSignaling(endpoints);
        return {
          seconds,
          actualSeconds,
          traffic,
          lostTurn,
          dropped,
          forwardedDuring,
          states: [hostDown, guestDown].map(([link]) => link.ice.at(-1)?.state),
          channelsOpen: [hostDown, guestDown].map(([link]) => link.open),
          resumed,
          finished,
          failed,
          freshExchange,
          status:
            traffic.verified &&
            lostTurn &&
            !forwardedDuring &&
            dropped > 0 &&
            (finished || freshExchange)
              ? "PASS"
              : "FAIL",
        };
      } catch {
        return {
          seconds,
          stage,
          traffic: noSignaling(endpoints),
          status: "FAIL",
        };
      } finally {
        gate?.close();
        await Promise.all(endpoints.map(({ context }) => context.close()));
      }
    }),
  );
  for (const row of rows)
    console.log(JSON.stringify({ scenario: "udp-black-hole", ...row }));
  process.exitCode = rows.some((row) => row.status !== "PASS") ? 1 : 0;
} finally {
  await browser.close();
  server.close();
}
