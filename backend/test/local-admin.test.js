import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import express from "express";
import Database from "better-sqlite3";
import { createTraffic, mountTraffic } from "../src/services/traffic.js";

test("local preview can become a password-protected admin only once", async (t) => {
  const cwd = process.cwd(),
    temp = mkdtempSync(join(tmpdir(), "velo-admin-"));
  process.chdir(temp);
  Object.assign(process.env, {
    NODE_ENV: "test",
    DATABASE_PATH: "isolated.sqlite",
    LICENSE_EXPIRY_DAYS: "0",
    ADMIN_EMAIL: "",
    ADMIN_PASSWORD: "",
    MONGODB_URI: "",
  });
  await import("../src/db/init.js");
  const { db } = await import("../src/db/connection.js");
  const { verifyLicenseSnapshot } = await import("../ops/verify-licenses.mjs");
  const { adminRoutes } = await import("../src/routes/adminRoutes.js");
  const app = express();
  const closeTraffic = mountTraffic(app, { nodeEnv: "test", databasePath: process.env.DATABASE_PATH });
  app.use(express.json());
  app.use("/api/admin", adminRoutes);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.close();
    closeTraffic();
    db.close();
    process.chdir(cwd);
    rmSync(temp, { recursive: true, force: true });
  });
  const root = "http://127.0.0.1:" + server.address().port + "/api/admin/";
  const call = (path, data, token, extra = {}) =>
    fetch(root + path, {
      method: data ? "POST" : "GET",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://127.0.0.1:8080",
        ...(token ? { Authorization: "Bearer " + token } : {}),
        ...extra,
      },
      body: data ? JSON.stringify(data) : undefined,
    });
  const input = { email: "local@example.test", password: randomUUID() };
  assert.equal((await (await call("local-mode")).json()).preview, true);
  assert.equal((await call("dev-login", {}, null, { Origin: "https://example.org" })).status, 404);
  assert.equal((await call("dev-login", {}, null, { "X-Forwarded-For": "127.0.0.1" })).status, 404);
  assert.equal((await call("local-setup", input)).status, 401);
  const dev = (await (await call("dev-login", {})).json()).token;
  assert.equal((await call("overview", undefined, dev)).status, 200);
  await t.test("traffic collection is separate, origin restricted and reports are admin-only", async () => {
    const id = randomUUID();
    const view = { id, event: "view", country: "IN" };
    const post = (message, origin = "http://localhost:8081") =>
      fetch(new URL("../traffic", root), {
        method: "POST", headers: { Origin: origin }, body: JSON.stringify(message),
      });
    assert.equal((await call("traffic/live")).status, 401);
    assert.equal((await call("traffic")).status, 401);
    assert.equal((await post(view, "https://example.org")).status, 403);
    assert.equal((await post(view, "null")).status, 403);
    for (const input of [{...view, country:"invalid"}, {...view, id:"abc"}, {...view, page:"/contact?private"}, {...view, email:"unsafe"}, "x".repeat(600)])
      assert.equal((await post(input)).status, 400);
    assert.equal((await call("traffic?range=bad", undefined, dev)).status, 400);
    assert.equal((await post(view)).status, 204);
    assert.equal((await post({...view, event: "pulse"})).status, 204);
    const live = await call("traffic/live", undefined, dev);
    assert.match(live.headers.get("cache-control"), /no-store/);
    const snapshot = await live.json();
    assert.equal(snapshot.active, 1);
    assert.equal(snapshot.recent.length, 1);
    assert.equal(snapshot.recent[0].fresh, true);
    assert.ok(!JSON.stringify(snapshot).includes(id));
    const report = await (await call("traffic?range=7d&sample=1", undefined, dev)).json();
    assert.equal(report.demo, false);
    assert.equal(report.sample, false);
    assert.deepEqual(report.countries, [{country:"IN",visits:1}]);
    assert.equal(report.points.at(-1).views, 1);
    assert.ok(!JSON.stringify(report).includes(id));
    const pending = call("traffic/live?after="+snapshot.version+"&updated="+snapshot.updated, undefined, dev);
    await new Promise(done => setTimeout(done, 50));
    assert.equal((await post({...view,page:"contact"})).status, 204);
    const updated = await (await pending).json();
    assert.notEqual(snapshot.version, updated.version);
    assert.equal(updated.recent[0].page, "contact");
    assert.equal(updated.recent[0].visitor, updated.recent[1].visitor);
    assert.equal(updated.recent[0].fresh, false);
    assert.equal(updated.active, 1);
    assert.ok(updated.updated - snapshot.updated < 5000);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE name LIKE 'traffic%'").get().n, 0);
  });
  const setup = await call("local-setup", input, dev);
  assert.equal(setup.status, 201);
  const user = (await setup.json()).token;
  assert.equal((await (await call("local-mode")).json()).preview, false);
  assert.equal((await call("dev-login", {})).status, 404);
  assert.equal((await call("overview", undefined, dev)).status, 401);
  assert.equal((await call("local-setup", input, user)).status, 403);
  assert.equal((await call("overview", undefined, user)).status, 200);
  await import("../src/db/init.js?restart");
  assert.equal(db.prepare("SELECT count(*) AS total FROM admins").get().total, 1);
  assert.equal((await call("login", input)).status, 200);
  assert.equal((await call("login", { ...input, password: randomUUID() })).status, 401);

  await t.test("first install keeps historical records intact without creating recovery entries", async () => {
    // The old snapshot has no recovery table, as on the original VPS.
    db.exec(`
      ATTACH DATABASE ':memory:' AS old;
      SAVEPOINT simulateUpgrade;
      INSERT INTO main.users (name,email) VALUES ('Historical','historical@example.test');
      INSERT INTO main.licenses (user_id,license_hash,license_hint,status,expiry_date)
        VALUES(last_insert_rowid(),'old-fixture','DEMO','expired','2021-01-01');
      CREATE TABLE old.licenses AS SELECT * FROM main.licenses;
      CREATE TABLE old.devices AS SELECT * FROM main.devices;
    `);
    await import("../src/db/init.js?legacyFixture");
    verifyLicenseSnapshot(db);
    db.exec("ROLLBACK TO simulateUpgrade; RELEASE simulateUpgrade; DETACH DATABASE old");
  });
  await t.test("saved keys survive restart, require owner reauthentication and stay out of lists", async () => {
    const email = "editor@example.test";
    const result = await call("manual-license", { email, name: "Local editor" }, user);
    assert.equal(result.status, 201);
    assert.match(result.headers.get("cache-control"), /no-store/);
    const { licenseKey, saved, licenseType, expiryDate } = await result.json();
    assert.equal(licenseType, "standard");
    assert.equal(expiryDate, null);
    assert.equal(saved, true);
    await import("../src/db/init.js?reopen");
    const entry = db.prepare("SELECT * FROM admin_license_keys").get();
    assert.ok(!entry.sealed.includes(licenseKey));
    const route = "licenses/" + entry.license_id + "/reveal";
    const proof = { password: input.password };
    assert.equal((await call(route, proof)).status, 401);
    assert.equal((await call(route, { password: randomUUID() }, user)).status, 403);
    const view = await call(route, proof, user);
    assert.match(view.headers.get("cache-control"), /no-store/);
    assert.deepEqual(await view.json(), { email, licenseKey });
    assert.equal(db.prepare("SELECT COUNT(*) n FROM admin_key_access").get().n, 1);
    const staffId = db.prepare("INSERT INTO admins(email,password_hash) SELECT ?,password_hash FROM admins LIMIT 1").run("staff@example.test").lastInsertRowid;
    const { createAdminToken } = await import("../src/middleware/auth.js");
    const staff = createAdminToken({id:staffId,email:"staff@example.test"});
    assert.equal((await call(route, proof, staff)).status, 403);
    const list = await (await call("records/licenses", { q: licenseKey }, user)).json();
    assert.equal(list.total, 1);
    assert.equal(list.rows[0].source, "manual");
    assert.ok(!JSON.stringify(list).includes(licenseKey));
    assert.ok(!("sealed" in list.rows[0]));
    assert.ok(!("license_hash" in list.rows[0]));
    assert.ok(!(await (await call("licenses", undefined, user)).text()).includes(licenseKey));
    db.prepare("UPDATE licenses SET status='blocked'").run();
    assert.equal((await call(route, proof, user)).status, 404);
    db.prepare("UPDATE licenses SET status='inactive'").run();
    entry.sealed[15] ^= 1;
    db.prepare("UPDATE admin_license_keys SET sealed=?").run(entry.sealed);
    assert.equal((await call(route, proof, user)).status, 500);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM admin_key_access").get().n, 1);
  });
  await t.test("bounded, searchable records with legacy keys and batched purchase history", async () => {
    const insert = db.prepare("INSERT INTO users(name,email,purchase_history) VALUES(?,?,?)");
    const old = db.prepare("INSERT INTO licenses(license_hash,license_hint,user_id,status) VALUES(?, 'TEST', ?, 'active')");
    const activity = db.prepare("INSERT INTO activation_attempts(email, result, reason, ip_address) VALUES(?, 'failed', 'Device', '127.0.0.1')");
    db.transaction(() => {
      for (let i = 1; i <= 3000; i++) {
        const email = `user${i}@example.test`;
        const history = JSON.stringify([{ paymentId: "pi" + i, paymentProvider: "test" }]);
        old.run("fixture" + i, insert.run("User " + i, email, history).lastInsertRowid);
        activity.run(email);
      }
      db.prepare("INSERT INTO delivery_status VALUES('test','pi3000','sent')").run();
    })();
    const page = async (resource, data={}) => (await call("records/"+resource, data, user)).json();
    const recent = await page("licenses", { status:"active", size: 1000000 });
    assert.equal(recent.rows.length, 20);
    assert.equal(recent.total, 3000);
    assert.equal(recent.rows[0].source, null);
    assert.equal((await page("licenses",{ q:"TEST", page:2 })).rows[0].email, "user2980@example.test");
    assert.equal((await page("licenses",{ q:"%" })).total, 0);
    assert.equal((await page("licenses",{ q:"USER5@" })).total, 1);
    const customers = await page("customers", {size:10});
    assert.equal(customers.rows[0].purchase_history[0].delivery, "sent");
    assert.equal(customers.rows[1].purchase_history[0].delivery, "unknown");
    assert.equal(customers.rows[0].license_count, 1);
    const attempts = await page("activity", {status:"failed", page:900});
    assert.equal(attempts.page, 150);
    assert.ok(!("ip_address" in attempts.rows[0]));
    assert.equal((await page("activity",{ status:"success" })).total,0);
  });
  await t.test("the VPS permanent default cannot accidentally issue a timed Standard key", async () => {
    assert.equal((await (await call("overview", undefined, user)).json()).standardDays, 0);
    const owner = { name: "Local example", email: "local-buyer@example.test" };
    const issue = (licenseType, expiryDays) =>
      call("manual-license", { ...owner, licenseType, expiryDays }, user);
    assert.equal((await issue("standard", 365)).status, 400);
    assert.equal((await issue("trial", 0)).status, 400);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM users WHERE email=?").get(owner.email).n, 0);
    const trial = await (await issue("trial", 7)).json();
    assert.ok(Math.abs(Date.parse(trial.expiryDate) - Date.now() - 7 * 86400000) < 10000);
    const lifetime = await (await issue("lifetime", 365)).json();
    assert.equal(lifetime.expiryDate, null);
    const standard = await (await issue("standard", 0)).json();
    assert.equal(standard.expiryDate, null);
    const records = await (await call("records/licenses", {q:owner.email}, user)).json();
    assert.equal(records.standardDays, 0);
    assert.deepEqual(records.rows.map(r=>r.expiry_date), [null, null, trial.expiryDate]);
  });
  await t.test("rehearsal preserves 100k existing keys, special statuses and device bindings", async () => {
    // Only synthetic data in this test's isolated.sqlite. Include historical
    // Standard dates and expired rows so even a 'repair' during init fails.
    db.exec(`
      WITH RECURSIVE seq(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM seq WHERE n<100000)
      INSERT INTO licenses(license_hash,license_hint,user_id,status,license_type,expiry_date)
        SELECT 'legacy-fixture-'||n, 'DEMO', 1,
          CASE n%4 WHEN 0 THEN 'expired' WHEN 1 THEN 'blocked' WHEN 2 THEN 'inactive' ELSE 'active' END,
          'standard', CASE n%4 WHEN 0 THEN '2020-01-01' WHEN 1 THEN '2022-01-01' WHEN 2 THEN '2035-01-01' END
        FROM seq;
      INSERT INTO devices(license_id,hardware_fingerprint_hash)
        SELECT id,'test-device-'||id FROM licenses WHERE license_hash LIKE 'legacy-fixture-%' AND status='active';
      UPDATE licenses SET device_id=(SELECT id FROM devices WHERE license_id=licenses.id),
        device_rebind_count=1 WHERE license_hash LIKE 'legacy-fixture-%' AND status='active';
      CREATE TEMP TRIGGER forbid_rewrite BEFORE UPDATE ON licenses BEGIN SELECT RAISE(ABORT,'license rewritten'); END;
      CREATE TEMP TRIGGER forbid_removal BEFORE DELETE ON licenses BEGIN SELECT RAISE(ABORT,'license removed'); END;
    `);
    const snapshot = join(temp, "original.sqlite");
    await db.backup(snapshot);
    db.prepare("ATTACH DATABASE ? AS old").run(snapshot);
    await import("../src/db/init.js?largeStoreRestart");
    for (const section of ["licenses", "customers", "activity"]) {
      const response = await call("records/" + section, {page:1, size:20}, user);
      assert.equal(response.status, 200);
      assert.equal((await response.json()).rows.length, 20);
    }
    verifyLicenseSnapshot(db);
    assert.equal(db.pragma("quick_check", {simple:true}), "ok");
    assert.deepEqual(db.pragma("foreign_key_check"), []);
    assert.equal(db.prepare(`SELECT COUNT(*) n FROM admin_license_keys k JOIN licenses l ON k.license_id=l.id
      WHERE l.license_hash LIKE 'legacy-fixture-%'`).get().n, 0);
    // A changed binding with identical row counts must stop the rehearsal.
    db.exec("SAVEPOINT mismatch");
    db.prepare("UPDATE devices SET hardware_fingerprint_hash='changed' WHERE id=1").run();
    assert.throws(() => verifyLicenseSnapshot(db), /Existing devices changed/);
    db.exec("ROLLBACK TO mismatch; RELEASE mismatch");
    db.exec("SAVEPOINT badExpiry");
    db.exec("DROP TRIGGER temp.forbid_rewrite");
    db.prepare("UPDATE main.licenses SET expiry_date='2030-01-01' WHERE license_hash='legacy-fixture-3'").run();
    assert.throws(() => verifyLicenseSnapshot(db), /Existing licenses changed/);
    db.exec("ROLLBACK TO badExpiry; RELEASE badExpiry");
    db.exec("DETACH DATABASE old");
  });
});

