import { rememberKey } from "../services/adminKeys.js";
import crypto from "node:crypto";
import express from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { config } from "../config.js";
import { db } from "../db/connection.js";
import { blockMongoLicense, isMongoBackupEnabled, mirrorPurchase } from "../db/mongoBackup.js";
import { validate } from "../middleware/validate.js";
import { customerAccessSchema } from "../schemas.js";
import { sendPurchaseEmail, mailBrand, sendWithResend, sendWithSmtp } from "../services/emailService.js";
import { createReplacementOrder, replacementPrice } from "../services/paymentService.js";
import {
  generateLicenseKey,
  hashLicenseKey,
  licenseHint,
  normalizeLicenseKey,
  isExpired,
} from "../utils/license.js";
import { downloadUrl, editionPath } from "../utils/downloadLink.js";

export const replacementRoutes = express.Router();
export const replacementAdmin = express.Router();
const minute = 60000;
const random = () => crypto.randomBytes(16).toString("hex");
const tag = (value) =>
  crypto
    .createHmac("sha256", config.licenseHashSecret)
    .update("velo-reissue:" + value)
    .digest("hex");
const encryptionKey = Buffer.from(tag("outbox-v1"), "hex");
const { amount, currency } = replacementPrice;
const problem = (message, statusCode = 409) =>
  Object.assign(new Error(message), { statusCode, publicReason: message });
const badCode = "Code invalid or expired. Check your details or request another code.";
const support = "We couldn’t verify this license. Contact support before paying.";
const challengeSchema = z
  .object({
    email: customerAccessSchema.shape.email,
    kind: z.enum(["transfer", "lost"]),
    proof: z.string().trim().min(4).max(80),
  })
  .strict()
  .refine(({ kind, proof }) =>
    kind === "lost"
      ? /^[A-Za-z0-9]{4}$/.test(proof)
      : /^[A-Z0-9]{4}(-[A-Z0-9]{4}){3}$/.test(normalizeLicenseKey(proof)),
  );
const orderSchema = z
  .object({ challenge: z.string().regex(/^[0-9a-f]{32}$/), code: z.string().regex(/^\d{6}$/) })
  .strict();

function checkReady() {
  if (!config.resend.apiKey && !(config.smtp.host && config.smtp.user && config.smtp.pass))
    throw problem("Email delivery is temporarily unavailable. Please contact support.", 503);
  if (
    !config.razorpay.keyId ||
    !config.razorpay.keySecret ||
    !editionPath("current") ||
    !editionPath("legacy")
  )
    throw problem("Replacements are temporarily unavailable. Please contact support.", 503);
}
function eligible(l) {
  return l && ["active", "inactive"].includes(l.status) && !isExpired(l.expiry_date);
}
function original(id) {
  return db
    .prepare("SELECT l.*,u.email,u.name FROM licenses l JOIN users u ON u.id=l.user_id WHERE l.id=?")
    .get(id);
}
async function sendCode(email, code, kind) {
  const action = kind === "lost" ? "replace a lost license" : "move your license to another device";
  const text =
    "Your Velo 400X verification code is " +
    code +
    ". Use it within 10 minutes to " +
    action +
    ". The replacement costs ₹69. Never share this code. If you didn’t request it, ignore this email. Your license is unchanged.";
  const message = {
    email,
    subject: "Verify your Velo 400X replacement request",
    text,
    html: `<div style="max-width:540px;margin:auto;padding:28px;font:16px/1.5 Arial,sans-serif;color:#19191d">${mailBrand}<p>${text}</p></div>`,
    cover: false,
  };
  try {
    if (await sendWithResend(message)) return;
  } catch {}
  if (!(await sendWithSmtp(message))) throw Error("Delivery unavailable");
}

