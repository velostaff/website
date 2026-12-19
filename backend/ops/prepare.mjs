// Run from the PM2 working directory. All new code and backups live in a private release directory.
import { execFileSync } from "node:child_process";
import { copyFileSync, readFileSync, writeFileSync, unlinkSync, existsSync } from "node:fs";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import Database from "better-sqlite3";
import dotenv from "dotenv";
import { remoteLink } from "../src/utils/remoteEditions.js";
import { rehearseHttp } from "./verify-http.mjs";
import { verifyLicenseSnapshot } from "./verify-licenses.mjs";

const release = resolve(import.meta.dirname, "..");
const file = (name) => join(release, name);
function requireCheck(ok, description) {
  if (!ok) throw Error("Preflight stopped. " + description);
}

function existingLink(kind, configured) {
  if (configured) return remoteLink(configured, kind);
  for (const src of ["src/routes/publicRoutes.js", "src/services/emailService.js"]) {
    const urls = readFileSync(src, "utf8").match(/https:\/\/[^\s"'`<>]+/g) || [];
    const matches = new Set();
    for (const value of urls) {
      try {
        const link = remoteLink(value, kind);
        matches.add(link.href);
      } catch {
        /* Ignore unrelated links in the previous API. */
      }
    }
    if (matches.size === 1) return new URL([...matches][0]);
    if (matches.size > 1) break;
  }
  throw Error(
    "Set " +
      (kind === "r2" ? "LEGACY_R2_URL" : "CURRENT_DRIVE_URL") +
      " privately in .env.store before retrying.",
  );
}

async function checkR2(url) {
  const r = await fetch(url, {
    headers: { Range: "bytes=0-3", "Accept-Encoding": "identity" },
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  }).catch(() => null);
  requireCheck(r, "Cloudflare R2 could not be reached.");
  const reader = r.body?.getReader();
  try {
    requireCheck(reader && [200, 206].includes(r.status), "R2 returned HTTP " + r.status);
    let header = Buffer.alloc(0);
    while (header.length < 4) {
      const { value, done } = await reader.read();
      if (done) break;
      header = Buffer.concat([header, value.subarray(0, 4 - header.length)]);
    }
    requireCheck(header.toString("hex") === "504b0304", "R2 did not return a ZIP.");
  } finally {
    await reader?.cancel().catch(() => {});
  }
}

async function prepare() {
  const procs = JSON.parse(
    execFileSync("pm2", ["jlist"], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }),
  );
  const processInfo = procs.filter((p) => p.name === "keshav-license-api");
  const pm = processInfo[0]?.pm2_env;
  requireCheck(
    processInfo.length === 1 &&
      pm.status === "online" &&
      pm.pm_cwd === process.cwd() &&
      pm.pm_exec_path === resolve("src/server.js"),
    "Check the PM2 process, working directory and entry point.",
  );
  const storeEnv = dotenv.config().parsed;
  dotenv.config({ path: ".env.store" });
  const e = process.env;
  for (const key of [
    "NODE_ENV",
    "DATABASE_PATH",
    "LICENSE_HASH_SECRET",
    "LICENSE_EXPIRY_DAYS",
    "JWT_SECRET",
    "PORT",
    "PUBLIC_BASE_URL",
    "ADMIN_EMAIL",
    "ADMIN_PASSWORD",
    "EXTENSION_ZIP_PATH",
    "CURRENT_DRIVE_URL",
    "LEGACY_R2_URL",
  ]) {
    const setting = pm.env?.[key] ?? pm[key];
    if (setting !== undefined)
      requireCheck(String(setting) === String(e[key] ?? ""), "PM2 and .env differ for " + key);
  }
  requireCheck(
    e.NODE_ENV === "production" &&
      e.DATABASE_PATH &&
      e.ADMIN_EMAIL &&
      /^https:\/\/api\.keshavwithvelo\.in\/?$/.test(e.PUBLIC_BASE_URL),
    "Check production settings and PUBLIC_BASE_URL.",
  );
  requireCheck(
    e.RAZORPAY_KEY_ID &&
      e.RAZORPAY_KEY_SECRET &&
      e.RAZORPAY_WEBHOOK_SECRET &&
      (e.RESEND_API_KEY || (e.SMTP_HOST && e.SMTP_USER && e.SMTP_PASS)),
    "Set up payment and delivery credentials.",
  );
  const current = e.EXTENSION_ZIP_PATH || "./storage/extensions/KESHAVWITHVELO-400x.zip";
  requireCheck(existsSync(current), "Missing the current VPS ZIP.");
  const r2 = existingLink("r2", e.LEGACY_R2_URL);
  const drive = existingLink("drive", e.CURRENT_DRIVE_URL);
  await checkR2(r2);
  console.log("Legacy R2 ZIP header verified. Current Google Drive link recognized.");
  writeFileSync(
    file(".env.store"),
    [
      "EXTENSION_ZIP_PATH=" + JSON.stringify(current),
      "LEGACY_R2_URL=" + JSON.stringify(r2.href),
      "CURRENT_DRIVE_URL=" + JSON.stringify(drive.href),
      "",
    ].join("\n"),
    { flag: "wx", mode: 0o600 },
  );

  const original = new Database(e.DATABASE_PATH, { readonly: true, fileMustExist: true });
  try {
    requireCheck(original.prepare("SELECT 1 FROM licenses LIMIT 1").get(), "Expected existing licenses.");
    await original.backup(file("before.sqlite"));
  } finally {
    original.close();
  }
  const rehearsal = file("rehearsal.sqlite");
  copyFileSync(file("before.sqlite"), rehearsal);
  e.DATABASE_PATH = rehearsal;
  const { config } = await import("../src/config.js");
  requireCheck(resolve(config.databasePath) === rehearsal, "The rehearsal database was not selected.");
  requireCheck(
    storeEnv?.LICENSE_EXPIRY_DAYS?.trim() && Number(storeEnv.LICENSE_EXPIRY_DAYS) === config.licenseExpiryDays,
    "The Standard validity setting is missing or differs from the VPS .env.",
  );
  requireCheck(
    config.currentDrive?.href === drive.href && config.legacyR2?.href === r2.href,
    "Check edition configuration.",
  );
  const previous = await import(pathToFileURL(resolve("src/utils/license.js")));
  const updated = await import("../src/utils/license.js");
  const sample = "ABCD-EFGH-JKLM-NPQR";
  requireCheck(
    previous.hashLicenseKey(sample) === updated.hashLicenseKey(sample),
    "License hashing changed.",
  );
  const { app } = await import("../src/app.js");
  const { db } = await import("../src/db/connection.js");
  const { editionPath } = await import("../src/utils/downloadLink.js");
  try {
    await rehearseHttp(app);
    console.log("API health and admin assets verified on an isolated local port.");
    requireCheck(db.pragma("quick_check", { simple: true }) === "ok", "SQLite integrity check failed.");
    db.prepare("ATTACH DATABASE ? AS old").run(file("before.sqlite"));
    for (const table of ["licenses", "users", "devices", "purchases", "admins"]) {
      const n = db.prepare("SELECT count(*) n FROM main." + table).get().n;
      requireCheck(
        n === db.prepare("SELECT count(*) n FROM old." + table).get().n,
        table + " count changed.",
      );
      if (table === "licenses") console.log(n, "licenses in the consistent backup and rehearsal.");
    }
    verifyLicenseSnapshot(db);
    requireCheck(editionPath("legacy") && editionPath("current"), "Check the private ZIP paths.");
    writeFileSync(file("port"), String(config.port), { flag: "wx" });
  } finally {
    db.close();
  }
  unlinkSync(rehearsal);
  console.log("SQLite, license hashing and both editions verified on the backup copy.");
}
prepare().catch((e) => {
  console.error(
    e.message?.startsWith("Preflight stopped.") ||
      e.message?.startsWith("Set ") ||
      e.message?.startsWith("Configure ") ||
      e.message?.startsWith("Invalid ")
      ? e.message
      : "Preflight stopped at " +
          (e.stack
            ?.split("\n")
            .find((s) => s.includes("prepare.mjs:"))
            ?.trim() || "setup") +
          " (" +
          (e.code || e.name) +
          ")",
  );
  process.exitCode = 1;
});
