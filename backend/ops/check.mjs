// This check does not submit customer data, create orders, or send mail.
import { verifyAdmin, waitForHealth } from "./verify-http.mjs";
import assert from "node:assert/strict";

const base = process.argv[2] || "https://api.keshavwithvelo.in";
assert.match(base, /^(?:https:\/\/api\.keshavwithvelo\.in|http:\/\/127\.0\.0\.1:\d+)$/);
async function call(path, origin, method = "GET") {
  const headers = { origin };
  if (method === "OPTIONS") {
    headers["Access-Control-Request-Method"] = "POST";
    headers["Access-Control-Request-Headers"] = "content-type,authorization";
  }
  const res = await fetch(base + "/api/" + path, {
    redirect: "error",
    method,
    headers,
    signal: AbortSignal.timeout(6000),
  });
  assert.equal(res.status, method === "OPTIONS" ? 204 : 200, path + " returned " + res.status);
  assert.equal(res.headers.get("access-control-allow-origin"), origin, "Origin rejected on " + path);
  if (method === "GET") return res.json();
}

const store = "https://keshavwithvelo.in";
await waitForHealth(() => call("health", store));
if (process.argv[3] === "--health-only") {
  console.log("Previous API health check passed.");
  process.exit(0);
}
await verifyAdmin(base);
console.log("API and admin files match the release at", base);
for (const origin of [
  store,
  "https://keshavwithvelo.pages.dev",
  "https://64d2ac93.keshavwithvelo.pages.dev",
]) {
  assert.ok(
    (await call("community/config", origin)).googleClientId?.endsWith(".apps.googleusercontent.com"),
  );
  assert.ok(Array.isArray((await call("pricing", origin)).plans));
  for (const path of [
    "customer-login",
    "customer-download/drive",
    "community/google",
    "razorpay/order",
    "replacements/request",
  ]) {
    await call(path, origin, "OPTIONS");
  }
  console.log("OK", origin, "store API v2, pricing, Google config and preflights");
}