replacementRoutes.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
replacementRoutes.use(
  rateLimit({
    windowMs: 10 * minute,
    limit: 35,
    standardHeaders: true,
    legacyHeaders: false,
    message: { reason: "Too many requests. Please wait 10 minutes." },
  }),
);
replacementRoutes.post("/request", validate(challengeSchema), (req, res, next) => {
  try {
    checkReady();
    const { kind, email, proof } = req.body,
      now = Date.now(),
      id = random(),
      emailTag = tag("email:" + email);
    db.prepare("DELETE FROM replacement_challenges WHERE created < ?").run(now - 60 * minute);
    const quota = db
      .prepare("SELECT COUNT(*) AS n, MAX(created) AS last FROM replacement_challenges WHERE email_tag=?")
      .get(emailTag);
    if (quota.n >= 6 || quota.last > now - minute)
      return res
        .status(429)
        .json({ reason: "Please wait before requesting another code. Up to 6 requests per hour." });
    const condition = kind === "lost" ? "l.license_hint=? COLLATE NOCASE" : "l.license_hash=?";
    const rows = db
      .prepare(
        `SELECT l.*,u.email FROM licenses l JOIN users u ON u.id=l.user_id
    WHERE u.email=? COLLATE NOCASE AND ${condition} AND l.status IN ('active','inactive')`,
      )
      .all(email, kind === "lost" ? proof.toUpperCase() : hashLicenseKey(proof))
      .filter(eligible);
    const selected = rows.length === 1 ? rows[0] : null;
    const code = crypto.randomInt(0, 1000000).toString().padStart(6, "0");
    // Identical response and DB work for an unknown address, a mismatch and a valid match.
    db.prepare(
      "INSERT INTO replacement_challenges(id,email_tag,license_id,kind,code_tag,created) VALUES (?,?,?,?,?,?)",
    ).run(id, emailTag, selected?.id ?? null, kind, tag(id + ":" + code), now);
    res.status(202).json({ challenge: id, expiresIn: 600 });
    if (selected)
      void sendCode(selected.email, code, kind).catch(() =>
        console.error("Replacement verification email unavailable"),
      );
  } catch (error) {
    next(error);
  }
});

function verifyCode({ challenge, code }) {
  const row = db
    .prepare(
      `UPDATE replacement_challenges SET attempts=attempts+1
   WHERE id=? AND consumed=0 AND attempts<5 AND created>? RETURNING *`,
    )
    .get(challenge, Date.now() - 10 * minute);
  if (
    !row ||
    !crypto.timingSafeEqual(Buffer.from(tag(challenge + ":" + code)), Buffer.from(row.code_tag)) ||
    !row.license_id
  )
    throw problem(badCode, 400);
  const l = original(row.license_id);
  if (!eligible(l) || tag("email:" + l.email.toLowerCase()) !== row.email_tag) throw problem(support);
  if (
    !db.prepare("UPDATE replacement_challenges SET consumed=1 WHERE id=? AND consumed=0").run(challenge)
      .changes
  )
    throw problem(badCode, 400);
  return { license: l, kind: row.kind };
}

replacementRoutes.post("/order", validate(orderSchema), async (req, res, next) => {
  try {
    checkReady();
    const { license, kind } = verifyCode(req.body);
    const existing = db.prepare("SELECT * FROM license_replacements WHERE original_id=?").get(license.id);
    if (existing?.payment_id)
      throw problem(
        "Payment already received. Contact support if your email has not arrived. Please don’t pay again.",
      );
    if (existing?.state === "creating" && existing.created > Date.now() - 2 * minute)
      throw problem("An order is already being prepared. Please wait.");
    let orderId = existing?.order_id;
    if (!orderId) {
      const id = random();
      db.prepare(
        `INSERT INTO license_replacements(id,original_id,kind,registered_email,amount,currency,created,state)
      VALUES(?,?,?,?,?,?,?,'creating') ON CONFLICT(original_id) DO UPDATE SET id=excluded.id,created=excluded.created,
      registered_email=excluded.registered_email,kind=excluded.kind,state='creating' WHERE order_id IS NULL`,
      ).run(id, license.id, kind, license.email, amount, currency, Date.now());
      try {
        orderId = await createReplacementOrder(id, license.email, license.name || "Customer");
        if (
          !db
            .prepare("UPDATE license_replacements SET order_id=?,state='ordered' WHERE id=?")
            .run(orderId, id).changes
        )
          throw problem("Order expired. Please try again.");
      } catch (error) {
        db.prepare("DELETE FROM license_replacements WHERE id=? AND order_id IS NULL").run(id);
        throw problem("Razorpay could not prepare this order. Please try again.", 503);
      }
    } else {
      if (existing.registered_email !== license.email) throw problem(support);
      // A cancelled checkout resumes the original unpaid order so two tabs cannot charge twice.
      db.prepare("UPDATE license_replacements SET kind=? WHERE id=? AND payment_id IS NULL").run(
        kind,
        existing.id,
      );
    }
    res.status(201).json({
      order: {
        keyId: config.razorpay.keyId,
        orderId,
        amount,
        currency,
        description: "Velo 400X · " + (kind === "lost" ? "Lost license" : "Device transfer"),
      },
    });
  } catch (error) {
    next(error);
  }
});

// Only a pending delivery needs recoverable key material. Authenticate the order ID as well as the ciphertext.
function seal(key, id) {
  const iv = crypto.randomBytes(12),
    cipher = crypto.createCipheriv("aes-256-gcm", encryptionKey, iv);
  cipher.setAAD(Buffer.from(id));
  const bytes = Buffer.concat([cipher.update(key, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), bytes]).toString("base64");
}
function unseal(row) {
  const buf = Buffer.from(row.sealed_key, "base64"),
    cipher = crypto.createDecipheriv("aes-256-gcm", encryptionKey, buf.subarray(0, 12));
  cipher.setAAD(Buffer.from(row.id));
  cipher.setAuthTag(buf.subarray(12, 28));
  return Buffer.concat([cipher.update(buf.subarray(28)), cipher.final()]).toString("utf8");
}

