import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { config } from "../config.js";
import { db } from "../db/connection.js";
import { hashLicenseKey, isExpired } from "../utils/license.js";

// Derive a separate key from the stable server secret, independent of admin sessions
// and password changes. The activation hash and the extension never use this key.
const recoveryKey = hkdfSync("sha256", config.licenseHashSecret, "", "kwv/admin/license-recovery/v1", 32);
const context = (id, hash) => Buffer.from(`kwv/v1/${id}/${hash}`);

export function rememberKey(id, key, source) {
  try {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", recoveryKey, iv);
    cipher.setAAD(context(id, hashLicenseKey(key)));
    const ciphertext = Buffer.concat([cipher.update(key, "utf8"), cipher.final()]);
    const sealed = Buffer.concat([iv, cipher.getAuthTag(), ciphertext]);
    db.prepare("INSERT INTO admin_license_keys (license_id, sealed, source) VALUES (?, ?, ?)").run(id, sealed, source);
    return true;
  } catch {
    // Do not retry issuance or interrupt an already paid order if recovery storage fails.
    console.error("Admin key recovery unavailable for license ID", id);
    return false;
  }
}

export function isKeyOwner(admin) {
  if (!admin.sub) return false;
  const owner = config.useLocalPreview
    ? db.prepare("SELECT id FROM admins ORDER BY id LIMIT 1").get()
    : db.prepare("SELECT id FROM admins WHERE email=? COLLATE NOCASE").get(config.adminEmail);
  return owner?.id === admin.sub;
}

// Authenticated single-record access only. Never join the sealed value into list queries.
export function readSavedKey(id, admin) {
  if (!isKeyOwner(admin)) return null;
  const row = db.prepare(`SELECT l.license_hash, l.expiry_date, k.sealed, u.email
    FROM licenses l JOIN admin_license_keys k ON k.license_id=l.id JOIN users u ON u.id=l.user_id
    WHERE l.id=? AND l.status IN ('active','inactive')
    AND NOT EXISTS (SELECT 1 FROM license_replacements WHERE original_id=l.id AND state IN ('sent','sending'))`).get(id);
  if (!row || isExpired(row.expiry_date)) return null;
  const box = row.sealed;
  const decipher = createDecipheriv("aes-256-gcm", recoveryKey, box.subarray(0, 12));
  decipher.setAAD(context(id, row.license_hash));
  decipher.setAuthTag(box.subarray(12, 28));
  const key = Buffer.concat([decipher.update(box.subarray(28)), decipher.final()]).toString("utf8");
  if (hashLicenseKey(key) !== row.license_hash) return null;
  db.prepare("INSERT INTO admin_key_access (admin_id, license_id) VALUES (?, ?)").run(admin.sub, id);
  return { email: row.email, licenseKey: key };
}
