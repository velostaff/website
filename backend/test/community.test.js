import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { OAuth2Client } from "google-auth-library";
import Database from "better-sqlite3";
import express from "express";
import { deflateRawSync, crc32 } from "node:zlib";

function zip(edition) {
  const data = Buffer.from(edition),
    compressed = deflateRawSync(data),
    name = Buffer.from("edition.txt");
  const hdr = Buffer.alloc(30);
  hdr.writeUInt32LE(0x04034b50);
  hdr.writeUInt16LE(20, 4);
  hdr.writeUInt16LE(8, 8);
  hdr.writeUInt32LE(crc32(data), 14);
  hdr.writeUInt32LE(compressed.length, 18);
  hdr.writeUInt32LE(data.length, 22);
  hdr.writeUInt16LE(name.length, 26);
  const file = Buffer.concat([hdr, name, compressed]);
  const dir = Buffer.concat([
    Buffer.from([80, 75, 1, 2, 20, 0]),
    hdr.subarray(4),
    Buffer.alloc(12),
    Buffer.alloc(2),
    name,
  ]);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(file.length, 16);
  return Buffer.concat([file, dir, end]);
}

test("store accounts, news, reviews and edition management", async (t) => {
  const before = process.cwd(),
    dir = mkdtempSync(join(tmpdir(), "velo-news-"));
  process.chdir(dir);
  const old = new Database("test.sqlite");
  old.exec(`CREATE TABLE extension_versions(id INTEGER PRIMARY KEY,version TEXT UNIQUE,download_path TEXT,notes TEXT,is_active INTEGER,created_at TEXT);
    INSERT INTO extension_versions VALUES(1,'0.9','./storage/extensions/old.zip','Previous',1,CURRENT_TIMESTAMP)`);
  old.close();
  const app = express(),
    server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const origin = "http://127.0.0.1:" + server.address().port;
  Object.assign(process.env, {
    NODE_ENV: "test",
    ADMIN_EMAIL: "StoreOwner@example.com",
    ADMIN_PASSWORD: "test-only-store-password",
    SUPPORT_AI_KEY: "test",
    DATABASE_PATH: "test.sqlite",
    MONGODB_URI: "",
    PUBLIC_BASE_URL: origin,
    GOOGLE_CLIENT_ID: "test-client",
    SMTP_HOST: "",
    RESEND_API_KEY: "testing",
  });
  await import("../src/db/init.js");
  const { db } = await import("../src/db/connection.js");
  t.after(() => {
    server.close();
    db.close();
    process.chdir(before);
    rmSync(dir, { recursive: true, force: true });
  });
  const { adminRoutes } = await import("../src/routes/adminRoutes.js");
  const { community, deliverCampaigns } = await import("../src/routes/community.js");
  const { publicRoutes } = await import("../src/routes/publicRoutes.js");
  app.use(express.json());
  app.use("/api/community", community);
  app.use("/api/admin", adminRoutes);
  app.use("/api", publicRoutes);
  const realFetch = globalThis.fetch,
    sent = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (url === "https://api.openai.com/v1/responses") {
      const body = JSON.parse(options.body);
      assert.equal(body.store, false);
      assert.equal(body.input.length, 1);
      assert.doesNotMatch(JSON.stringify(body.input), /@|pay_private|mock-google/);
      return Response.json({
        output: [{ content: [{ type: "output_text", text: "Check the spam folder." }] }],
      });
    }
    assert.equal(url, "https://api.resend.com/emails");
    sent.push(JSON.parse(options.body));
    return Response.json({ id: "abc" });
  });
  const json = async (path, body, token, status = 200) => {
    const binary = Buffer.isBuffer(body);
    const res = await realFetch(origin + "/api/" + path, {
      method: body ? "POST" : "GET",
      headers: {
        "Content-Type": binary ? "application/zip" : "application/json",
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      body: binary ? body : JSON.stringify(body),
    });
    const result = await res.json();
    assert.equal(res.status, status, path + " " + JSON.stringify(result));
    return result;
  };
  await json("admin/dev-login", {}, undefined, 404);
  const admin = (
    await json("admin/login", { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD })
  ).token;
  await t.test("admin access accepts an existing email with different capitalization", async () => {
    const signIn = await json("admin/login", {
      email: "storeowner@example.com",
      password: process.env.ADMIN_PASSWORD,
    });
    assert.ok(signIn.token);
    await json("admin/licenses", undefined, signIn.token);
    await json("admin/licenses", undefined, undefined, 401);
  });
  await t.test("chat requires a verified Google member, even when using only store answers", async () => {
    for (const value of [undefined, admin, "bad-signature"]) {
      await json("community/support", { question: "Missing email" }, value, 401);
    }
  });
  let gmail;
  let member;
  await t.test("Google identity is verified, separate from admin and downloads", async () => {
    const { googleClientId } = await json("community/config");
    assert.equal(googleClientId, "test-client");
    const credential = "mock-google-identity-token";
    t.mock.method(OAuth2Client.prototype, "verifyIdToken", async ({ audience, idToken }) => {
      assert.equal(audience, "test-client");
      if (idToken === credential + "-unverified")
        return {
          getPayload: () => ({
            sub: "not-verified",
            email: "notverified@example.com",
            email_verified: false,
          }),
        };
      if (idToken === credential + "-external")
        return { getPayload: () => ({ sub: "external", email: "temp@example.com", email_verified: true }) };
      if (idToken === credential + "-gmail")
        return {
          getPayload: () => ({ sub: "personal", email: "personal@gmail.com", email_verified: true }),
        };
      if (idToken !== credential) throw Error("not verified");
      return {
        getPayload: () => ({
          sub: "mock-google-user",
          hd: "example.com",
          email: "editor@example.com",
          email_verified: true,
        }),
      };
    });
    await json("community/google", { credential: credential + "x" }, null, 401);
    await json("community/google", { credential: credential + "-unverified" }, null, 401);
    await json("community/google", { credential: credential + "-external", hd: "example.com" }, null, 403);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM members").get().n, 0);
    gmail = (await json("community/google", { credential: credential + "-gmail" })).token;
    const account = await json("community/google", { credential });
    assert.ok(account.expiresAt > Date.now());
    member = account.token;
    assert.equal(account.subscribed, 0);
    await json("admin/overview", undefined, member, 401);
    await json("customer-download/current", {}, member, 400);
    await json("community/preferences", { subscribed: true }, member);
    assert.equal((await json("admin/campaigns", undefined, admin)).count, 1);
  });
  await t.test("optional AI only sees the current non-sensitive question with permission", async () => {
    const ask = (data, status) => json("community/support", data, member, status);
    assert.notEqual(
      (await ask({ question: "Which SRT tools are available?" })).answer,
      "Check the spam folder.",
    );
    const question = "Which SRT tools are available?";
    const reply = await ask({ question, online: true });
    assert.equal(reply.answer, "Check the spam folder.");
    await ask({ question: "check AAAA-BBBB-CCCC-DDDD", online: true }, 400);
    await ask({ question: "check me@domain.example" }, 400);
    await ask({ question: "check OTP 123456" }, 400);
    await ask({ question: "hello", previous: "test@example.com" }, 400);
    await ask({ question: "where is my key?", email: "person@example.com", checkDelivery: true }, 400);
    await ask({ question: "Help with motion design", online: true }, 200);
  });
  await t.test(
    "guidance separates undelivered orders from lost licenses and understands follow-ups",
    async () => {
      const ask = (question, topic) => json("community/support", { question, topic }, gmail);
      const first = await ask("Payment ho gayi mail nhi aayi");
      assert.equal(first.topic, "mail");
      assert.equal((await ask("Bhai mail nahi aayi")).topic, "mail");
      assert.match(first.answer, /spelling/);
      assert.doesNotMatch(first.answer, /₹69/);
      assert.equal((await ask("checked", first.topic)).topic, "checked");
      assert.equal((await ask("गलत ईमेल डाल दी")).topic, "typo");
      assert.equal((await ask("email glt dal diya")).topic, "typo");
      assert.equal((await ask("Wrong license key")).topic, "activation");
      const giftMail = await ask("Gift email missing");
      assert.equal(giftMail.topic, "giftMail");
      assert.deepEqual(giftMail.actions, ["typo", "checked", "delivery"]);
      assert.equal((await ask("email sahi hai", "mail")).topic, "checked");
      assert.equal((await ask("emial wrng dal diya")).topic, "typo");
      assert.match((await ask("lost key")).answer, /₹69/);
      assert.match((await ask("transfer to a new laptop")).answer, /full key/);
      assert.equal((await ask("No email code")).topic, "otp");
      assert.equal((await ask("how to install")).topic, "install");
      assert.equal((await ask("double charged")).topic, "payment");
    },
  );
  await t.test(
    "delivery status is scoped to the verified recipient and never returns customer records",
    async () => {
      const jwt = (await import("jsonwebtoken")).default;
      const { config } = await import("../src/config.js");
      const identity = { sub: "personal", role: "member", googleEmail: "personal@gmail.com" };
      for (const invalid of [
        jwt.sign(identity, config.jwtSecret, { expiresIn: -1, audience: "store-updates" }),
        jwt.sign(identity, config.jwtSecret, { expiresIn: 60, audience: "other" }),
        jwt.sign({ role: "member", sub: "personal" }, config.jwtSecret, {
          expiresIn: 60,
          audience: "store-updates",
        }),
      ])
        await json("community/support", { question: "Check my delivery" }, invalid, 401);
      const delivery = (token) =>
        json(
          "community/support",
          { question: "Check my delivery", checkDelivery: true, online: true },
          token,
        );
      const id = db
        .prepare("INSERT INTO users(name,email) VALUES('Sample','personal@gmail.com')")
        .run().lastInsertRowid;
      db.prepare(
        "INSERT INTO purchases(user_id,product_id,payment_provider,payment_id,status) VALUES(?,'400X','razorpay','pay_private','paid')",
      ).run(id);
      db.prepare("INSERT INTO delivery_status VALUES('razorpay','pay_private','sent')").run();
      const reply = await delivery(gmail);
      assert.match(reply.answer, /marked sent/);
      assert.doesNotMatch(JSON.stringify(reply), /personal|gmail|pay_private/);
      assert.match((await delivery(member)).answer, /couldn’t match/);
      for (const state of ["pending", "review"]) {
        db.prepare("UPDATE delivery_status SET state=? WHERE payment_id='pay_private'").run(state);
        const expected = state === "pending" ? /awaiting/ : /manual review/;
        assert.match((await delivery(gmail)).answer, expected);
      }
      db.prepare("UPDATE delivery_status SET state='failed' WHERE payment_id='pay_private'").run();
      assert.match((await delivery(gmail)).answer, /delivery failed/);
      db.prepare("UPDATE members SET email='changed@gmail.com' WHERE sub='personal'").run();
      await json("community/support", { question: "check" }, gmail, 401);
      db.prepare("DELETE FROM delivery_status WHERE payment_id='pay_private'").run();
      db.prepare("DELETE FROM users WHERE id=?").run(id);
    },
  );
  await t.test("moderation prevents unverified, duplicate and unapproved reviews", async () => {
    const email = "editor@example.com";
    const { licenseKey } = await json("admin/manual-license", { email, name: "Test User" }, admin, 201);
    const review = { email, licenseKey, city: "Pune", name: "User", comment: "This is a test", rating: 4 };
    await json("community/reviews", { ...review, email: "other@example.com" }, null, 403);
    await json("community/reviews", review, null, 201);
    await json("community/reviews", review, null, 409);
    assert.equal((await json("community/reviews")).length, 0);
    await json("admin/reviews/1", { state: "approved" }, admin);
    const [published] = await json("community/reviews");
    assert.equal(published.city, "Pune");
    assert.equal(published.email, undefined);
    await json("admin/licenses/1/block", {}, admin);
    await json("admin/licenses/1/reset-device", {}, admin);
    await json("customer-login", { email, licenseKey }, null, 403);
  });
  await t.test(
    "old DB, two active ZIPs with the same version, update delivery and incomplete uploads",
    async () => {
      const [old] = await json("admin/versions", undefined, admin);
      assert.equal(old.edition, "current");
      assert.equal(old.version, "0.9");
      const email = "zip@example.com";
      const { licenseKey } = await json("admin/manual-license", { email, name: "ZIP test" }, admin, 201);
      const route = "admin/versions/upload?isActive=true&version=2.0&edition=";
      await json(route + "legacy", Buffer.from("PKbad"), admin, 400);
      for (const edition of ["current", "legacy"])
        await json(
          route + edition + (edition === "legacy" ? "&announce=true" : ""),
          zip(edition),
          admin,
          201,
        );
      await json(route + "legacy", zip("duplicate"), admin, 409);
      for (const edition of ["current", "legacy"]) {
        const update = await json("check-update", { licenseKey, currentVersion: "1", edition });
        assert.equal(update.version, "2.0");
        const res = await realFetch(update.downloadUrl);
        assert.deepEqual(Buffer.from(await res.arrayBuffer()), zip(edition));
      }
      assert.equal((await json("admin/versions", undefined, admin)).filter((v) => v.is_active).length, 2);
    },
  );
  await t.test("registering a private ZIP keeps active releases intact on error", async () => {
    const rows = await json("admin/versions", undefined, admin);
    const active = rows.find((v) => v.is_active && v.edition === "current");
    await json(
      "admin/versions",
      { version: "3.0", downloadPath: "storage/extensions/missing.zip", isActive: true },
      admin,
      400,
    );
    const record = { version: "3.0", downloadPath: active.download_path, notes: "Existing ZIP" };
    await json("admin/versions", record, admin, 201);
    await json("admin/versions", record, admin, 409);
    const after = await json("admin/versions", undefined, admin);
    assert.equal(after.find((v) => v.is_active && v.edition === "current").id, active.id);
  });
  await t.test("Standard binds one device per key, not one key per device", async () => {
    const email = "device-ownership@example.test";
    const first = "test-editor-device-one";
    const second = "test-editor-device-two";
    const keys = [];
    for (let i = 0; i < 2; i++) {
      const { licenseKey } = await json("admin/manual-license",
        { email, name: "Device test", licenseType: "standard", expiryDays: 0 }, admin, 201);
      keys.push(licenseKey);
      await json("activate", { email, licenseKey, deviceFingerprint: first });
    }
    assert.notEqual(keys[0], keys[1]);
    for (const licenseKey of keys) {
      await json("activate", { email, licenseKey, deviceFingerprint: second }, null, 409);
      await json("verify-license", { licenseKey, deviceFingerprint: second }, null, 403);
      const check = await json("verify-license", { licenseKey, deviceFingerprint: first });
      assert.equal(check.status, "valid");
      assert.equal(check.expiryDate, null);
    }
  });
  await t.test("activation, verification, device reset and lifetime expiry", async () => {
    const email = "lifetime@example.com";
    const { licenseKey } = await json(
      "admin/manual-license",
      { email, name: "Lifetime owner", licenseType: "lifetime" },
      admin,
      201,
    );
    const deviceFingerprint = "local-test-device-001";
    const id = db.prepare("SELECT id FROM licenses WHERE license_type='lifetime'").get().id;
    const activation = { email, licenseKey, deviceFingerprint };
    await json("activate", activation);
    const verified = await json("verify-license", activation);
    assert.equal(verified.status, "valid");
    assert.equal(verified.expiryDate, null);
    await json("verify-license", { licenseKey, deviceFingerprint: "a-different-device" }, null, 403);
    await json("activate", { ...activation, deviceFingerprint: "local-test-device-002" }, null, 409);
    await json("admin/licenses/" + id + "/reset-device", {}, admin);
    await json("verify-license", activation, null, 403);
    await json("activate", { ...activation, deviceFingerprint: "local-test-device-002" });
    await json("admin/licenses/" + id + "/block", {}, admin);
    await json("activate", activation, null, 403);
    await json("admin/licenses/" + id + "/unblock", {}, admin);
    assert.equal(
      (await json("verify-license", { licenseKey, deviceFingerprint: "local-test-device-002" })).status,
      "valid",
    );
  });
  await t.test(
    "opted-in release, unsubscribe, schedule, cancellation and preview with no live email",
    async () => {
      const release = await json(
        "admin/campaigns/release-preview",
        { edition: "legacy", version: "2.0", notes: "Highlights <tag>" },
        admin,
      );
      assert.match(release.html, /2019–2022/);
      assert.match(release.html, /Highlights &lt;tag&gt;/);
      const message = { subject: "Product launch", body: "Hello <b>there</b>" };
      const preview = await json("admin/campaigns/preview", message, admin);
      assert.match(preview.html, /&lt;b&gt;/);
      assert.match(preview.html, /favicon-96x96\.png/);
      assert.equal(sent.length, 0);
      await deliverCampaigns();
      await deliverCampaigns();
      assert.equal(sent.length, 1);
      assert.equal(sent[0].attachments, undefined);
      assert.equal(sent[0].to, "editor@example.com");
      const unsubscribe = sent[0].text.split("Unsubscribe ")[1];
      assert.equal((await realFetch(unsubscribe)).status, 200);
      assert.equal((await json("admin/campaigns", message, admin, 201)).queued, 1);
      await realFetch(unsubscribe, { method: "POST" });
      await deliverCampaigns();
      assert.equal(sent.length, 1);
      await json("community/preferences", { subscribed: true }, member);
      await json("admin/campaigns", { ...message, due: Date.now() + 600000 }, admin, 201);
      await deliverCampaigns();
      assert.equal(sent.length, 1);
      await json("admin/campaigns/3/cancel", {}, admin);
      assert.equal((await json("admin/campaigns", undefined, admin)).campaigns[0].queued, 0);
    },
  );
});