test("visitor windows, IST dates, five-year rollover and aggregate persistence", (t) => {
  let now = Date.parse("2026-12-31T18:29:40Z");
  const temp = mkdtempSync(join(tmpdir(), "kwv-traffic-"));
  const file = join(temp, "metrics.sqlite");
  const db = new Database(file);
  let tracker = createTraffic(db, () => now);
  t.after(() => {
    tracker.close();
    rmSync(temp, {recursive:true,force:true});
  });
  const a = {id:randomUUID(), event:"view", country:"IN"};
  const b = {id:randomUUID(), event:"view", country:"GB"};
  assert.equal(tracker.report("5y").since,null);
  tracker.record(a);
  tracker.record(a);
  tracker.record({...a,event:"pulse"});
  tracker.record(b);
  assert.equal(tracker.live().active,2);
  assert.equal(tracker.live().recent.length, 3);
  assert.deepEqual(tracker.report("7d").points.at(-1), {label:"2026-12-31", visits:2, views:3});
  now += 25000;
  tracker.record({...a,event:"pulse"});
  assert.equal(tracker.report("30d").points.at(-1).label,"2027-01-01");
  assert.equal(tracker.report("30d").points.at(-1).views,0);
  now += 35000;
  assert.equal(tracker.live().active,1);
  assert.deepEqual(tracker.live().recent, []);
  now += 25000;
  assert.equal(tracker.live().active,0);
  tracker.record(a);
  assert.equal(tracker.report("12m").points.at(-1).visits,0);
  now += 30*60000;
  tracker.record(a);
  for (const [range,length] of [["5y",60],["12m",12],["30d",30],["7d",7]]) {
    const report = tracker.report(range);
    assert.equal(report.points.length, length);
    assert.equal(report.points.at(-1).visits,1);
    assert.equal(report.points.at(-1).views,2);
    assert.deepEqual(report.countries, [{country:"IN",visits:2},{country:"GB",visits:1}]);
  }
  assert.deepEqual(db.pragma("table_info(traffic_totals)").map(row=>row.name),["unit","period","country","visits","views"]);
  tracker.close();
  tracker = createTraffic(new Database(file), () => now);
  assert.equal(tracker.live().active,0);
  assert.equal(tracker.report("5y").points.at(-1).views,2);
  now = Date.parse("2031-12-01T00:00:00Z");
  const report = tracker.report("5y");
  assert.equal(report.points[0].label,"2027-01");
  assert.equal(report.since,"2027-01-01");
  assert.deepEqual(report.countries,[{country:"IN",visits:1}]);
});

