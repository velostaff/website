import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { config } from "../config.js";
import { db } from "../db/connection.js";
import { findMongoLicenseByHash } from "../db/mongoBackup.js";
import { streamLegacy } from "./remoteEditions.js";
import { isExpired } from "./license.js";

const digest = (token) => crypto.createHash("sha256").update(token).digest("hex");

export async function authorizedLicense(licenseHash, email) {
  // An explicit denial in the primary database takes precedence over the backup.
  const local = db
    .prepare(
      `
    SELECT licenses.*, users.email FROM licenses JOIN users ON users.id = licenses.user_id
    WHERE licenses.license_hash = ?
  `,
    )
    .get(licenseHash);
  const license = local || (await findMongoLicenseByHash(licenseHash));
  if (!license || (email !== undefined && license.email !== email)) return null;
  if (
    !["active", "inactive"].includes(license.status) ||
    isExpired(license.expiry_date || license.expiryDate)
  )
    return null;
  return license;
}

export function downloadUrl(licenseHash, edition, minutes) {
  const hours = config.downloadLinkExpiryHours;
  const lifetime = minutes ? minutes * 60000 : (hours > 0 ? Math.min(hours, 168) : 24) * 3600000;
  const token = crypto.randomBytes(32).toString("base64url");
  db.prepare("DELETE FROM download_tokens WHERE expires_at <= ?").run(Date.now());
  db.prepare("INSERT INTO download_tokens VALUES (?, ?, ?, ?)").run(
    digest(token),
    licenseHash,
    edition,
    Date.now() + lifetime,
  );
  return config.publicBaseUrl.replace(/\/$/, "") + "/api/download-link?token=" + token;
}

export function readDownloadToken(token) {
  if (typeof token !== "string" || !/^[\w-]{43}$/.test(token)) return null;
  return db
    .prepare("SELECT * FROM download_tokens WHERE token_hash = ? AND expires_at > ?")
    .get(digest(token), Date.now());
}

export function editionPath(edition) {
  const configured = edition === "legacy" ? config.legacyZipPath : config.extensionZipPath;
  const active = db.prepare(
    "SELECT download_path FROM extension_versions WHERE edition = ? AND is_active = 1 ORDER BY id DESC LIMIT 1"
  ).get(edition);
  // Older version rows may point at a public file. Never follow or expose that URL.
  const upload = active?.download_path;
  let file = path.resolve(configured);
  if (
    upload &&
    /^(?:\.\/)?storage\/extensions\/[\w.-]+\.zip$/i.test(upload) &&
    upload !== "./storage/extensions/keshav-with-velo.zip"
  ) {
    file = path.resolve(upload);
  } else if (edition === "legacy" && config.legacyR2) {
    return config.legacyR2;
  }
  if (!/\.zip$/i.test(file)) return null;
  try {
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.size < 4) return null;
    fs.accessSync(file, fs.constants.R_OK);
    return file;
  } catch {
    return null;
  }
}

export function sendEdition(res, edition = "current") {
  const file = editionPath(edition);
  if (!file) return res.status(503).send("Download unavailable. Please contact support.");
  const years = edition === "legacy" ? "2019-2022" : "2023-2027";
  const name = "Keshav-400X-AE-" + years + ".zip";
  if (file instanceof URL) return streamLegacy(res, file, name);
  return res.download(file, name, { cacheControl: false });
}
