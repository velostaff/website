import { rememberKey } from "../services/adminKeys.js";
import crypto from "node:crypto";
import express from "express";
import { db } from "../db/connection.js";
import {
  activateMongoLicense,
  getMongoSiteSetting,
  logMongoActivationAttempt,
  mirrorPurchase,
  mongoPurchaseExists,
  verifyMongoLicense,
} from "../db/mongoBackup.js";
import { config } from "../config.js";
import { validate } from "../middleware/validate.js";
import {
  activateSchema,
  customerAccessSchema,
  customerDownloadSchema,
  downloadSchema,
  purchaseSchema,
  quoteSchema,
  razorpayOrderSchema,
  verifyLicenseSchema,
} from "../schemas.js";
import { sendPurchaseEmail } from "../services/emailService.js";
import {
  fetchCapturedOrder,
  calculateCheckout,
  createRazorpayOrder,
  getCheckoutPlans,
  verifyPayment,
} from "../services/paymentService.js";
import {
  authorizedLicense,
  downloadUrl,
  readDownloadToken,
  sendEdition,
  editionPath,
} from "../utils/downloadLink.js";
import {
  expiryDate,
  generateLicenseKey,
  hashFingerprint,
  hashLicenseKey,
  isExpired,
  licenseHint,
  normalizeLicenseKey,
} from "../utils/license.js";

import { replacementRoutes, fulfillReplacement } from "./replacements.js";

export const publicRoutes = express.Router();
publicRoutes.use("/replacements", replacementRoutes);

function clientIp(req) {
  return req.headers["x-forwarded-for"]?.split(",")[0]?.trim() || req.socket.remoteAddress || "unknown";
}

function logAttempt(req, { email, licenseKey, deviceHash, result, reason }) {
  db.prepare(
    `
    INSERT INTO activation_attempts (email, license_hint, device_fingerprint_hash, ip_address, user_agent, result, reason)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `,
  ).run(
    email || null,
    licenseKey ? licenseHint(licenseKey) : null,
    deviceHash || null,
    clientIp(req),
    req.headers["user-agent"] || "",
    result,
    reason || null,
  );
  logMongoActivationAttempt({
    email: email || null,
    licenseHint: licenseKey ? licenseHint(licenseKey) : null,
    deviceHash: deviceHash || null,
    ipAddress: clientIp(req),
    userAgent: req.headers["user-agent"] || "",
    result,
    reason: reason || null,
  });
}

function getActiveVersion(edition) {
  return (
    db
      .prepare(
        "SELECT * FROM extension_versions WHERE edition = ? AND is_active = 1 ORDER BY id DESC LIMIT 1",
      )
      .get(edition) || {
      version: "1.0.0",
      download_path: config.extensionZipPath,
      notes: "Initial extension ZIP",
    }
  );
}

