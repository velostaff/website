import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import express from "express";
import Razorpay from "razorpay";

test("license replacement", async (t) => {
  const temp = mkdtempSync(join(tmpdir(), "kwv-replacement-"));
  const app = express(),
    server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const base = "http://127.0.0.1:" + server.address().port,
    productId = "keshav-with-velo";
  Object.assign(process.env, {
    NODE_ENV: "test",
    DATABASE_PATH: join(temp, "test.sqlite"),
    MONGODB_URI: "",
    PUBLIC_BASE_URL: base,
    EXTENSION_PRODUCT_ID: productId,
    SMTP_HOST: "",
    RESEND_API_KEY: "mail-test",
    EXTENSION_ZIP_PATH: join(temp, "current.zip"),
    LEGACY_ZIP_PATH: join(temp, "legacy.zip"),
    RAZORPAY_KEY_ID: "test",
    RAZORPAY_KEY_SECRET: "test-secret",
    RAZORPAY_WEBHOOK_SECRET: "test-hook",
    STRIPE_SECRET_KEY: "",
    LICENSE_EXPIRY_DAYS: "365",
    MASTER_LICENSE_EMAIL: "",
    MASTER_LICENSE_KEY: "",
    ADMIN_EMAIL: "",
    ADMIN_PASSWORD: "",
    LICENSE_HASH_SECRET: "test-only",
    JWT_SECRET: "test-only",
  });
  for (const edition of ["current", "legacy"]) writeFileSync(join(temp, edition + ".zip"), "PK-" + edition);
  let order,
    orderCount = 0,
    failMail = false;
  const messages = [];
  t.mock.method(Razorpay.prototype, "addResources", function () {
    this.orders = {
      async create(data) {
        order = { ...data, id: "order_mock" + ++orderCount };
        return order;
      },
      async fetch() {
        return order;
      },
    };
    this.payments = {
      async fetch(id) {
        return {
          id,
          order_id: order.id,
          status: "captured",
          amount: order.amount,
          currency: order.currency,
        };
      },
    };
  });
  const request = globalThis.fetch;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://api.resend.com/emails");
    messages.push(JSON.parse(options.body));
    return failMail
      ? Response.json({ message: "test outage" }, { status: 503 })
      : Response.json({ id: "test-msg" });
  });
  await import("../src/db/init.js");
  const { db } = await import("../src/db/connection.js");
  t.after(() => {
    server.close();
    db.close();
    rmSync(temp, { force: true, recursive: true });
  });
  const { publicRoutes, captureWebhook, recoverCaptures } = await import("../src/routes/publicRoutes.js");
  const { recoverReplacements } = await import("../src/routes/replacements.js");
  const { adminRoutes } = await import("../src/routes/adminRoutes.js");
  const { hashLicenseKey } = await import("../src/utils/license.js");
  const { downloadUrl } = await import("../src/utils/downloadLink.js");
  app.post("/hook", express.raw({ type: "application/json" }), captureWebhook);
  app.use(express.json(), publicRoutes);
  app.use("/admin", adminRoutes);
  app.use((err, req, res, next) => res.status(err.statusCode || 500).json({ error: err.message }));
  async function api(route, data, expected = 200, token) {
    const res = await request(base + "/" + route, {
      method: data ? "POST" : "GET",
      headers: {
        "content-type": "application/json",
        ...(token ? { authorization: "Bearer " + token } : {}),
      },
      body: JSON.stringify(data),
    });
    const body = await res.json();
    assert.equal(res.status, expected, route + " " + (body.error || body.reason || res.status));
    return body;
  }
  const admin = (await api("admin/dev-login", {})).token;
  const create = async (email) =>
    (await api("admin/manual-license", { email, name: "Example Buyer" }, 201, admin)).licenseKey;
  const info = (key) => db.prepare("SELECT * FROM licenses WHERE license_hash=?").get(hashLicenseKey(key));
  const ask = (email, kind, proof, status = 202) =>
    api("replacements/request", { email, kind, proof }, status);
  const verify = (challenge, code, status = 201) => api("replacements/order", { challenge, code }, status);
  const code = () => messages.at(-1).text.match(/code is (\d{6})/)[1];
  const delivered = () => messages.at(-1).text.match(/Activation key: (\S+)/)[1];
  const payment = (id) => ({
    productId,
    paymentId: id,
    paymentProvider: "razorpay",
    razorpayOrderId: order.id,
    razorpaySignature: createHmac("sha256", "test-secret")
      .update(order.id + "|" + id)
      .digest("hex"),
    email: "different@example.com",
    licenseType: "lifetime",
  });
  const oldPC = "previous-machine",
    newPC = "new-machine-002";
  const email = "customer@example.com",
    key = await create(email),
    owner = { email, licenseKey: key, deviceFingerprint: oldPC };
  await api("activate", owner);
  await t.test(
    "unknown email, bad proof and ambiguous suffix cannot disclose a key or reach checkout",
    async () => {
      const before = messages.length;
      await ask(email, "transfer", key.slice(-4), 400);
      await ask(email, "lost", key, 400);
      const { challenge } = await ask("unknown@example.com", "transfer", key);
      await verify(challenge, "111111", 400);
      await ask(email, "lost", "0000");
      await ask(email, "lost", key.slice(-4), 429);
      const dup = "two@example.com",
        first = await create(dup),
        second = await create(dup);
      db.prepare("UPDATE licenses SET license_hint=? WHERE id=?").run(first.slice(-4), info(second).id);
      await ask(dup, "lost", first.slice(-4));
      assert.equal(messages.length, before);
      assert.equal(orderCount, 0);
    },
  );
  await t.test("email codes expire and lock after five errors", async () => {
    const email = "timeout@example.com",
      proof = await create(email);
    const { challenge } = await ask(email, "transfer", proof);
    const validCode = code(),
      wrong = validCode === "000000" ? "000001" : "000000";
    for (let i = 0; i < 5; i++) await verify(challenge, wrong, 400);
    await verify(challenge, validCode, 400);
    db.prepare("UPDATE replacement_challenges SET created=created-660000").run();
    const another = await ask(email, "transfer", proof);
    db.prepare("UPDATE replacement_challenges SET created=created-660000").run();
    await verify(another.challenge, code(), 400);
    assert.equal(orderCount, 0);
  });
  await t.test(
    "verified transfer reserves a single ₹69 order, retries email, and replaces the key only once",
    async () => {
      const old = info(key);
      const oldLink = downloadUrl(old.license_hash, "current");
      const { challenge } = await ask(email.toUpperCase(), "transfer", key.toLowerCase());
      assert.equal(messages.at(-1).to, email);
      assert.match(messages.at(-1).html, /favicon-96x96\.png/);
      assert.ok(!messages.at(-1).text.includes(key));
      const submittedCode = code();
      const response = await verify(challenge, submittedCode);
      assert.equal(response.order.amount, 6900);
      assert.equal(response.order.currency, "INR");
      assert.equal(order.notes.email, email);
      await verify(challenge, submittedCode, 400);
      db.prepare("UPDATE replacement_challenges SET created=created-61000").run();
      const resumed = await ask(email, "transfer", key);
      assert.equal((await verify(resumed.challenge, code())).order.orderId, order.id);
      assert.equal(orderCount, 1);
      const checkout = payment("pay_transfer");
      await api("purchase", { ...checkout, razorpaySignature: "wrong" }, 402);
      order.amount = 1;
      await api("purchase", checkout, 402);
      order.amount = 6900;
      failMail = true;
      const result = await api("purchase", checkout, 201);
      assert.equal(result.replacement, true);
      assert.equal(result.emailDelivery.sent, false);
      assert.equal(messages.at(-1).to, email);
      const newKey = delivered();
      assert.ok(!JSON.stringify(result).includes(newKey));
      assert.notEqual(key, newKey);
      assert.ok(!info(newKey));
      await api("verify-license", owner);
      await api("activate", { ...owner, deviceFingerprint: newPC }, 409);
      const pending = db.prepare("SELECT * FROM license_replacements WHERE original_id=?").get(old.id);
      assert.ok(pending.sealed_key && !pending.sealed_key.includes(newKey));
      assert.equal(pending.state, "failed");
      await api("admin/replacements", undefined, 401);
      await api("admin/replacements/" + pending.id + "/retry", {}, 401);
      await api("purchase", checkout, 409);
      failMail = false;
      db.prepare("UPDATE license_replacements SET due=0").run();
      await Promise.all([recoverReplacements(), recoverReplacements()]);
      assert.equal(delivered(), newKey);
      assert.equal(info(key).status, "blocked");
      assert.equal(info(newKey).license_type, old.license_type);
      assert.equal(db.prepare("SELECT source FROM admin_license_keys WHERE license_id=?").get(info(newKey).id).source, "replacement");
      assert.equal(info(newKey).expiry_date, old.expiry_date);
      assert.equal(db.prepare("SELECT sealed_key FROM license_replacements").get().sealed_key, null);
      assert.equal((await request(oldLink.replace("/api/", "/"))).status, 403);
      await api("customer-login", owner, 403);
      await api("verify-license", owner, 403);
      await api("activate", owner, 403);
      await api("admin/licenses/" + old.id + "/unblock", {}, 409, admin);
      await api("admin/replacements/" + pending.id + "/retry", {}, 409, admin);
      const newOwner = { ...owner, licenseKey: newKey, deviceFingerprint: newPC };
      await api("activate", newOwner);
      await api("customer-login", newOwner);
      await api("activate", { ...newOwner, deviceFingerprint: oldPC }, 409);
      assert.equal((await api("verify-license", newOwner)).status, "valid");
      const [record] = await api("admin/replacements", undefined, 200, admin);
      assert.equal(record.amount, 6900);
      assert.equal(record.email, email);
      assert.equal(record.kind, "transfer");
      assert.equal(record.previous, key.slice(-4));
      assert.equal(record.replacement, newKey.slice(-4));
      assert.equal(record.state, "sent");
      assert.ok(!JSON.stringify(record).includes(newKey));
    },
  );
  await t.test(
    "lost key from suffix survives closed checkout and repeated webhook, including admin mail retry",
    async () => {
      const email = "lost@example.com",
        key = await create(email);
      const { challenge } = await ask(email, "lost", key.slice(-4).toLowerCase());
      const result = await verify(challenge, code());
      assert.equal(result.order.amount, 6900);
      const payload = JSON.stringify({
        event: "payment.captured",
        payload: { payment: { entity: { id: "pay_lost", order_id: order.id } } },
      });
      failMail = true;
      const count = messages.length;
      for (let i = 0; i < 2; i++) {
        const res = await request(base + "/hook", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-razorpay-signature": createHmac("sha256", "test-hook").update(payload).digest("hex"),
          },
          body: payload,
        });
        assert.equal(res.status, 202);
        db.prepare("UPDATE pending_captures SET due=0").run();
        await recoverCaptures();
      }
      assert.equal(messages.length, count + 1);
      const [row] = await api("admin/replacements", undefined, 200, admin);
      assert.equal(row.kind, "lost");
      assert.equal(row.state, "failed");
      failMail = false;
      const newKey = delivered();
      await api("admin/replacements/" + row.id + "/retry", {}, 200, admin);
      assert.equal(delivered(), newKey);
      assert.equal(messages.at(-1).to, email);
      assert.equal(info(key).status, "blocked");
      assert.equal(info(newKey).status, "inactive");
      assert.equal(db.prepare("SELECT COUNT(*) n FROM purchases WHERE payment_id='pay_lost'").get().n, 1);
      await api("purchase", payment("pay_lost"), 409);
    },
  );
  await t.test(
    "changed license status prevents sending a key even after the gateway takes payment",
    async () => {
      const email = "check@example.com",
        proof = await create(email);
      const { challenge } = await ask(email, "transfer", proof);
      await verify(challenge, code());
      const count = messages.length;
      const id = info(proof).id;
      await api("admin/licenses/" + id + "/block", {}, 200, admin);
      const result = await api("purchase", payment("pay_review"), 201);
      assert.equal(result.emailDelivery.sent, false);
      assert.equal(result.emailDelivery.review, true);
      const row = (await api("admin/replacements", undefined, 200, admin)).find(
        (item) => item.payment_id === "pay_review",
      );
      assert.equal(row.state, "review");
      assert.equal(row.replacement, null);
      assert.equal(messages.length, count);
      db.prepare("UPDATE replacement_challenges SET created=created-61000").run();
      await ask(email, "lost", proof.slice(-4));
      assert.equal(messages.length, count);
    },
  );
  await t.test(
    "no order with a mismatched email or expired key, no extra OTP data in responses",
    async () => {
      const email = "expired@example.com",
        proof = await create(email);
      const count = messages.length;
      db.prepare("UPDATE licenses SET expiry_date=? WHERE id=?").run(
        new Date(Date.now() - 10000).toISOString(),
        info(proof).id,
      );
      const response = await ask(email, "transfer", proof);
      assert.deepEqual(Object.keys(response).sort(), ["challenge", "expiresIn"]);
      await ask("other@example.com", "lost", proof.slice(-4));
      assert.equal(messages.length, count);
      await verify(response.challenge, "123456", 400);
    },
  );
});
