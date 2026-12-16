// Run after node store.mjs --build. Test the allowlist in a fresh server process.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { checkPublicFile } from "./public-guard.mjs";
import { createPreview } from "../store.mjs";

const temp = fs.mkdtempSync(path.join(os.tmpdir(), "velo-boundary-"));
try {
  const source = path.join(temp, "sample");
  fs.writeFileSync(source, "PK\x03\x04");
  assert.throws(() => checkPublicFile("assets/poster.webp", source), /archive/);
  fs.writeFileSync(source, "JWT_SECRET=fixture_secret_test");
  assert.throws(() => checkPublicFile("page.js", source), /sensitive/);
  fs.writeFileSync(source, "sample");
  assert.throws(() => checkPublicFile("assets/tabs/hover0.webp", source), /unapproved/);
} finally {
  fs.rmSync(temp, { recursive: true });
}

const server = createPreview(4000, { useLocalhost: true });
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
try {
  const root = "http://127.0.0.1:" + server.address().port + "/";
  for (const path of ["", "index.html?from=preview"]) {
    const redirect = await fetch(root + path, { redirect: "manual" });
    assert.equal(redirect.status, 302);
    const destination = root.replace("127.0.0.1", "localhost") + path;
    assert.equal(redirect.headers.get("location"), destination);
    assert.equal((await fetch(destination, { redirect: "manual" })).status, 200);
  }
  assert.equal((await fetch(root + "admin/", { redirect: "manual" })).status, 200);
  let publicCount = 0;
  for (const name of fs.readdirSync("dist", { recursive: true })) {
    const file = path.join("dist", name);
    if (!fs.statSync(file).isFile()) continue;
    const url = name.replaceAll("\\", "/");
    assert.doesNotMatch(url, /^(extension|studio|backend)\/|\.(zip|ffx|jsx|sqlite|env|map)$/i);
    const response = await fetch(root + url);
    assert.equal(response.status, 200, url);
    assert.ok(fs.readFileSync(file).equals(Buffer.from(await response.arrayBuffer())), url);
    publicCount++;
  }
  for (const name of [
    "extension/index.html",
    "MAIN-KESHAVWITHVELO-EXTENSION/index.html",
    "backend/storage/extensions/keshav-with-velo.zip",
    "backend/src/server.js",
    "studio/preview-integrity.json",
    "studio/compose.jsx",
    ".git/config",
    ".env",
    "backend/.env",
    "store.mjs",
  ]) {
    assert.equal((await fetch(root + name)).status, 404, name);
  }
  console.log(
    publicCount,
    "public files matched. Private sources blocked. Proxy and secret checks passed.",
  );
} finally {
  server.close();
}
