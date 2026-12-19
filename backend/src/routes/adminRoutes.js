import rateLimit from "express-rate-limit";
import { isKeyOwner, readSavedKey, rememberKey } from "../services/adminKeys.js";
import { trafficReport } from "../services/traffic.js";
import { adminRecords } from "../services/adminRecords.js";
import fs from "fs";
import { editionPath } from "../utils/downloadLink.js";
import { randomUUID } from "node:crypto";
import { replacementAdmin } from "./replacements.js";
import { manageCommunity, queueLaunch, mailReady, releaseMessage } from "./community.js";
import path from "path";
import bcrypt from "bcryptjs";
import express from "express";
import { config } from "../config.js";
import { db } from "../db/connection.js";
import {
  blockMongoLicense,
  deleteMongoCoupon,
  getMongoCoupons,
  getMongoProductPlans,
  getMongoSiteSetting,
  mirrorCoupon,
  mirrorProductPlan,
  mirrorSiteSetting,
} from "../db/mongoBackup.js";
import { validate } from "../middleware/validate.js";
import { createAdminToken, requireAdmin } from "../middleware/auth.js";
import {
  adminLoginSchema,
  localSetupSchema,
  checkoutCouponsSchema,
  couponSchema,
  maintenanceSchema,
  manualLicenseSchema,
  offerBannerSchema,
  planSchema,
  promoTimerSchema,
  tutorialVideoSchema,
  versionSchema,
} from "../schemas.js";
import { expiryDate, generateLicenseKey, hashLicenseKey, licenseHint } from "../utils/license.js";

export const adminRoutes = express.Router();