test("24h traffic splits IST clock hours, drops expired minutes and stays separate from daily totals", t => {
  let now = Date.parse("2026-12-31T23:15:00+05:30");
  const db = new Database(":memory:");
  const tracker = createTraffic(db, () => now);
  t.after(() => tracker.close());
  const view = (country) => tracker.record({country,id:randomUUID(),event:"view"});
  const totals = report => report.points.reduce(([v,p],r) => [v+r.visits,p+r.views],[0,0]);
  assert.deepEqual(totals(tracker.report("24h")), [0,0]);
  view("AU");
  now += 60000;
  view("IN");
  now += 43*60000;
  view("GB");
  now += 60000;
  const same = {country:"IN",id:randomUUID(),event:"view"};
  tracker.record(same);
  tracker.record(same);
  tracker.record({...same,event:"pulse"});
  assert.deepEqual(totals(tracker.report("24h")), [4,5]);
  assert.equal(tracker.report("24h").points.at(-1).label, "2027-01-01T00:00");
  now = Date.parse("2027-01-01T23:15:00+05:30");
  view("IN");
  const report = tracker.report("24h");
  assert.equal(report.start, "2026-12-31T23:16");
  assert.equal(report.points[0].until, "2027-01-01T00:00");
  assert.equal(report.points[0].visits,2);
  assert.equal(report.points[1].views,2);
  assert.equal(report.points[2].visits,0);
  assert.equal(report.points.at(-1).visits,1);
  assert.deepEqual(totals(report),[4,5]);
  assert.deepEqual(report.countries,[{country:"IN",visits:3},{country:"GB",visits:1}]);
  const version = tracker.live().version;
  now += 60000;
  assert.notEqual(tracker.live().version,version);
  assert.deepEqual(totals(tracker.report("24h")),[3,4]);
  now += 43*60000;
  assert.equal(tracker.report("24h").points.length,24);
  assert.deepEqual(totals(tracker.report("24h")),[2,3]);
  now += 60000;
  assert.deepEqual(totals(tracker.report("24h")),[1,1]);
  now += 24*3600000;
  assert.deepEqual(totals(tracker.report("24h")),[0,0]);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM traffic_totals WHERE unit IN ('hour','minute')").get().n,0);
  assert.deepEqual(totals(tracker.report("7d")),[5,6]);
});

test("deployment waits for a slow listener and rejects stale or missing admin files", async () => {
  const { waitForHealth, rehearseHttp } = await import("../ops/verify-http.mjs");
  let count = 0;
  await waitForHealth(async () => {
    if (++count < 18) throw new Error("ECONNREFUSED");
    return { storeApi: 2 };
  }, 3000, 2);
  assert.equal(count, 18);
  await assert.rejects(waitForHealth(async () => ({ storeApi: 1 }), 0), /Unexpected API/);
  const app = express();
  let stale = false;
  app.get("/api/health", (_req, res) => res.json({ storeApi: 2 }));
  await assert.rejects(rehearseHttp(app), /Admin release mismatch/);
  app.get("/admin/traffic-admin.js", (_req, res, next) => stale ? res.send("old") : next());
  app.use("/admin", express.static(join(import.meta.dirname, "../admin")));
  await rehearseHttp(app);
  stale = true;
  await assert.rejects(rehearseHttp(app), /traffic-admin\.js/);
});
