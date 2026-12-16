import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import express from "express";

test("local preview can become a password-protected admin only once", async (t) => {
  const cwd = process.cwd(),
    temp = mkdtempSync(join(tmpdir(), "velo-admin-"));
  process.chdir(temp);
  Object.assign(process.env, {
    NODE_ENV: "test",
    DATABASE_PATH: "isolated.sqlite",
    ADMIN_EMAIL: "",
    ADMIN_PASSWORD: "",
    MONGODB_URI: "",
  });
  await import("../src/db/init.js");
  const { db } = await import("../src/db/connection.js");
  const { adminRoutes } = await import("../src/routes/adminRoutes.js");
  const app = express();
  app.use(express.json());
  app.use("/api/admin", adminRoutes);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.close();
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
});