function safeVersionName(value) {
  return String(value || "")
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

function activeFlag(value) {
  return (
    String(value || "")
      .trim()
      .toLowerCase() === "true"
  );
}

function isLocalSocket(req) {
  const address = String(req.socket?.remoteAddress || "");
  return ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(address);
}

const maxZipUploadBytes = Number(process.env.MAX_EXTENSION_UPLOAD_BYTES || 6 * 1024 ** 3);

function siteSettingResponse(row, mongoSetting) {
  const value = row?.value || mongoSetting?.value || "";
  return {
    value,
    updatedAt: row?.updated_at || mongoSetting?.updatedAt || null,
  };
}

function mapPlanRow(row, index = 0) {
  return {
    key: row.plan_key,
    title: row.title,
    amount: row.amount,
    currency: row.currency,
    licenseType: row.license_type,
    description: row.description,
    isActive: Boolean(row.is_active),
    updatedAt: row.updated_at,
    rowOrder: index,
  };
}

function mapCouponRow(row) {
  return {
    code: row.code,
    discountType: row.discount_type,
    discountValue: row.discount_value,
    currency: row.currency || "",
    maxRedemptions: row.max_redemptions,
    redeemedCount: row.redeemed_count,
    expiresAt: row.expires_at,
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function saveSiteSettingLocal(key, value) {
  db.prepare(
    `
    INSERT INTO site_settings (key, value, updated_at)
    VALUES (?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(key) DO UPDATE SET
      value = excluded.value,
      updated_at = CURRENT_TIMESTAMP
  `,
  ).run(key, value || "");
}

function hydratePlanLocal(plan) {
  const amount = plan.amount;
  db.prepare(
    `
    INSERT INTO product_plans (plan_key, title, amount, currency, license_type, description, is_active, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(plan_key) DO UPDATE SET
      title = excluded.title,
      amount = excluded.amount,
      currency = excluded.currency,
      license_type = excluded.license_type,
      description = excluded.description,
      is_active = excluded.is_active,
      updated_at = CURRENT_TIMESTAMP
  `,
  ).run(
    plan.key,
    plan.title,
    amount,
    plan.currency,
    plan.licenseType || "standard",
    plan.description,
    plan.isActive ? 1 : 0,
  );
}

function hydrateCouponLocal(coupon) {
  db.prepare(
    `
    INSERT INTO coupons (code, discount_type, discount_value, currency, max_redemptions, redeemed_count, expires_at, is_active, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(code) DO UPDATE SET
      discount_type = excluded.discount_type,
      discount_value = excluded.discount_value,
      currency = excluded.currency,
      max_redemptions = excluded.max_redemptions,
      redeemed_count = excluded.redeemed_count,
      expires_at = excluded.expires_at,
      is_active = excluded.is_active,
      updated_at = CURRENT_TIMESTAMP
  `,
  ).run(
    coupon.code,
    coupon.discountType,
    coupon.discountValue,
    coupon.currency || null,
    coupon.maxRedemptions || null,
    coupon.redeemedCount || 0,
    coupon.expiresAt || null,
    coupon.isActive ? 1 : 0,
  );
}

adminRoutes.post("/login", validate(adminLoginSchema), async (req, res, next) => {
  try {
    const admin = db.prepare("SELECT * FROM admins WHERE email = ? COLLATE NOCASE").get(req.body.email);
    if (!admin || !(await bcrypt.compare(req.body.password, admin.password_hash))) {
      return res.status(401).json({ error: "Invalid admin credentials" });
    }

    return res.json({ token: createAdminToken(admin) });
  } catch (error) {
    next(error);
  }
});

// Only the local preview may exchange its developer session for its first account.
// A configured database, remote host or forwarded request must use normal sign-in.
function localRequest(req) {
  const loopback = /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i;
  return (
    config.useLocalPreview &&
    isLocalSocket(req) &&
    !["forwarded", "x-forwarded-for", "x-forwarded-host", "x-forwarded-proto"].some(
      (h) => h in req.headers,
    ) &&
    loopback.test("http://" + req.headers.host) &&
    (!req.headers.origin || loopback.test(req.headers.origin))
  );
}

function previewAvailable() {
  return config.useLocalPreview && !db.prepare("SELECT 1 FROM admins LIMIT 1").get();
}
adminRoutes.get("/local-mode", (req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({ preview: localRequest(req) && previewAvailable() });
});

adminRoutes.post("/dev-login", (req, res) => {
  if (!localRequest(req) || !previewAvailable())
    return res.status(404).json({ error: "Use your local admin email and password." });
  res.set("Cache-Control", "no-store");
  return res.json({
    token: createAdminToken({ id: 0, email: "local-dev@keshavwithvelo.test" }),
    email: "local-dev@keshavwithvelo.test",
    mode: "local-dev",
  });
});

adminRoutes.use(requireAdmin);
adminRoutes.use((req, res, next) => {
  if (req.admin.sub === 0 && (!localRequest(req) || !previewAvailable()))
    return res.status(401).json({ error: "Sign in with your local admin account." });
  next();
});

adminRoutes.post("/local-setup", validate(localSetupSchema), async (req, res, next) => {
  if (req.admin.sub !== 0 || !localRequest(req) || !req.headers.origin || !previewAvailable())
    return res.status(403).json({ error: "Local setup is unavailable." });
  try {
    const { email, password } = req.body;
    if (password === config.adminPassword)
      return res.status(400).json({ error: "Choose a unique local password." });
    const hash = await bcrypt.hash(password, 12);
    const id = db
      .transaction(() => {
        if (!previewAvailable()) return null;
        return db.prepare("INSERT INTO admins(email,password_hash) VALUES (?,?)").run(email, hash)
          .lastInsertRowid;
      })
      .immediate();
    if (!id) return res.status(409).json({ error: "Already set up. Sign in with your local password." });
    return res.status(201).json({ token: createAdminToken({ id, email }) });
  } catch (error) {
    next(error);
  }
});
adminRoutes.get(["/traffic", "/traffic/live"], trafficReport);
adminRoutes.use(replacementAdmin);
adminRoutes.use(manageCommunity);
// Use the same effective default as the checkout issuer. No credentials or env
// values other than the duration are sent to the authenticated admin UI.
const standardDays = Number.isFinite(config.licenseExpiryDays) && config.licenseExpiryDays > 0
  ? config.licenseExpiryDays : 0;
adminRoutes.get("/overview", (req, res) => {
  const readiness = {
    supportAI: !!process.env.SUPPORT_AI_KEY?.trim(),
    webhook: !!config.razorpay.webhookSecret,
    legacy: !!editionPath("legacy"),
    current: !!editionPath("current"),
    mail: mailReady,
    razorpay: !!(config.razorpay.keyId && config.razorpay.keySecret),
    google: !!config.googleClientId,
  };
  const counts = db
    .prepare(
      `SELECT (SELECT COUNT(*) FROM purchases WHERE status='paid') sales,
    (SELECT COUNT(*) FROM licenses) licenses,(SELECT COUNT(*) FROM members WHERE subscribed=1) subscribers,
    (SELECT COUNT(*) FROM reviews WHERE state='pending') pending`,
    )
    .get();
  res.json({ readiness, counts, standardDays, ...(req.app.locals.sampleTraffic ? { demo: true } : {}) });
});

adminRoutes.get("/settings/tutorial", async (req, res) => {
  const row = db
    .prepare("SELECT value, updated_at FROM site_settings WHERE key = ?")
    .get("tutorial_youtube_url");
  const mongoSetting = await getMongoSiteSetting("tutorial_youtube_url");
  if (!row && mongoSetting) saveSiteSettingLocal("tutorial_youtube_url", mongoSetting.value || "");
  const setting = siteSettingResponse(row, mongoSetting);
  res.json({
    youtubeUrl: setting.value,
    updatedAt: setting.updatedAt,
  });
});

adminRoutes.post("/settings/tutorial", validate(tutorialVideoSchema), async (req, res) => {
  db.prepare(
    `
    INSERT INTO site_settings (key, value, updated_at)
    VALUES ('tutorial_youtube_url', ?, CURRENT_TIMESTAMP)
    ON CONFLICT(key) DO UPDATE SET
      value = excluded.value,
      updated_at = CURRENT_TIMESTAMP
  `,
  ).run(req.body.youtubeUrl || "");

  await mirrorSiteSetting("tutorial_youtube_url", req.body.youtubeUrl || "");
  res.json({ status: "success", youtubeUrl: req.body.youtubeUrl || "" });
});

adminRoutes.get("/settings/offer-banner", async (req, res) => {
  const text = db
    .prepare("SELECT value, updated_at FROM site_settings WHERE key = ?")
    .get("offer_banner_text");
  const active = db.prepare("SELECT value FROM site_settings WHERE key = ?").get("offer_banner_active");
  const mongoText = await getMongoSiteSetting("offer_banner_text");
  const mongoActive = await getMongoSiteSetting("offer_banner_active");
  if (!text && mongoText) saveSiteSettingLocal("offer_banner_text", mongoText.value || "");
  if (!active && mongoActive) saveSiteSettingLocal("offer_banner_active", mongoActive.value || "1");
  const textSetting = siteSettingResponse(text, mongoText);
  res.json({
    text: textSetting.value,
    isActive: active ? active.value === "1" : mongoActive ? mongoActive.value === "1" : true,
    updatedAt: textSetting.updatedAt,
  });
});

adminRoutes.post("/settings/offer-banner", validate(offerBannerSchema), async (req, res) => {
  const tx = db.transaction(() => {
    db.prepare(
      `
      INSERT INTO site_settings (key, value, updated_at)
      VALUES ('offer_banner_text', ?, CURRENT_TIMESTAMP)
      ON CONFLICT(key) DO UPDATE SET
        value = excluded.value,
        updated_at = CURRENT_TIMESTAMP
    `,
    ).run(req.body.text || "");

    db.prepare(
      `
      INSERT INTO site_settings (key, value, updated_at)
      VALUES ('offer_banner_active', ?, CURRENT_TIMESTAMP)
      ON CONFLICT(key) DO UPDATE SET
        value = excluded.value,
        updated_at = CURRENT_TIMESTAMP
    `,
    ).run(req.body.isActive ? "1" : "0");
  });

  tx();
  await Promise.all([
    mirrorSiteSetting("offer_banner_text", req.body.text || ""),
    mirrorSiteSetting("offer_banner_active", req.body.isActive ? "1" : "0"),
  ]);
  res.json({ status: "success", text: req.body.text || "", isActive: req.body.isActive });
});

adminRoutes.get("/settings/maintenance", async (req, res) => {
  const active = db
    .prepare("SELECT value, updated_at FROM site_settings WHERE key = ?")
    .get("maintenance_active");
  const message = db
    .prepare("SELECT value, updated_at FROM site_settings WHERE key = ?")
    .get("maintenance_message");
  const mongoActive = await getMongoSiteSetting("maintenance_active");
  const mongoMessage = await getMongoSiteSetting("maintenance_message");
  if (!active && mongoActive) saveSiteSettingLocal("maintenance_active", mongoActive.value || "0");
  if (!message && mongoMessage) saveSiteSettingLocal("maintenance_message", mongoMessage.value || "");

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

adminRoutes.post("/settings/maintenance", validate(maintenanceSchema), async (req, res) => {
  const maintenanceMessage = req.body.message || "";
  const tx = db.transaction(() => {
    db.prepare(
      `
      INSERT INTO site_settings (key, value, updated_at)
      VALUES ('maintenance_active', ?, CURRENT_TIMESTAMP)
      ON CONFLICT(key) DO UPDATE SET
        value = excluded.value,
        updated_at = CURRENT_TIMESTAMP
    `,
    ).run(req.body.isActive ? "1" : "0");

    db.prepare(
      `
      INSERT INTO site_settings (key, value, updated_at)
      VALUES ('maintenance_message', ?, CURRENT_TIMESTAMP)
      ON CONFLICT(key) DO UPDATE SET
        value = excluded.value,
        updated_at = CURRENT_TIMESTAMP
    `,
    ).run(maintenanceMessage);
  });

  tx();
  await Promise.all([
    mirrorSiteSetting("maintenance_active", req.body.isActive ? "1" : "0"),
    mirrorSiteSetting("maintenance_message", maintenanceMessage),
  ]);
  res.json({ status: "success", isActive: req.body.isActive, message: maintenanceMessage });
});

adminRoutes.get("/settings/promo-timer", async (req, res) => {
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
  if (!active && mongoActive) saveSiteSettingLocal("promo_timer_active", mongoActive.value || "1");
  if (!endsAt && mongoEndsAt) saveSiteSettingLocal("promo_timer_ends_at", mongoEndsAt.value || "");
  if (!badge && mongoBadge)
    saveSiteSettingLocal("promo_timer_badge", mongoBadge.value || "40H Promo Active");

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

adminRoutes.post("/settings/promo-timer", validate(promoTimerSchema), async (req, res) => {
  const endsAt = req.body.endsAt || "";
  const badge = req.body.badge || "40H Promo Active";
  const tx = db.transaction(() => {
    saveSiteSettingLocal("promo_timer_active", req.body.isActive ? "1" : "0");
    saveSiteSettingLocal("promo_timer_ends_at", endsAt);
    saveSiteSettingLocal("promo_timer_badge", badge);
  });

  tx();
  await Promise.all([
    mirrorSiteSetting("promo_timer_active", req.body.isActive ? "1" : "0"),
    mirrorSiteSetting("promo_timer_ends_at", endsAt),
    mirrorSiteSetting("promo_timer_badge", badge),
  ]);
  res.json({ status: "success", isActive: req.body.isActive, endsAt, badge });
});

adminRoutes.get("/settings/checkout-coupons", async (req, res) => {
  const enabled = db
    .prepare("SELECT value, updated_at FROM site_settings WHERE key = ?")
    .get("checkout_coupons_enabled");
  const mongoEnabled = await getMongoSiteSetting("checkout_coupons_enabled");
  if (!enabled && mongoEnabled) saveSiteSettingLocal("checkout_coupons_enabled", mongoEnabled.value || "1");

  res.json({
    isEnabled: enabled ? enabled.value === "1" : mongoEnabled ? mongoEnabled.value === "1" : true,
    updatedAt: enabled?.updated_at || mongoEnabled?.updatedAt || null,
  });
});

adminRoutes.post("/settings/checkout-coupons", validate(checkoutCouponsSchema), async (req, res) => {
  const value = req.body.isEnabled ? "1" : "0";
  saveSiteSettingLocal("checkout_coupons_enabled", value);
  await mirrorSiteSetting("checkout_coupons_enabled", value);
  res.json({ status: "success", isEnabled: req.body.isEnabled });
});

adminRoutes.get("/pricing/plans", async (req, res) => {
  const mongoPlans = await getMongoProductPlans();
  if (mongoPlans?.length) {
    const normalizedPlans = mongoPlans.map((plan) => ({
      ...plan,
      amount: plan.amount,
    }));
    normalizedPlans.forEach(hydratePlanLocal);
    return res.json(normalizedPlans);
  }

  res.json(db.prepare("SELECT * FROM product_plans ORDER BY rowid").all().map(mapPlanRow));
});

adminRoutes.put("/pricing/plans/:key", validate(planSchema), async (req, res) => {
  const result = db
    .prepare(
      `
    UPDATE product_plans
    SET title = ?, amount = ?, currency = ?, license_type = ?, description = ?, is_active = ?, updated_at = CURRENT_TIMESTAMP
    WHERE plan_key = ?
  `,
    )
    .run(
      req.body.title,
      req.body.amount,
      req.body.currency,
      req.body.licenseType,
      req.body.description,
      req.body.isActive ? 1 : 0,
      req.params.key,
    );

  if (!result.changes) return res.status(404).json({ error: "Plan not found" });
  await mirrorProductPlan({
    key: req.params.key,
    title: req.body.title,
    amount: req.body.amount,
    currency: req.body.currency,
    licenseType: req.body.licenseType,
    description: req.body.description,
    isActive: req.body.isActive,
  });
  return res.json({ status: "success" });
});

adminRoutes.get("/pricing/coupons", async (req, res) => {
  const rows = db.prepare("SELECT * FROM coupons ORDER BY created_at DESC").all();
  if (rows.length) return res.json(rows.map(mapCouponRow));

  const mongoCoupons = (await getMongoCoupons()) || [];
  mongoCoupons.forEach(hydrateCouponLocal);
  res.json(mongoCoupons);
});

adminRoutes.post("/pricing/coupons", validate(couponSchema), async (req, res) => {
  db.prepare(
    `
    INSERT INTO coupons (code, discount_type, discount_value, currency, max_redemptions, expires_at, is_active)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(code) DO UPDATE SET
      discount_type = excluded.discount_type,
      discount_value = excluded.discount_value,
      currency = excluded.currency,
      max_redemptions = excluded.max_redemptions,
      expires_at = excluded.expires_at,
      is_active = excluded.is_active,
      updated_at = CURRENT_TIMESTAMP
  `,
  ).run(
    req.body.code,
    req.body.discountType,
    req.body.discountValue,
    req.body.currency || null,
    req.body.maxRedemptions || null,
    req.body.expiresAt || null,
    req.body.isActive ? 1 : 0,
  );

  const row = db.prepare("SELECT * FROM coupons WHERE code = ?").get(req.body.code);
  await mirrorCoupon(mapCouponRow(row));
  res.status(201).json({ status: "success" });
});

adminRoutes.post("/pricing/coupons/:code/toggle", async (req, res) => {
  const result = db
    .prepare(
      `
    UPDATE coupons
    SET is_active = CASE WHEN is_active = 1 THEN 0 ELSE 1 END,
      updated_at = CURRENT_TIMESTAMP
    WHERE code = ?
  `,
    )
    .run(
      String(req.params.code || "")
        .trim()
        .toUpperCase(),
    );

  if (!result.changes) return res.status(404).json({ error: "Coupon not found" });
  const row = db.prepare("SELECT * FROM coupons WHERE code = ?").get(
    String(req.params.code || "")
      .trim()
      .toUpperCase(),
  );
  if (row) await mirrorCoupon(mapCouponRow(row));
  res.json({ status: "success" });
});

adminRoutes.delete("/pricing/coupons/:code", async (req, res) => {
  const code = String(req.params.code || "")
    .trim()
    .toUpperCase();
  const result = db.prepare("DELETE FROM coupons WHERE code = ?").run(code);

  if (!result.changes) return res.status(404).json({ error: "Coupon not found" });
  await deleteMongoCoupon(code);
  res.json({ status: "success" });
});

adminRoutes.post("/records/:section", (req, res) => {
  res.set("Cache-Control", "private, no-store");
  const result = adminRecords(req.params.section, req.body || {});
  if (!result) return res.status(404).json({ error: "Unknown section" });
  res.json({ ...result, owner: isKeyOwner(req.admin), standardDays });
});

const revealLimit = rateLimit({
  windowMs: 5 * 60_000,
  limit: 6,
  skipSuccessfulRequests: true,
  keyGenerator: req => String(req.admin.sub),
  message: { error: "Please wait five minutes before trying again." },
});

adminRoutes.post("/licenses/:id/reveal", revealLimit, async (req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  try {
    if (!isKeyOwner(req.admin))
      return res.status(403).json({ error: "Only the store owner can view a saved key." });
    const id = Number(req.params.id);
    const password = req.body?.password;
    const admin = db.prepare("SELECT password_hash FROM admins WHERE id=?").get(req.admin.sub);
    if (!admin || typeof password !== "string" || password.length > 1024 ||
        !(await bcrypt.compare(password, admin.password_hash)))
      return res.status(403).json({ error: "Check your admin password." });
    const result = Number.isSafeInteger(id) && readSavedKey(id, req.admin);
    if (!result) return res.status(404).json({ error: "No usable key is saved for this license." });
    res.json(result);
  } catch (error) {
    next(error);
  }
});

adminRoutes.get("/users", (req, res) => {
  const rows = db
    .prepare(
      `
    SELECT users.id, users.name, users.email, users.purchase_history, users.created_at,
      COUNT(licenses.id) AS license_count
    FROM users
    LEFT JOIN licenses ON licenses.user_id = users.id
    GROUP BY users.id
    ORDER BY users.created_at DESC
  `,
    )
    .all();

  const find = db.prepare("SELECT state FROM delivery_status WHERE payment_provider=? AND payment_id=?");
  res.json(
    rows.map((row) => ({
      ...row,
      purchase_history: JSON.parse(row.purchase_history || "[]").map((p) => ({
        ...p,
        delivery: find.get(p.paymentProvider || "", p.paymentId || "")?.state || "unknown",
      })),
    })),
  );
});

adminRoutes.get("/licenses", (req, res) => {
  const q = `%${String(req.query.q || "").trim()}%`;
  const rows = db
    .prepare(
      `
    SELECT licenses.id, licenses.license_hint, licenses.status, licenses.activation_date,
      EXISTS(SELECT 1 FROM license_replacements r WHERE r.original_id=licenses.id AND r.state='sent') AS retired,
      licenses.device_id, licenses.last_verification, licenses.expiry_date, licenses.license_type,
      licenses.created_at, users.name, users.email
    FROM licenses
    JOIN users ON users.id = licenses.user_id
    WHERE users.email LIKE ? OR users.name LIKE ? OR licenses.license_hint LIKE ?
    ORDER BY licenses.created_at DESC
  `,
    )
    .all(q, q, q);

  res.json(rows);
});

adminRoutes.post("/licenses/:id/block", async (req, res) => {
  const license = db.prepare("SELECT * FROM licenses WHERE id = ?").get(req.params.id);
  if (!license) return res.status(404).json({ error: "License not found" });

  db.prepare("UPDATE licenses SET status = 'blocked' WHERE id = ?").run(req.params.id);
  await blockMongoLicense(license.license_hash);
  res.json({ status: "success", blockedEverywhere: true });
});

adminRoutes.post("/licenses/:id/unblock", (req, res) => {
  db.prepare(
    "UPDATE licenses SET status = CASE WHEN device_id IS NULL THEN 'inactive' ELSE 'active' END WHERE id = ?",
  ).run(req.params.id);
  res.json({ status: "success" });
});

adminRoutes.post("/licenses/:id/reset-device", (req, res) => {
  const tx = db.transaction(() => {
    db.prepare("DELETE FROM devices WHERE license_id = ?").run(req.params.id);
    db.prepare(
      `
      UPDATE licenses
      SET status = CASE WHEN status='blocked' THEN 'blocked' ELSE 'inactive' END, device_id = NULL, device_rebind_count = 0, activation_date = NULL, last_verification = NULL
      WHERE id = ?
    `,
    ).run(req.params.id);
  });
  tx();
  res.json({ status: "success" });
});

adminRoutes.delete("/licenses/:id", async (req, res) => {
  const license = db.prepare("SELECT * FROM licenses WHERE id = ?").get(req.params.id);
  if (!license) return res.status(404).json({ error: "License not found" });

  const tx = db.transaction(() => {
    db.prepare("DELETE FROM devices WHERE license_id = ?").run(license.id);
    db.prepare(
      `
      UPDATE licenses
      SET status = 'blocked',
          device_id = NULL,
          device_rebind_count = 0,
          activation_date = NULL,
          last_verification = NULL
      WHERE id = ?
    `,
    ).run(license.id);
  });

  tx();
  await blockMongoLicense(license.license_hash);
  res.json({
    status: "success",
    blockedEverywhere: true,
    deletedLicenseId: license.id,
    licenseHint: license.license_hint,
    note: "License was blocked everywhere and device binding was cleared.",
  });
});

adminRoutes.get("/activation-attempts", (req, res) => {
  const rows = db
    .prepare(
      `
    SELECT * FROM activation_attempts
    ORDER BY created_at DESC
    LIMIT 250
  `,
    )
    .all();
  res.json(rows);
});

adminRoutes.post("/manual-license", validate(manualLicenseSchema), (req, res) => {
  const { name, email, licenseType, expiryDays } = req.body;
  if (licenseType === "standard" && standardDays === 0 && expiryDays > 0)
    return res.status(400).json({ error: "Standard is permanent. Select Trial for a limited duration." });
  if (licenseType === "trial" && !expiryDays)
    return res.status(400).json({ error: "Enter a positive trial duration in days." });
  const expires = expiryDate(licenseType === "lifetime" ? 0 : (expiryDays ?? standardDays));
  res.set("Cache-Control", "private, no-store");
  const result = db.transaction(() => {
    const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
    const userId = user
      ? user.id
      : db.prepare("INSERT INTO users (name, email) VALUES (?, ?)").run(name, email).lastInsertRowid;

    for (let i = 0; i < 8; i += 1) {
      const key = generateLicenseKey();
      try {
        const inserted = db.prepare(
          `
          INSERT INTO licenses (license_hash, license_hint, user_id, status, expiry_date, license_type)
          VALUES (?, ?, ?, 'inactive', ?, ?)
        `,
        ).run(
          hashLicenseKey(key),
          licenseHint(key),
          userId,
          expires,
          licenseType,
        );
        const saved = rememberKey(inserted.lastInsertRowid, key, "manual");
        return { status: "success", email, licenseKey: key, saved, licenseType, expiryDate: expires };
      } catch (error) {
        if (!String(error.message).includes("UNIQUE")) throw error;
      }
    }
  })();
  if (result) return res.status(201).json(result);
  return res.status(500).json({ error: "Could not generate manual license" });
});

adminRoutes.get("/versions", (req, res) => {
  res.json(db.prepare("SELECT * FROM extension_versions ORDER BY created_at DESC").all());
});

// Uploads and existing private files must have a header and a nonempty end directory.
function hasZipDirectory(file, size) {
  if (size < 30) return false;
  const fd = fs.openSync(file, "r");
  try {
    const header = Buffer.alloc(4),
      tail = Buffer.alloc(Math.min(65557, size));
    fs.readSync(fd, header, 0, 4, 0);
    if (header.readUInt32LE(0) !== 0x04034b50) return false;
    fs.readSync(fd, tail, 0, tail.length, size - tail.length);
    const end = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
    return end >= 0 && end + 22 <= tail.length && tail.readUInt16LE(end + 10) > 0;
  } finally {
    fs.closeSync(fd);
  }
}

adminRoutes.post("/versions/upload", (req, res) => {
  const edition = req.query.edition || "current";
  if (!["legacy", "current"].includes(edition)) return res.status(400).json({ error: "Unknown edition." });
  const announce = activeFlag(req.query.announce) && activeFlag(req.query.isActive);
  if (announce && !mailReady)
    return res.status(503).json({ error: "Set up email before announcing this release." });
  const version = safeVersionName(req.query.version);
  if (!version) return res.status(400).json({ error: "Version is required" });

  const previous = db
    .prepare("SELECT id,notes,download_path FROM extension_versions WHERE edition=? AND version=?")
    .get(edition, version);
  const placeholder =
    activeFlag(req.query.isActive) &&
    previous?.notes === "Initial extension ZIP" &&
    edition === "current" &&
    previous.download_path === config.extensionZipPath;
  if (previous && !placeholder)
    return res.status(409).json({ error: "Version already uploaded for this edition." });
  const storageDir = path.resolve(process.cwd(), "storage/extensions");
  fs.mkdirSync(storageDir, { recursive: true });

  const timestamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..+/, "Z");
  const filename = `KESHAVWITHVELO-${edition}-${version}-${timestamp}-${randomUUID()}.zip`;
  const tempFilename = `${filename}.uploading`;
  const absolutePath = path.join(storageDir, filename);
  const tempPath = path.join(storageDir, tempFilename);
  const downloadPath = `./storage/extensions/${filename}`;
  const output = fs.createWriteStream(tempPath);
  let sizeBytes = 0;
  let firstBytes = Buffer.alloc(0);
  let completed = false;

  function cleanupTemp() {
    try {
      if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
    } catch (error) {}
  }

  function fail(statusCode, message) {
    if (completed) return;
    completed = true;
    req.resume();
    try {
      output.destroy();
    } catch (error) {}
    output.once("close", cleanupTemp);
    cleanupTemp();
    if (!res.headersSent) res.status(statusCode).json({ error: message });
  }

  output.on("error", () => {
    fail(500, "Could not write uploaded ZIP to storage.");
  });

  req.on("data", (chunk) => {
    if (completed) return;
    sizeBytes += chunk.length;
    if (sizeBytes > maxZipUploadBytes) {
      fail(413, `ZIP is too large. Max upload size is ${Math.floor(maxZipUploadBytes / 1024 ** 3)}GB.`);
      return;
    }

    if (firstBytes.length < 4) {
      firstBytes = Buffer.concat([firstBytes, chunk.slice(0, 4 - firstBytes.length)]);
      if (firstBytes.length >= 4 && (firstBytes[0] !== 0x50 || firstBytes[1] !== 0x4b)) {
        fail(400, "Uploaded file does not look like a ZIP.");
        return;
      }
    }

    req.pause();
    if (!output.write(chunk)) output.once("drain", () => req.resume());
    else req.resume();
  });

  req.on("end", () => {
    if (completed) return;
    if (sizeBytes < 30 || firstBytes.readUInt32LE(0) !== 0x04034b50) {
      fail(400, "Upload a valid ZIP file.");
      return;
    }

    output.end(() => {
      if (completed) return;
      completed = true;
      try {
        if (!hasZipDirectory(tempPath, sizeBytes)) {
          cleanupTemp();
          return res.status(400).json({ error: "Empty or incomplete ZIP." });
        }
        fs.renameSync(tempPath, absolutePath);
        const isActive = activeFlag(req.query.isActive);
        const notes =
          String(req.query.notes || "")
            .trim()
            .slice(0, 1000) || "Velo 400X update";

        const tx = db.transaction(() => {
          if (placeholder)
            db.prepare("DELETE FROM extension_versions WHERE id=? AND notes='Initial extension ZIP'").run(
              previous.id,
            );
          if (isActive)
            db.prepare("UPDATE extension_versions SET is_active = 0 WHERE edition=?").run(edition);
          db.prepare(
            `
            INSERT INTO extension_versions (version, download_path, notes, is_active,edition)
            VALUES (?, ?, ?, ?, ?)
          `,
          ).run(version, downloadPath, notes, isActive ? 1 : 0, edition);
          if (announce) queueLaunch(releaseMessage(edition, version, req.query.notes));
        });

        tx();
        res.status(201).json({
          status: "success",
          version,
          filename,
          downloadPath,
          sizeBytes,
          isActive,
        });
      } catch (error) {
        cleanupTemp();
        try {
          fs.unlinkSync(absolutePath);
        } catch {}
        if (!res.headersSent) res.status(500).json({ error: "Could not save uploaded ZIP version." });
      }
    });
  });

  req.on("error", () => {
    fail(400, "ZIP upload was interrupted.");
  });
});

adminRoutes.post("/versions", validate(versionSchema), (req, res) => {
  const { downloadPath, version } = req.body;
  if (db.prepare("SELECT id FROM extension_versions WHERE edition='current' AND version=?").get(version))
    return res.status(409).json({ error: "Version already registered for this edition." });
  const file = path.resolve(downloadPath);
  try {
    const info = fs.lstatSync(file);
    if (!info.isFile() || !hasZipDirectory(file, info.size)) throw Error();
  } catch {
    return res.status(400).json({ error: "Choose a valid, existing private ZIP or use Upload ZIP." });
  }
  const tx = db.transaction(() => {
    if (req.body.isActive) {
      db.prepare("UPDATE extension_versions SET is_active = 0 WHERE edition='current'").run();
    }

    db.prepare(
      `
      INSERT INTO extension_versions (version, download_path, notes, is_active)
      VALUES (?, ?, ?, ?)
    `,
    ).run(req.body.version, req.body.downloadPath, req.body.notes || null, req.body.isActive ? 1 : 0);
  });

  tx();
  res.status(201).json({ status: "success" });
});