export async function fulfillReplacement(paymentId, payment) {
  const row = db.prepare("SELECT * FROM license_replacements WHERE order_id=?").get(payment.orderId);
  if (
    !payment.verified ||
    !row ||
    row.amount !== amount ||
    row.currency !== currency ||
    row.id !== payment.replacementId ||
    row.registered_email !== payment.buyer.email ||
    payment.amount !== row.amount ||
    payment.currency !== row.currency ||
    payment.gift ||
    payment.couponCode
  )
    throw problem("Replacement payment did not match the verified order.", 402);
  if (row.payment_id) throw problem("Payment was already used");
  const old = original(row.original_id),
    valid = eligible(old) && old.email === row.registered_email;
  let key;
  do {
    key = generateLicenseKey();
  } while (
    licenseHint(key) === old.license_hint ||
    db.prepare("SELECT 1 FROM licenses WHERE license_hash=?").get(hashLicenseKey(key))
  );
  const purchase = {
    productId: config.productId,
    paymentProvider: "razorpay",
    paymentId,
    amount,
    currency,
    reason: row.kind,
    date: new Date().toISOString(),
  };
  db.transaction(() => {
    // The callback and the capture worker may arrive on separate API workers.
    if (
      !db
        .prepare("SELECT 1 FROM license_replacements WHERE id=? AND payment_id IS NULL AND state='ordered'")
        .get(row.id)
    )
      throw problem("Payment was already used");
    db.prepare(
      `INSERT INTO purchases(user_id,product_id,payment_provider,payment_id,amount,currency,status,raw_payload)
    VALUES(?,?,'razorpay',?,?,?,'paid',?)`,
    ).run(
      old.user_id,
      config.productId,
      paymentId,
      amount,
      currency,
      JSON.stringify({ orderId: row.order_id, kind: row.kind }),
    );
    db.prepare(
      "UPDATE users SET purchase_history=json_insert(purchase_history,'$[#]',json(?)) WHERE id=?",
    ).run(JSON.stringify(purchase), old.user_id);
    db.prepare("INSERT INTO delivery_status VALUES('razorpay',?,?)").run(
      paymentId,
      valid ? "pending" : "review",
    );
    db.prepare("UPDATE license_replacements SET payment_id=?,paid=?,state=?,sealed_key=? WHERE id=?").run(
      paymentId,
      Date.now(),
      valid ? "pending" : "review",
      valid ? seal(key, row.id) : null,
      row.id,
    );
  }).immediate();
  const sent = valid && (await deliverReplacement(row.id));
  const review =
    !sent && db.prepare("SELECT state FROM license_replacements WHERE id=?").get(row.id).state === "review";
  return {
    status: "success",
    replacement: true,
    email: row.registered_email,
    emailDelivery: { sent, review },
  };
}
async function updateBackup(id) {
  if (!isMongoBackupEnabled()) return;
  const row = db.prepare("SELECT * FROM license_replacements WHERE id=? AND backup_pending=1").get(id);
  if (!row) return;
  const old = original(row.original_id);
  if (!(await blockMongoLicense(old.license_hash))) return;
  const l = original(row.replacement_id);
  const synced = await mirrorPurchase({
    user: l,
    license: {
      licenseHash: l.license_hash,
      licenseHint: l.license_hint,
      status: l.status,
      licenseType: l.license_type,
      expiryDate: l.expiry_date,
    },
    purchase: {
      productId: config.productId,
      paymentProvider: "razorpay",
      paymentId: row.payment_id,
      amount: row.amount,
      currency: row.currency,
      reason: row.kind,
      licenseHint: l.license_hint,
      date: new Date(row.paid).toISOString(),
    },
  });
  if (synced) db.prepare("UPDATE license_replacements SET backup_pending=0 WHERE id=?").run(id);
}

