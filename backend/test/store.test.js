import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import express from "express";
import Razorpay from "razorpay";

test("store purchase and private delivery", async (t) => {
  const temp = mkdtempSync(join(tmpdir(), "velo-delivery-"));
  const file = (name) => join(temp, name);
  const productId = "keshav-with-velo";
  const buyer = { name: "Test Buyer", email: "buyer@example.com" };
  const gift = { name: "Test Editor", email: "editor@example.com", message: "Enjoy <editing> & motion" };
  const app = express();
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const base = "http://127.0.0.1:" + server.address().port;
  Object.assign(process.env, {
    NODE_ENV: "test",
    LEGACY_R2_URL: "",
    CURRENT_DRIVE_URL: "",
    DATABASE_PATH: file("test.sqlite"),
    MONGODB_URI: "",
    PUBLIC_BASE_URL: base,
    EXTENSION_PRODUCT_ID: productId,
    SMTP_HOST: "",
    RESEND_API_KEY: "test-only",
    EXTENSION_ZIP_PATH: file("current.zip"),
    LEGACY_ZIP_PATH: file("legacy.zip"),
    RAZORPAY_KEY_ID: "test",
    RAZORPAY_KEY_SECRET: "test-secret",
    RAZORPAY_WEBHOOK_SECRET: "test-hook",
    STRIPE_SECRET_KEY: "",
    LICENSE_EXPIRY_DAYS: "365",
    MASTER_LICENSE_EMAIL: "",
    MASTER_LICENSE_KEY: "",
  });
  writeFileSync(file("current.zip"), "PK-current");
  writeFileSync(file("legacy.zip"), "PK-legacy");
  let order,
    captured = true,
    amountOverride,
    mail;
  t.mock.method(Razorpay.prototype, "addResources", function () {
    this.orders = {
      async create(data) {
        order = { ...data, id: "order_test" };
        return order;
      },
      async fetch() {
        return order;
      },
    };
    this.payments = {
      async fetch() {
        return {
          order_id: order.id,
          amount: amountOverride ?? order.amount,
          currency: order.currency,
          status: captured ? "captured" : "authorized",
        };
      },
    };
  });
  const localFetch = globalThis.fetch;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://api.resend.com/emails");
    mail = JSON.parse(options.body);
    return Response.json({ id: "test-message" });
  });
  await import("../src/db/init.js");
  const { db } = await import("../src/db/connection.js");
  t.after(() => {
    server.close();
    db.close();
    rmSync(temp, { recursive: true, force: true });
  });
  const { publicRoutes, captureWebhook, recoverCaptures } = await import("../src/routes/publicRoutes.js");
  app.post("/hook", express.raw({ type: "application/json" }), captureWebhook);
  app.use(express.json(), publicRoutes);
  app.use((err, req, res, next) => res.status(err.statusCode || 500).json({ error: err.message }));
  async function post(route, input, expected = 200) {
    const response = await localFetch(base + "/" + route, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    });
    const data = await response.json();
    assert.equal(response.status, expected, route + " " + JSON.stringify(data));
    return data;
  }
  const get = (url, headers) => localFetch(url.replace("/api/", "/"), { redirect: "manual", headers });
  const checkout = { ...buyer, productId, plan: "India Launch", gift };
  const purchase = (id) => ({
    productId,
    paymentId: id,
    paymentProvider: "razorpay",
    razorpayOrderId: "order_test",
    razorpaySignature: createHmac("sha256", "test-secret")
      .update("order_test|" + id)
      .digest("hex"),
    email: "override@example.com",
    licenseType: "lifetime",
  });
  await t.test("recipient validation, inactive plans, coupon and captured amount", async () => {
    await post("razorpay/order", { ...checkout, gift: { ...gift, email: "invalid" } }, 400);
    db.prepare("UPDATE product_plans SET is_active=0 WHERE plan_key='India Launch'").run();
    await post("razorpay/order", checkout, 409);
    db.prepare("UPDATE product_plans SET is_active=1").run();
    db.prepare("INSERT INTO coupons(code,discount_type,discount_value) VALUES('TEST','percent',10)").run();
    const quote = await post("checkout/quote", { productId, plan: "India Launch", couponCode: "TEST" });
    assert.deepEqual(quote, { amount: 8910, currency: "INR", originalAmount: 9900 });
    const { order: created } = await post("razorpay/order", { ...checkout, couponCode: "TEST" }, 201);
    assert.equal(created.amount, 8910);
    await post("purchase", { ...purchase("pay_1"), razorpaySignature: "bad" }, 402);
    captured = false;
    await post("purchase", purchase("pay_1"), 402);
    captured = true;
    amountOverride = 1;
    await post("purchase", purchase("pay_1"), 402);
    amountOverride = null;
    assert.equal(db.prepare("SELECT COUNT(*) n FROM licenses").get().n, 0);
  });
  await t.test("gift belongs to the recipient recorded on the verified order", async () => {
    const response = await post("purchase", purchase("pay_1"), 201);
    assert.deepEqual(response, {
      status: "success",
      email: gift.email,
      gift: true,
      emailDelivery: { sent: true },
    });
    assert.equal(mail.to, gift.email);
    assert.match(mail.html, /Enjoy &lt;editing&gt; &amp; motion/);
    assert.doesNotMatch(mail.html, /r2\.dev|drive\.google/);
    assert.equal(db.prepare("SELECT license_type FROM licenses").get().license_type, "standard");
    await post("purchase", purchase("pay_1"), 409);
  });
  const key = mail.text.match(/Activation key: (\S+)/)[1];
  const saved = db.prepare("SELECT sealed, source FROM admin_license_keys").get();
  assert.equal(saved.source, "purchase");
  assert.ok(!saved.sealed.includes(key));
  const creds = { email: gift.email, licenseKey: key };
  const links = mail.text.match(/http:\/\/127\.0\.0\.1:\d+\/api\/download-link\?token=[\w-]+/g);
  await t.test("license mail pairs both private downloads with their own tutorials and embeds the cover", () => {
    const tutorials = [
      "https://youtu.be/nGN_s6YI5pI?si=62gdWZ9ypomx_JeY",
      "https://www.youtube.com/watch?v=veyYMmHpWeM",
    ];
    const actions = [...mail.html.matchAll(/href="([^"]+)" aria-label="(?:Watch|Download)/g)];
    assert.deepEqual(actions.map(match => match[1]), [tutorials[0], links[0], tutorials[1], links[1]]);
    for (const url of tutorials) assert.ok(mail.text.includes(url));
    assert.doesNotMatch(mail.html, /coming soon/i);
    assert.ok(mail.html.includes(">" + key + "</div>"));
    assert.ok(!mail.subject.includes(key));
    assert.ok(![...mail.html.matchAll(/href="([^"]+)"/g)].some(match => match[1].includes(key)));
    assert.equal(mail.attachments.length, 1);
    assert.ok(mail.html.includes('src="cid:' + mail.attachments[0].content_id + '"'));
    const cover = Buffer.from(mail.attachments[0].content, "base64");
    assert.equal(cover.readUInt16BE(0), 0xffd8);
  });
  await t.test("edition-specific email links, no redirects and range support", async () => {
    assert.equal(links.length, 2);
    for (const [i, edition] of ["legacy", "current"].entries()) {
      const res = await get(links[i]);
      assert.equal(res.status, 200);
      assert.match(res.headers.get("cache-control"), /no-store/);
      assert.equal(await res.text(), "PK-" + edition);
    }
    const partial = await get(links[0], { Range: "bytes=0-1" });
    assert.equal(partial.status, 206);
    assert.equal(await partial.text(), "PK");
    assert.equal((await get(links[0] + "x")).status, 403);
  });
  await t.test("R2 ranges and Drive mirror require full, active licenses", async (t) => {
    const { config } = await import("../src/config.js");
    const { remoteLink } = await import("../src/utils/remoteEditions.js");
    assert.throws(() => remoteLink("https://drive.google.com.example.org/file/d/123", "drive"));
    assert.throws(() => remoteLink("https://pub-123.r2.dev.example.org/demo.zip", "r2"));
    assert.throws(() => remoteLink("https://pub-123.r2.dev/demo.zip?auth=hidden", "r2"));
    assert.equal((await post("customer-login", creds)).driveAvailable, false);
    config.currentDrive = remoteLink("https://drive.google.com/file/d/demo/view", "drive");
    config.legacyR2 = remoteLink("https://pub-123.r2.dev/demo.zip", "r2");
    const signed = await post("customer-login", creds);
    assert.equal(signed.driveAvailable, true);
    assert.doesNotMatch(JSON.stringify(signed), /drive\.google|r2\.dev/);
    await post("customer-download/drive", { ...creds, email: buyer.email }, 403);
    assert.equal((await post("customer-download/drive", creds)).driveUrl, config.currentDrive.href);
    let calls = 0;
    t.mock.method(globalThis, "fetch", async (url, options) => {
      calls++;
      assert.equal(url.href, config.legacyR2.href);
      assert.equal(options.redirect, "error");
      assert.equal(options.headers.range, "bytes=0-1");
      assert.equal(options.headers.authorization, undefined);
      if (calls === 2) return Response.json({ error: "internal" }, { status: 403 });
      return new Response(Buffer.from("PK"), {
        status: 206, headers: { "Content-Range": "bytes 0-1/7000000", "Set-Cookie": "secret" },
      });
    });
    const { downloadUrl } = await post("customer-download/legacy", creds);
    const headers = { Range: "bytes=0-1" };
    assert.equal((await get(downloadUrl + "a", headers)).status, 403);
    const result = await get(downloadUrl, headers);
    assert.equal(result.status, 206);
    assert.equal(await result.text(), "PK");
    assert.equal(result.headers.get("content-range"), "bytes 0-1/7000000");
    assert.equal(result.headers.get("set-cookie"), null);
    assert.match(result.headers.get("content-disposition"), /2019-2022/);
    assert.equal((await get(downloadUrl, headers)).status, 503);
    db.prepare("UPDATE licenses SET status='blocked'").run();
    assert.equal((await get(downloadUrl, headers)).status, 403);
    await post("customer-download/drive", creds, 403);
    assert.equal(calls, 2);
    db.prepare("UPDATE licenses SET status='inactive'").run();
    config.currentDrive = config.legacyR2 = null;
  });
  await t.test("full key required, fresh download, update and revocation", async () => {
    await post("customer-login", { email: gift.email, keyLast4: key.slice(-4) }, 400);
    await post("customer-download/current", { ...creds, email: buyer.email }, 403);
    await post("customer-login", creds);
    db.prepare("UPDATE extension_versions SET download_path='https://example.invalid/old.zip'").run();
    const fresh = await post("customer-download/current", creds);
    assert.equal(await (await get(fresh.downloadUrl)).text(), "PK-current");
    const update = await post("check-update", { licenseKey: key, currentVersion: "0.1" });
    assert.equal(await (await get(update.downloadUrl)).text(), "PK-current");
    db.prepare("UPDATE licenses SET status='blocked'").run();
    assert.equal((await get(fresh.downloadUrl)).status, 403);
    await post("customer-download/legacy", creds, 403);
    db.prepare("UPDATE licenses SET status='active', expiry_date='2000-01-01'").run();
    assert.equal((await get(links[1])).status, 403);
    db.prepare("UPDATE licenses SET expiry_date=NULL").run();
    db.prepare("UPDATE download_tokens SET expires_at=0").run();
    assert.equal((await get(links[0])).status, 403);
  });
  await t.test("signed webhook recovers closed checkouts and deduplicates callbacks", async () => {
    const payload = JSON.stringify({
      event: "payment.captured",
      payload: { payment: { entity: { id: "pay_pending", order_id: "order_test" } } },
    });
    const send = async (secret) =>
      localFetch(base + "/hook", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-razorpay-signature": createHmac("sha256", secret).update(payload).digest("hex"),
        },
        body: payload,
      });
    assert.equal((await send("fake")).status, 401);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM pending_captures").get().n, 0);
    for (let i = 0; i < 2; i++) {
      assert.equal((await send("test-hook")).status, 202);
      db.prepare("UPDATE pending_captures SET due=0").run();
      await recoverCaptures();
      assert.equal(db.prepare("SELECT COUNT(*) AS n FROM pending_captures").get().n, 0);
      assert.equal(db.prepare("SELECT COUNT(*) AS n FROM licenses").get().n, 2);
    }
    assert.equal(mail.to, gift.email);
    await post("purchase", purchase("pay_pending"), 409);
  });
  await t.test("INR 99 VPS Standard self purchase stays valid after a year on one device", async (t) => {
    const { config } = await import("../src/config.js");
    const { hashLicenseKey } = await import("../src/utils/license.js");
    const original = config.licenseExpiryDays;
    t.after(() => { config.licenseExpiryDays = original; });
    config.licenseExpiryDays = 0;
    const { order: created } = await post("razorpay/order", { ...buyer, productId, plan: "India Launch" }, 201);
    assert.equal(created.amount, 9900);
    assert.equal(created.currency, "INR");
    const result = await post("purchase", purchase("pay_self_india"), 201);
    assert.equal(result.gift, false);
    assert.equal(mail.to, buyer.email);
    const licenseKey = mail.text.match(/Activation key: (\S+)/)[1];
    const license = db.prepare("SELECT * FROM licenses WHERE license_hash=?").get(hashLicenseKey(licenseKey));
    assert.equal(license.license_type, "standard");
    assert.equal(license.expiry_date, null);
    const activation = { email: buyer.email, licenseKey, deviceFingerprint: "paid-example-device-one" };
    await post("activate", activation);
    const later = Date.now() + 370 * 86400000;
    t.mock.method(Date, "now", () => later);
    assert.deepEqual(await post("verify-license", activation), {
      status: "valid", licenseType: "standard", expiryDate: null,
    });
    await post("activate", { ...activation, deviceFingerprint: "paid-example-device-two" }, 409);
    assert.equal((await post("verify-license", activation)).status, "valid");
  });
  await t.test("international self purchase and missing delivery files", async () => {
    const { order: created } = await post(
      "razorpay/order",
      { ...buyer, productId, plan: "International" },
      201,
    );
    assert.equal(created.currency, "USD");
    const data = await post("purchase", purchase("pay_2"), 201);
    assert.equal(data.gift, false);
    assert.equal(mail.to, buyer.email);
    rmSync(file("current.zip"));
    await post("razorpay/order", checkout, 503);
  });
});
