import { createServer } from "turn-server";
import { loopback } from "./local.ts";
import { randomInt } from "node:crypto";
export async function turn() {
  const username = crypto.randomUUID(),
    credential = crypto.randomUUID();
  const server = createServer({
    auth: {
      mechanism: "long-term",
      realm: "localhost",
      credentials: { [username]: credential },
    },
    relay: { ip: loopback, externalIp: loopback },
    allowLoopback: true,
  });
  server.on("beforePermission", ({ peer }, cb) => cb(peer.ip === loopback));
  server.on("beforeChannelBind", ({ peer }, cb) => cb(peer.ip === loopback));
  server.on("beforeRelay", ({ peer }, cb) => cb(peer.ip === loopback));
  server.on("beforeConnect", (_, cb) => cb(false));
  server.on("beforeAllocate", (i, cb) => cb(i.transport === 17));
  const port = randomInt(20000, 40000);
  await new Promise<void>((resolve, reject) => {
    server.on("listening", (info) =>
      info.address === loopback ? resolve() : reject(Error("listener")),
    );
    server.on("error", () => reject(Error("TURN")));
    server.listen([{ port, address: loopback, transport: "udp" }]);
  });
  return {
    server,
    ice: {
      urls: "turn:" + loopback + ":" + port + "?transport=udp",
      username,
      credential,
    },
  };
}
