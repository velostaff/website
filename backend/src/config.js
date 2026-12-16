import dotenv from "dotenv";
import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { remoteLink } from "./utils/remoteEditions.js";

dotenv.config();
if (process.env.NODE_ENV === "production") {
  dotenv.config({ path: ".env.store" });
  dotenv.config({ path: join(import.meta.dirname, "../.env.store") });
}

if (process.env.NODE_ENV === "production") {
  for (const key of ["JWT_SECRET", "LICENSE_HASH_SECRET", "ADMIN_PASSWORD"]) {
    if (!process.env[key] || /^(replace-with-|dev-only-|change-this-admin-password)/.test(process.env[key])) {
      throw new Error("Configure " + key + " before starting the production API.");
    }
  }
  if (!/^https:\/\//.test(process.env.PUBLIC_BASE_URL || process.env.RENDER_EXTERNAL_URL || "")) {
    throw new Error("Production license links require an HTTPS PUBLIC_BASE_URL.");
  }
}

export const config = {
  googleClientId: process.env.GOOGLE_CLIENT_ID?.trim() ||
    "143068725013-p27bmrn87cbp0r9kjn9q63hl6c2721ft.apps.googleusercontent.com",
  nodeEnv: process.env.NODE_ENV || "development",
  port: Number(process.env.PORT || 4000),
  publicBaseUrl: process.env.PUBLIC_BASE_URL || process.env.RENDER_EXTERNAL_URL || "http://localhost:4000",
  frontendOrigins: String(process.env.FRONTEND_ORIGIN || "https://website-0fny.onrender.com")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
  databasePath: process.env.DATABASE_PATH || "./data/licensing.sqlite",
  jwtSecret: process.env.JWT_SECRET || randomBytes(32).toString("hex"),
  licenseHashSecret: process.env.LICENSE_HASH_SECRET || "dev-only-license-secret",
  useLocalPreview: ["development","test"].includes(process.env.NODE_ENV || "development") && !process.env.ADMIN_EMAIL && !process.env.ADMIN_PASSWORD,
  adminEmail: process.env.ADMIN_EMAIL || "admin@example.com",
  adminPassword: process.env.ADMIN_PASSWORD || "change-this-admin-password",
  downloadApiKey: process.env.DOWNLOAD_API_KEY || "dev-download-api-key",
  downloadLinkExpiryHours: Number(process.env.DOWNLOAD_LINK_EXPIRY_HOURS || 24),
  masterLicense: {
    email: String(process.env.MASTER_LICENSE_EMAIL || "").trim().toLowerCase(),
    key: String(process.env.MASTER_LICENSE_KEY || "").trim().toUpperCase()
  },
  productId: process.env.EXTENSION_PRODUCT_ID || "keshav-with-velo",
  extensionZipPath: process.env.EXTENSION_ZIP_PATH || "./storage/extensions/keshav-with-velo.zip",
  legacyR2: remoteLink(process.env.LEGACY_R2_URL, "r2"),
  currentDrive: remoteLink(process.env.CURRENT_DRIVE_URL, "drive"),
  legacyZipPath: process.env.LEGACY_ZIP_PATH || "./storage/extensions/keshav-with-velo-legacy.zip",
  licenseExpiryDays: Number(process.env.LICENSE_EXPIRY_DAYS || 365),
  maxFailedActivationsPerHour: Number(process.env.MAX_FAILED_ACTIVATIONS_PER_HOUR || 8),
  smtp: {
    host: process.env.SMTP_HOST || "",
    port: Number(process.env.SMTP_PORT || 587),
    user: process.env.SMTP_USER || "",
    pass: process.env.SMTP_PASS || "",
    from: process.env.SMTP_FROM || "Keshav With Velo <no-reply@example.com>"
  },
  resend: {
    apiKey: process.env.RESEND_API_KEY || "",
    from: process.env.RESEND_FROM || process.env.SMTP_FROM || "Keshav With Velo <no-reply@example.com>"
  },
  stripe: {
    secretKey: process.env.STRIPE_SECRET_KEY || "",
    webhookSecret: process.env.STRIPE_WEBHOOK_SECRET || "",
    priceId: process.env.STRIPE_PRICE_ID || ""
  },
  razorpay: {
    keyId: process.env.RAZORPAY_KEY_ID || "",
    keySecret: process.env.RAZORPAY_KEY_SECRET || "",
    webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || ""
  },
  mongo: {
    uri: process.env.MONGODB_URI || "",
    dbName: process.env.MONGODB_DB_NAME || "keshavwithvelo_licensing_backup"
  }
};