function compareVersions(left, right) {
  const leftParts = String(left || "0")
    .split(".")
    .map((part) => Number.parseInt(part, 10) || 0);
  const rightParts = String(right || "0")
    .split(".")
    .map((part) => Number.parseInt(part, 10) || 0);
  const length = Math.max(leftParts.length, rightParts.length);
  for (let index = 0; index < length; index += 1) {
    const diff = (leftParts[index] || 0) - (rightParts[index] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function failedAttemptCount(req, email) {
  return db
    .prepare(
      `
    SELECT COUNT(*) AS count
    FROM activation_attempts
    WHERE email = ?
      AND ip_address = ?
      AND result = 'failed'
      AND created_at >= datetime('now', '-1 hour')
  `,
    )
    .get(email, clientIp(req)).count;
}

function clearFailedAttempts(req, email) {
  db.prepare(
    `
    DELETE FROM activation_attempts
    WHERE email = ?
      AND ip_address = ?
      AND result = 'failed'
  `,
  ).run(email, clientIp(req));
}

function repairPermanentLicenseIfNeeded(license) {
  if (!license || license.status === "blocked") return license;
  if (license.license_type !== "standard" || Number(config.licenseExpiryDays) > 0) return license;
  if (!license.expiry_date && license.status !== "expired") return license;

  const nextStatus = license.device_id ? "active" : "inactive";
  db.prepare(
    `
    UPDATE licenses
    SET status = ?,
        expiry_date = NULL
    WHERE id = ?
  `,
  ).run(nextStatus, license.id);

  return {
    ...license,
    status: nextStatus,
    expiry_date: null,
  };
}

function isMasterLicense({ email, licenseKey }) {
  return Boolean(
    config.masterLicense.email &&
    config.masterLicense.key &&
    String(email || "")
      .trim()
      .toLowerCase() === config.masterLicense.email &&
    normalizeLicenseKey(licenseKey) === config.masterLicense.key,
  );
}

function isMasterLicenseKey(licenseKey) {
  return Boolean(config.masterLicense.key && normalizeLicenseKey(licenseKey) === config.masterLicense.key);
}

function createLicenseForUser(userId, licenseType, expiryDays = config.licenseExpiryDays) {
  for (let i = 0; i < 8; i += 1) {
    const key = generateLicenseKey();
    const hash = hashLicenseKey(key);

    try {
      const inserted = db.prepare(
        `
        INSERT INTO licenses (license_hash, license_hint, user_id, status, expiry_date, license_type)
        VALUES (?, ?, ?, 'inactive', ?, ?)
      `,
      ).run(
        hash,
        licenseHint(key),
        userId,
        expiryDate(licenseType === "lifetime" ? 0 : expiryDays),
        licenseType,
      );

      rememberKey(inserted.lastInsertRowid, key, "purchase");
      return key;
    } catch (error) {
      if (!String(error.message).includes("UNIQUE")) throw error;
    }
  }

  throw new Error("Could not generate a unique license key");
}

function upsertUser({ name, email }) {
  const existing = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
  if (existing) return existing;

  const result = db.prepare("INSERT INTO users (name, email) VALUES (?, ?)").run(name, email);
  return db.prepare("SELECT * FROM users WHERE id = ?").get(result.lastInsertRowid);
}

function appendPurchaseHistory(userId, purchase) {
  const user = db.prepare("SELECT purchase_history FROM users WHERE id = ?").get(userId);
  const history = JSON.parse(user.purchase_history || "[]");
  history.push(purchase);
  db.prepare("UPDATE users SET purchase_history = ? WHERE id = ?").run(JSON.stringify(history), userId);
}

function isDuplicatePaymentError(error) {
  const message = String(error?.message || "");
  return error?.code === "SQLITE_CONSTRAINT_UNIQUE" && message.includes("purchases.payment_provider");
}

function customerFromLicense(license) {
  return {
    email: license.email,
    product: "Keshav With Velo",
    licenseHint: license.license_hint || license.licenseHint,
    licenseStatus: license.status === "inactive" ? "Verified" : license.status,
    licenseType: license.license_type || license.licenseType || "standard",
    expiryDate: license.expiry_date || license.expiryDate || null,
  };
}

publicRoutes.use((req, res, next) => {
  res.set({ "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" });
  next();
});

publicRoutes.get("/health", (req, res) => {
  db.prepare("SELECT 1 FROM licenses LIMIT 1").get();
  res.json({ status: "ok", service: "licensing", storeApi: 2, time: new Date().toISOString() });
});

publicRoutes.get("/site-settings/tutorial", async (req, res) => {
  const row = db
    .prepare("SELECT value, updated_at FROM site_settings WHERE key = ?")
    .get("tutorial_youtube_url");
  const mongoSetting = await getMongoSiteSetting("tutorial_youtube_url");
  res.json({
    youtubeUrl: row?.value || mongoSetting?.value || "",
    updatedAt: row?.updated_at || mongoSetting?.updatedAt || null,
  });
});

publicRoutes.get("/site-settings/offer-banner", async (req, res) => {
  const text = db
    .prepare("SELECT value, updated_at FROM site_settings WHERE key = ?")
    .get("offer_banner_text");
  const active = db.prepare("SELECT value FROM site_settings WHERE key = ?").get("offer_banner_active");
  const mongoText = await getMongoSiteSetting("offer_banner_text");
  const mongoActive = await getMongoSiteSetting("offer_banner_active");
  res.json({
    text: text?.value || mongoText?.value || "",
    isActive: active ? active.value === "1" : mongoActive ? mongoActive.value === "1" : true,
    updatedAt: text?.updated_at || mongoText?.updatedAt || null,
  });
});

publicRoutes.get("/site-settings/maintenance", async (req, res) => {
  const active = db
    .prepare("SELECT value, updated_at FROM site_settings WHERE key = ?")
    .get("maintenance_active");
  const message = db
    .prepare("SELECT value, updated_at FROM site_settings WHERE key = ?")
    .get("maintenance_message");
  const mongoActive = await getMongoSiteSetting("maintenance_active");
  const mongoMessage = await getMongoSiteSetting("maintenance_message");
  res.json({
    isActive: active ? active.value === "1" : mongoActive ? mongoActive.value === "1" : false,
    message: message?.value || mongoMessage?.value || "",
    updatedAt:
      active?.updated_at ||
      message?.updated_at ||
      mongoActive?.updatedAt ||
      mongoMessage?.updatedAt ||
      null,
  });
});

publicRoutes.get("/site-settings/promo-timer", async (req, res) => {
  const active = db
    .prepare("SELECT value, updated_at FROM site_settings WHERE key = ?")
    .get("promo_timer_active");
  const endsAt = db
    .prepare("SELECT value, updated_at FROM site_settings WHERE key = ?")
    .get("promo_timer_ends_at");
  const badge = db
    .prepare("SELECT value, updated_at FROM site_settings WHERE key = ?")
    .get("promo_timer_badge");
  const mongoActive = await getMongoSiteSetting("promo_timer_active");
  const mongoEndsAt = await getMongoSiteSetting("promo_timer_ends_at");
  const mongoBadge = await getMongoSiteSetting("promo_timer_badge");

  res.json({
    isActive: active ? active.value === "1" : mongoActive ? mongoActive.value === "1" : true,
    endsAt: endsAt?.value || mongoEndsAt?.value || "",
    badge: badge?.value || mongoBadge?.value || "40H Promo Active",
    updatedAt:
      active?.updated_at ||
      endsAt?.updated_at ||
      badge?.updated_at ||
      mongoActive?.updatedAt ||
      mongoEndsAt?.updatedAt ||
      mongoBadge?.updatedAt ||
      null,
  });
});

publicRoutes.get("/site-settings/checkout-coupons", async (req, res) => {
  const enabled = db
    .prepare("SELECT value, updated_at FROM site_settings WHERE key = ?")
    .get("checkout_coupons_enabled");
  const mongoEnabled = await getMongoSiteSetting("checkout_coupons_enabled");

  res.json({
    isEnabled: enabled ? enabled.value === "1" : mongoEnabled ? mongoEnabled.value === "1" : true,
    updatedAt: enabled?.updated_at || mongoEnabled?.updatedAt || null,
  });
});

publicRoutes.get("/pricing", (req, res) => {
  res.json({ plans: getCheckoutPlans().filter((plan) => plan.isActive) });
});

publicRoutes.post("/checkout/quote", validate(quoteSchema), (req, res) => {
  if (req.body.productId !== config.productId) return res.status(400).json({ reason: "Unknown product" });
  const details = calculateCheckout(req.body);
  if (req.body.couponCode && !details.discount) {
    return res.status(400).json({ reason: "This code is invalid, expired or unavailable in this region." });
  }
  const { amount, currency, originalAmount } = details;
  res.json({ amount, currency, originalAmount });
});

publicRoutes.post("/razorpay/order", validate(razorpayOrderSchema), async (req, res, next) => {
  try {
    const body = req.body;
    if (body.productId !== config.productId) {
      return res.status(400).json({ status: "failed", reason: "Unknown product" });
    }

    if (!editionPath("legacy") || !editionPath("current")) {
      return res.status(503).json({ reason: "Downloads are temporarily unavailable. Please try later." });
    }
    if (!config.resend.apiKey && !(config.smtp.host && config.smtp.user && config.smtp.pass)) {
      return res
        .status(503)
        .json({ reason: "License delivery is temporarily unavailable. Please try later." });
    }
    const order = await createRazorpayOrder(body);

    return res.status(201).json({
      status: "success",
      order,
    });
  } catch (error) {
    return next(error);
  }
});

publicRoutes.post("/purchase", validate(purchaseSchema), async (req, res, next) => {
  try {
    const body = req.body;
    if (body.productId !== config.productId) {
      return res.status(400).json({ status: "failed", reason: "Unknown product" });
    }

    const existingPurchase = db
      .prepare(
        `
      SELECT id FROM purchases WHERE payment_provider = ? AND payment_id = ?
    `,
      )
      .get(body.paymentProvider, body.paymentId);

    if (existingPurchase) {
      return res.status(409).json({ status: "failed", reason: "Payment was already used" });
    }

    const existingMongoPurchase = await mongoPurchaseExists(body.paymentProvider, body.paymentId);
    if (existingMongoPurchase) {
      return res.status(409).json({ status: "failed", reason: "Payment was already used" });
    }

    const payment = await verifyPayment(body);
    if (!payment.verified) {
      return res
        .status(402)
        .json({ status: "failed", reason: payment.reason || "Payment verification failed" });
    }

    return res.status(201).json(await issuePurchase(body, payment));
  } catch (error) {
    if (isDuplicatePaymentError(error)) {
      return res.status(409).json({ status: "failed", reason: "Payment was already used" });
    }
    return next(error);
  }
});

async function handleActivate(req, res) {
  const { licenseKey, deviceFingerprint } = req.body;
  const email = String(req.body.email || "")
    .trim()
    .toLowerCase();
  const normalizedKey = normalizeLicenseKey(licenseKey);
  const licenseHash = hashLicenseKey(normalizedKey);
  const deviceHash = hashFingerprint(deviceFingerprint);

  if (isMasterLicense({ email, licenseKey: normalizedKey })) {
    logAttempt(req, {
      email,
      licenseKey: normalizedKey,
      deviceHash,
      result: "success",
      reason: "Master license activated",
    });
    return res.json({ status: "success", message: "Master license activated" });
  }

  let license = db
    .prepare(
      `
    SELECT licenses.*, users.email
    FROM licenses
    JOIN users ON users.id = licenses.user_id
    WHERE licenses.license_hash = ?
  `,
    )
    .get(licenseHash);

  if (
    !license ||
    String(license.email || "")
      .trim()
      .toLowerCase() !== email
  ) {
    const mongoActivation = license ? null : await activateMongoLicense({ licenseHash, email, deviceHash });
    if (mongoActivation?.status === "success") {
      clearFailedAttempts(req, email);
      logAttempt(req, {
        email,
        licenseKey: normalizedKey,
        deviceHash,
        result: "success",
        reason: "Activated from Mongo backup",
      });
      return res.json({ status: "success", message: "License activated" });
    }
    if (mongoActivation?.status === "blocked") {
      logAttempt(req, {
        email,
        licenseKey: normalizedKey,
        deviceHash,
        result: "failed",
        reason: "License blocked in Mongo backup",
      });
      return res.status(403).json({ status: "blocked", reason: "License is blocked" });
    }
    if (mongoActivation?.status === "expired") {
      logAttempt(req, {
        email,
        licenseKey: normalizedKey,
        deviceHash,
        result: "failed",
        reason: "License expired in Mongo backup",
      });
      return res.status(403).json({ status: "expired", reason: "License is expired" });
    }
    if (mongoActivation?.status === "device_mismatch") {
      logAttempt(req, {
        email,
        licenseKey: normalizedKey,
        deviceHash,
        result: "failed",
        reason: "Mongo backup license already activated on another device",
      });
      return res
        .status(409)
        .json({ status: "failed", reason: "License already activated on another device" });
    }

    if (failedAttemptCount(req, email) >= config.maxFailedActivationsPerHour) {
      logAttempt(req, {
        email,
        licenseKey: normalizedKey,
        deviceHash,
        result: "failed",
        reason: "Too many failed attempts",
      });
      return res
        .status(429)
        .json({ status: "failed", reason: "Too many failed activation attempts. Try again later." });
    }

    logAttempt(req, {
      email,
      licenseKey: normalizedKey,
      deviceHash,
      result: "failed",
      reason: "Invalid email or license",
    });
    return res.status(404).json({ status: "failed", reason: "Invalid email or license key" });
  }

  if (license.status === "blocked") {
    logAttempt(req, {
      email,
      licenseKey: normalizedKey,
      deviceHash,
      result: "failed",
      reason: "License blocked",
    });
    return res.status(403).json({ status: "blocked", reason: "License is blocked" });
  }

  license = repairPermanentLicenseIfNeeded(license);

  if (isExpired(license.expiry_date)) {
    db.prepare("UPDATE licenses SET status = 'expired' WHERE id = ?").run(license.id);
    logAttempt(req, {
      email,
      licenseKey: normalizedKey,
      deviceHash,
      result: "failed",
      reason: "License expired",
    });
    return res.status(403).json({ status: "expired", reason: "License is expired" });
  }

  if (license.device_id) {
    const device = db.prepare("SELECT * FROM devices WHERE id = ?").get(license.device_id);
    if (device?.hardware_fingerprint_hash !== deviceHash) {
      logAttempt(req, {
        email,
        licenseKey: normalizedKey,
        deviceHash,
        result: "failed",
        reason: "License already activated on another device",
      });
      return res.status(409).json({
        status: "failed",
        reason: "License already activated on another device",
      });
    }

    db.prepare("UPDATE devices SET last_activity = CURRENT_TIMESTAMP WHERE id = ?").run(device.id);
    db.prepare("UPDATE licenses SET last_verification = CURRENT_TIMESTAMP WHERE id = ?").run(license.id);
    clearFailedAttempts(req, email);
    logAttempt(req, {
      email,
      licenseKey: normalizedKey,
      deviceHash,
      result: "success",
      reason: "Already active on this device",
    });
    return res.json({ status: "success", message: "License already active on this device" });
  }

  const tx = db.transaction(() => {
    // Another API worker may have claimed or retired the license while this request waited.
    const current = db.prepare("SELECT * FROM licenses WHERE id = ?").get(license.id);
    if (
      !current ||
      current.device_id ||
      !["active", "inactive"].includes(current.status) ||
      isExpired(current.expiry_date)
    )
      return false;
    const deviceResult = db
      .prepare(
        `
      INSERT INTO devices (license_id, hardware_fingerprint_hash)
      VALUES (?, ?)
    `,
      )
      .run(license.id, deviceHash);

    db.prepare(
      `
      UPDATE licenses
      SET status = 'active',
          activation_date = CURRENT_TIMESTAMP,
          device_id = ?,
          last_verification = CURRENT_TIMESTAMP
      WHERE id = ?
    `,
    ).run(deviceResult.lastInsertRowid, license.id);
    return true;
  });

  if (!tx.immediate())
    return res
      .status(409)
      .json({ status: "failed", reason: "License changed. Check your current key and device." });
  await activateMongoLicense({ licenseHash, email, deviceHash });
  clearFailedAttempts(req, email);
  logAttempt(req, { email, licenseKey: normalizedKey, deviceHash, result: "success", reason: "Activated" });
  return res.json({ status: "success", message: "License activated" });
}

publicRoutes.post("/activate", validate(activateSchema), handleActivate);
publicRoutes.post("/licenses/activate", validate(activateSchema), handleActivate);

async function handleVerifyLicense(req, res) {
  if (isMasterLicenseKey(req.body.licenseKey)) {
    return res.json({
      status: "valid",
      licenseType: "master",
      expiryDate: null,
    });
  }

  const licenseHash = hashLicenseKey(req.body.licenseKey);
  const deviceHash = hashFingerprint(req.body.deviceFingerprint);

  let license = db.prepare("SELECT * FROM licenses WHERE license_hash = ?").get(licenseHash);
  if (!license) {
    const mongoResult = await verifyMongoLicense({ licenseHash, deviceHash });
    if (!mongoResult) return res.status(404).json({ status: "invalid" });
    if (mongoResult.status === "valid") return res.json(mongoResult);
    if (mongoResult.status === "blocked") return res.status(403).json({ status: "blocked" });
    if (mongoResult.status === "expired") return res.status(403).json({ status: "expired" });
    return res.status(403).json(mongoResult);
  }
  if (license.status === "blocked") return res.status(403).json({ status: "blocked" });
  license = repairPermanentLicenseIfNeeded(license);
  if (isExpired(license.expiry_date) || license.status === "expired") {
    db.prepare("UPDATE licenses SET status = 'expired' WHERE id = ?").run(license.id);
    return res.status(403).json({ status: "expired" });
  }

  if (!license.device_id)
    return res.status(403).json({ status: "invalid", reason: "License is not activated" });

  const device = db.prepare("SELECT * FROM devices WHERE id = ?").get(license.device_id);
  if (!device || device.hardware_fingerprint_hash !== deviceHash) {
    return res.status(403).json({ status: "invalid", reason: "Device mismatch" });
  }

  db.prepare("UPDATE devices SET last_activity = CURRENT_TIMESTAMP WHERE id = ?").run(device.id);
  db.prepare("UPDATE licenses SET last_verification = CURRENT_TIMESTAMP WHERE id = ?").run(license.id);
  await verifyMongoLicense({ licenseHash, deviceHash });

  return res.json({
    status: "valid",
    licenseType: license.license_type,
    expiryDate: license.expiry_date,
  });
}

publicRoutes.post("/verify-license", validate(verifyLicenseSchema), handleVerifyLicense);
publicRoutes.post("/licenses/verify", validate(verifyLicenseSchema), handleVerifyLicense);

async function requireLicense(req, res, next) {
  try {
    req.licenseHash = hashLicenseKey(req.body.licenseKey);
    req.license = await authorizedLicense(req.licenseHash, req.body.email);
    if (!req.license)
      return res.status(403).json({ reason: "Check your email and full license key, or contact support." });
    next();
  } catch (error) {
    next(error);
  }
}

publicRoutes.post("/customer-login", validate(customerAccessSchema), requireLicense, (req, res) => {
  res.json({ status: "success", customer: customerFromLicense(req.license), driveAvailable: Boolean(config.currentDrive) });
});

publicRoutes.post(
  ["/customer-download", "/customer-download/:edition"],
  validate(customerDownloadSchema),
  requireLicense,
  (req, res) => {
    const edition = req.params.edition || req.body.edition || "current";
    if (edition === "drive" && config.currentDrive) return res.json({ driveUrl: config.currentDrive.href });
    if (!["legacy", "current"].includes(edition)) return res.sendStatus(404);
    if (!editionPath(edition))
      return res.status(503).json({ reason: "Download unavailable. Please contact support." });
    res.json({ downloadUrl: downloadUrl(req.licenseHash, edition, 5) });
  },
);

publicRoutes.post("/check-update", async (req, res, next) => {
  const currentVersion = String(req.body.currentVersion || "0.0.0").trim();
  const normalizedKey = normalizeLicenseKey(req.body.licenseKey);
  if (!normalizedKey)
    return res.status(400).json({ updateAvailable: false, error: "License key is required." });

  const licenseHash = hashLicenseKey(normalizedKey);
  let license;
  try {
    license = await authorizedLicense(licenseHash);
  } catch (error) {
    return next(error);
  }
  if (!license)
    return res.status(403).json({ updateAvailable: false, error: "Invalid or unavailable license." });

  const edition = req.body.edition === "legacy" ? "legacy" : "current";
  const activeVersion = getActiveVersion(edition);
  const updateAvailable =
    !!editionPath(edition) && compareVersions(activeVersion.version, currentVersion) > 0;
  res.json({
    updateAvailable,
    version: activeVersion.version,
    currentVersion,
    notes: activeVersion.notes || "",
    downloadUrl: updateAvailable ? downloadUrl(licenseHash, edition, 15) : null,
  });
});

publicRoutes.post(
  "/download",
  validate(downloadSchema),
  (req, res, next) => {
    if (isMasterLicense(req.body)) return sendEdition(res);
    return requireLicense(req, res, next);
  },
  (req, res) => sendEdition(res),
);

publicRoutes.get("/download-link", async (req, res, next) => {
  try {
    const token = readDownloadToken(req.query.token);
    if (!token || !(await authorizedLicense(token.license_hash))) {
      return res.status(403).send("Link expired or unavailable. Sign in to the store for a new download.");
    }
    return sendEdition(res, token.edition);
  } catch (error) {
    next(error);
  }
});

async function issuePurchase(body, payment) {
  if (
    body.paymentProvider === "razorpay" &&
    (payment.replacementId ||
      db.prepare("SELECT 1 FROM license_replacements WHERE order_id=?").get(payment.orderId))
  ) {
    return fulfillReplacement(body.paymentId, payment);
  }
  // The verified order, never a callback override, determines where the license goes.
  const buyerEmail = payment.buyer?.email || body.email;
  const buyerName = payment.buyer?.name || body.name || "Customer";
  const owner = payment.gift || { name: buyerName, email: buyerEmail };
  const licenseType = payment.licenseType || "standard";
  const couponCode = payment.couponCode || "";

  if (!buyerEmail) throw Object.assign(new Error("The order has no delivery email."), { statusCode: 400 });

  const tx = db.transaction(() => {
    const user = upsertUser(owner);
    const key = createLicenseForUser(user.id, licenseType);

    const purchase = {
      productId: body.productId,
      paymentProvider: body.paymentProvider,
      paymentId: body.paymentId,
      amount: payment.amount,
      currency: payment.currency,
      couponCode,
      ...(payment.gift ? { giftFrom: buyerEmail } : {}),
      date: new Date().toISOString(),
    };

    db.prepare(
      `
        INSERT INTO purchases (user_id, product_id, payment_provider, payment_id, amount, currency, status, raw_payload)
        VALUES (?, ?, ?, ?, ?, ?, 'paid', ?)
      `,
    ).run(
      user.id,
      body.productId,
      body.paymentProvider,
      body.paymentId,
      payment.amount || null,
      payment.currency || null,
      JSON.stringify(payment.raw || {}),
    );

    db.prepare("INSERT INTO delivery_status VALUES (?,?, 'pending')").run(
      body.paymentProvider,
      body.paymentId,
    );
    appendPurchaseHistory(user.id, purchase);
    if (couponCode) {
      db.prepare(
        "UPDATE coupons SET redeemed_count = redeemed_count + 1, updated_at = CURRENT_TIMESTAMP WHERE code = ?",
      ).run(couponCode);
    }
    return { user, key, purchase };
  });

  const { user, key, purchase } = tx();
  const licenseHash = hashLicenseKey(key);
  const licenseRow = db.prepare("SELECT * FROM licenses WHERE license_hash = ?").get(licenseHash);
  await mirrorPurchase({
    user,
    license: {
      licenseHash,
      licenseHint: licenseHint(key),
      status: licenseRow?.status || "inactive",
      licenseType: licenseRow?.license_type || licenseType,
      expiryDate: licenseRow?.expiry_date || null,
    },
    purchase: {
      ...purchase,
      licenseHint: licenseHint(key),
    },
  });

  let sent = false;
  try {
    const delivery = await sendPurchaseEmail({
      name: owner.name,
      email: user.email,
      licenseKey: key,
      links: { current: downloadUrl(licenseHash, "current"), legacy: downloadUrl(licenseHash, "legacy") },
      gift: payment.gift ? { from: buyerName, message: payment.gift.message } : null,
    });
    sent = delivery.sent;
  } catch (emailError) {
    console.error("[purchase email failed]", emailError.message);
  }

  db.prepare("UPDATE delivery_status SET state=? WHERE payment_provider=? AND payment_id=?").run(
    sent ? "sent" : "failed",
    body.paymentProvider,
    body.paymentId,
  );
  return {
    status: "success",
    email: user.email,
    gift: Boolean(payment.gift),
    emailDelivery: { sent },
  };
}

// Accept signed raw payloads before the JSON parser. The checkout callback has first chance to fulfil.
export function captureWebhook(req, res) {
  const secret = config.razorpay.webhookSecret;
  if (!secret) return res.sendStatus(503);
  const signature = req.get("X-Razorpay-Signature") || "";
  if (!Buffer.isBuffer(req.body) || !/^[a-f0-9]{64}$/.test(signature)) return res.sendStatus(400);
  const mac = crypto.createHmac("sha256", secret).update(req.body).digest();
  if (!crypto.timingSafeEqual(mac, Buffer.from(signature, "hex"))) return res.sendStatus(401);
  let event;
  try {
    event = JSON.parse(req.body.toString("utf8"));
  } catch {
    return res.sendStatus(400);
  }
  const entity = event?.payload?.payment?.entity;
  if (event?.event !== "payment.captured" || !entity?.order_id) return res.sendStatus(204);
  if (!/^pay_[a-zA-Z0-9]+$/.test(entity.id) || !/^order_[a-zA-Z0-9]+$/.test(entity.order_id))
    return res.sendStatus(400);
  db.prepare("INSERT OR IGNORE INTO pending_captures(payment_id,order_id,due) VALUES (?,?,?)").run(
    entity.id,
    entity.order_id,
    Date.now() + 30000,
  );
  res.sendStatus(202);
}
export async function recoverCaptures() {
  const rows = db
    .prepare("SELECT * FROM pending_captures WHERE due<=? AND attempts<10 ORDER BY due LIMIT 5")
    .all(Date.now());
  for (const { payment_id: paymentId, order_id: orderId, attempts } of rows) {
    const claim = db
      .prepare("UPDATE pending_captures SET due=?,attempts=attempts+1 WHERE payment_id=? AND attempts=?")
      .run(Date.now() + Math.min(3600000, 60000 * 2 ** attempts), paymentId, attempts);
    if (!claim.changes) continue;
    try {
      const purchased = db
        .prepare("SELECT 1 FROM purchases WHERE payment_provider='razorpay' AND payment_id=?")
        .get(paymentId);
      if (!purchased && !(await mongoPurchaseExists("razorpay", paymentId))) {
        const verified = await fetchCapturedOrder(paymentId, orderId);
        if (!verified.verified) continue;
        await issuePurchase(
          { productId: config.productId, paymentProvider: "razorpay", paymentId },
          verified,
        );
      }
    } catch (error) {
      if (!isDuplicatePaymentError(error)) {
        console.error("Payment reconciliation pending", paymentId);
        continue;
      }
    }
    db.prepare("DELETE FROM pending_captures WHERE payment_id=?").run(paymentId);
  }
}
