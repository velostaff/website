import assert from "node:assert/strict";
import test from "node:test";
import { once } from "node:events";
import express from "express";
import { storeCors } from "../src/middleware/storeCors.js";

const preview = "https://64d2ac93.keshavwithvelo.pages.dev";
async function serve(t, nodeEnv) {
  const app = express();
  app.use(storeCors({ nodeEnv, frontendOrigins: ["https://custom.example"] }));
  app.use((_req, res) => res.json({ ok: true }));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  return (origin, path, method = "GET") =>
    fetch("http://127.0.0.1:" + server.address().port + "/api/" + path, {
      method,
      headers: {
        ...(origin ? { Origin: origin } : {}),
        ...(method === "OPTIONS"
          ? {
              "Access-Control-Request-Method": "POST",
              "Access-Control-Request-Headers": "content-type,authorization",
            }
          : {}),
      },
    });
}

test("storefront preflights and reads work on Pages and live domains", async (t) => {
  const request = await serve(t, "production");
  for (const origin of [
    preview,
    "https://04ac1010.keshavwithvelo.pages.dev",
    "https://keshavwithvelo.pages.dev",
    "https://keshavwithvelo.in",
    "https://custom.example",
  ]) {
    for (const route of [
      "customer-login",
      "customer-download/legacy",
      "customer-download/current",
      "customer-download/drive",
      "razorpay/order",
      "checkout/quote",
      "purchase",
      "replacements/request",
      "replacements/order",
      "community/google",
      "community/support",
    ]) {
      const r = await request(origin, route, "OPTIONS");
      assert.equal(r.status, 204, route);
      assert.equal(r.headers.get("access-control-allow-origin"), origin);
      assert.match(r.headers.get("access-control-allow-headers"), /authorization/i);
      assert.match(r.headers.get("access-control-allow-headers"), /content-type/i);
      assert.match(r.headers.get("vary"), /Origin/);
    }
    for (const route of [
      "community/config",
      "community/reviews",
      "pricing",
      "site-settings/checkout-coupons",
    ]) {
      const r = await request(origin, route);
      assert.equal(r.status, 200);
      assert.equal(r.headers.get("access-control-allow-origin"), origin);
    }
  }
  assert.equal((await request(preview, "pricing")).headers.has("access-control-allow-credentials"), false);
  assert.equal((await request("https://keshavwithvelo.in", "admin/login", "OPTIONS")).status, 204);
  assert.equal((await request("null", "activate", "POST")).status, 200);
  assert.equal((await request(null, "razorpay/webhook", "POST")).status, 200);
});

test("preview origins are project-specific and scoped to store routes", async (t) => {
  const request = await serve(t, "production");
  for (const origin of [
    preview + ".example",
    "https://64d2ac93.other.pages.dev",
    preview.replace("https:", "http:"),
    preview + ":8080",
    "https://other.keshavwithvelo.pages.dev",
  ]) {
    const r = await request(origin, "pricing");
    assert.equal(r.status, 403);
    assert.equal(r.headers.has("access-control-allow-origin"), false);
  }
  for (const route of ["admin/login", "admin/overview", "activate", "download-link", "razorpay/webhook"])
    assert.equal((await request(preview, route, "OPTIONS")).status, 403);
  const local = await serve(t, "development");
  assert.equal((await local("http://localhost:8081", "community/config")).status, 200);
  assert.equal((await local(preview, "pricing")).status, 403);
});