async function deliverReplacement(id) {
  const lease = random(),
    now = Date.now();
  const row = db
    .prepare(
      `UPDATE license_replacements SET lease=?,state='sending',attempts=attempts+1,due=?
   WHERE id=? AND state IN ('pending','sending','failed') AND due<=? AND sealed_key IS NOT NULL RETURNING *`,
    )
    .get(lease, now + 5 * minute, id, now);
  if (!row) return false;
  const old = original(row.original_id);
  function fail(state) {
    db.transaction(() => {
      if (
        !db
          .prepare("UPDATE license_replacements SET state=?,lease=NULL,due=? WHERE id=? AND lease=?")
          .run(state, Date.now() + Math.min(60, 2 ** (row.attempts - 1)) * minute, id, lease).changes
      )
        return;
      db.prepare(
        "UPDATE delivery_status SET state=? WHERE payment_provider='razorpay' AND payment_id=?",
      ).run(state, row.payment_id);
    })();
    return false;
  }
  if (!eligible(old) || old.email !== row.registered_email) return fail("review");
  try {
    const key = unseal(row),
      hash = hashLicenseKey(key);
    const delivery = await sendPurchaseEmail({
      email: row.registered_email,
      name: old.name,
      licenseKey: key,
      replacement: true,
      links: { current: downloadUrl(hash, "current"), legacy: downloadUrl(hash, "legacy") },
    });
    if (!delivery.sent) return fail("failed");
    const committed = db
      .transaction(() => {
        if (!db.prepare("SELECT 1 FROM license_replacements WHERE id=? AND lease=?").get(id, lease))
          return false;
        const current = original(old.id);
        if (!eligible(current) || current.email !== row.registered_email) return false;
        const result = db
          .prepare(
            `INSERT INTO licenses(license_hash,license_hint,user_id,status,license_type,expiry_date)
      VALUES(?,?,?,'inactive',?,?)`,
          )
          .run(hash, licenseHint(key), old.user_id, old.license_type, old.expiry_date);
        rememberKey(result.lastInsertRowid, key, "replacement");
        db.prepare("UPDATE licenses SET status='blocked',device_id=NULL WHERE id=?").run(old.id);
        db.prepare("DELETE FROM devices WHERE license_id=?").run(old.id);
        db.prepare("DELETE FROM download_tokens WHERE license_hash=?").run(old.license_hash);
        db.prepare("DELETE FROM replacement_challenges WHERE license_id=?").run(old.id);
        db.prepare(
          `UPDATE license_replacements SET replacement_id=?,state='sent',sent=?,sealed_key=NULL,
      lease=NULL,backup_pending=? WHERE id=?`,
        ).run(result.lastInsertRowid, Date.now(), +isMongoBackupEnabled(), id);
        db.prepare(
          "UPDATE delivery_status SET state='sent' WHERE payment_provider='razorpay' AND payment_id=?",
        ).run(row.payment_id);
        return true;
      })
      .immediate();
    if (!committed) return fail("review");
  } catch {
    return fail("failed");
  }
  if (isMongoBackupEnabled()) await updateBackup(id).catch(() => {});
  return true;
}
let working = false;
export async function recoverReplacements() {
  if (working) return;
  working = true;
  try {
    for (const row of db
      .prepare(
        `SELECT id FROM license_replacements WHERE due<=? AND
    (state='sending' OR state IN ('pending','failed') AND attempts<6) ORDER BY due LIMIT 5`,
      )
      .all(Date.now()))
      await deliverReplacement(row.id);
    if (isMongoBackupEnabled())
      for (const row of db
        .prepare("SELECT id FROM license_replacements WHERE backup_pending=1 LIMIT 5")
        .all())
        await updateBackup(row.id);
  } finally {
    working = false;
  }
}

replacementAdmin.get("/replacements", (req, res) => {
  const rows = db
    .prepare(
      `SELECT r.id,u.name,r.registered_email AS email,r.kind,r.payment_id,r.order_id,r.amount,r.currency,
    r.paid,r.sent,r.state,r.attempts,r.backup_pending,old.license_hint AS previous,fresh.license_hint AS replacement
    FROM license_replacements r JOIN licenses old ON old.id=r.original_id JOIN users u ON old.user_id=u.id
    LEFT JOIN licenses fresh ON r.replacement_id=fresh.id WHERE r.payment_id IS NOT NULL ORDER BY r.paid DESC`,
    )
    .all();
  res.json(rows);
});
replacementAdmin.post("/replacements/:id/retry", async (req, res, next) => {
  try {
    if (
      !db
        .prepare(
          "UPDATE license_replacements SET due=0 WHERE id=? AND state='failed' AND sealed_key IS NOT NULL",
        )
        .run(req.params.id).changes
    )
      throw problem("This delivery is not eligible for a retry.");
    if (!(await deliverReplacement(req.params.id)))
      throw problem("Delivery could not be confirmed. Check the mail provider.", 503);
    res.json({ sent: true });
  } catch (e) {
    next(e);
  }
});
replacementAdmin.use("/licenses/:id", (req, res, next) => {
  if (
    req.method !== "GET" &&
    db
      .prepare("SELECT 1 FROM license_replacements WHERE original_id=? AND state IN ('sent','sending')")
      .get(req.params.id)
  ) {
    return res.status(409).json({ error: "This license is being replaced or was already retired." });
  }
  next();
});

function handleError(error, req, res, next) {
  if (!error.publicReason) return next(error);
  return res.status(error.statusCode).json({ error: error.publicReason });
}
replacementRoutes.use(handleError);
replacementAdmin.use(handleError);
