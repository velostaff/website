import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";

const assets = new Map([
  ["/admin/", "index.html"],
  ["/admin/admin.js", "admin.js"],
  ["/admin/traffic-admin.js", "traffic-admin.js"],
  ["/admin/admin.css", "admin.css"],
]);

// The old and new servers both identify as storeApi 2. Check the files too.
export async function verifyAdmin(base) {
  for (const [path, file] of assets) {
    const response = await fetch(base + path, {
      redirect: "error", cache: "no-store", signal: AbortSignal.timeout(10000),
    });
    const expected = readFileSync(new URL("../admin/" + file, import.meta.url));
    if (!response.ok || !expected.equals(Buffer.from(await response.arrayBuffer())))
      throw new Error("Admin release mismatch at " + path);
  }
}

// Restrict the temporary listener to public health and static assets. No
// background worker, login, order, download or license route is exposed.
export async function rehearseHttp(app) {
  const server = createServer((req, res) => {
    if (req.method !== "GET" || !(req.url === "/api/health" || assets.has(req.url)))
      return res.writeHead(404).end();
    app(req, res);
  });
  try {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const base = "http://127.0.0.1:" + server.address().port;
    const health = await fetch(base + "/api/health", {
      redirect: "error", signal: AbortSignal.timeout(10000),
    });
    if (!health.ok || (await health.json()).storeApi !== 2) throw new Error("Health check failed");
    await verifyAdmin(base);
  } finally {
    server.close();
    server.closeAllConnections();
  }
}

export async function waitForHealth(check, budget = 60000, interval = 1000) {
  const start = performance.now();
  let notice = 10000;
  for (;;) {
    try {
      const health = await check();
      if (health.storeApi !== 2) throw new Error("Unexpected API version");
      return;
    } catch (error) {
      const elapsed = performance.now() - start;
      if (elapsed >= budget) throw error;
      if (elapsed >= notice) {
        console.log("Waiting for API startup (" + Math.floor(elapsed / 1000) + "s)...");
        notice += 10000;
      }
      await wait(Math.min(interval, budget - elapsed));
    }
  }
}
