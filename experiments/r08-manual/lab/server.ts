import { createServer } from "node:http";
import { readFile } from "node:fs/promises";

export async function serve() {
  const loopback = [127, 0, 0, 1].join(".");
  const [html, js] = await Promise.all([
    readFile(new URL("../dist/index.html", import.meta.url)),
    readFile(new URL("../dist/page.js", import.meta.url)),
  ]);
  const server = createServer((request, response) => {
    const path = request.url?.split("?")[0];
    if (request.method !== "GET" || (path !== "/" && path !== "/page.js")) {
      response.writeHead(404).end();
      return;
    }
    response.setHeader("Cache-Control", "no-store");
    response.setHeader(
      "Content-Type",
      path === "/"
        ? "text/html; charset=utf-8"
        : "text/javascript; charset=utf-8",
    );
    response.end(path === "/" ? html : js);
  });
  const port = await new Promise<number>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, loopback, () => {
      const address = server.address();
      if (!address || typeof address === "string")
        reject(new Error("listener-unavailable"));
      else resolve(address.port);
    });
  });
  return {
    url: `http://${loopback}:${port}`,
    port,
    close: () => server.close(),
  };
}

if (import.meta.main) {
  const server = await serve();
  console.log(`http://localhost:${server.port}`);
}
