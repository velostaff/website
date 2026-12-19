import bcrypt from "bcryptjs";
import { db } from "./connection.js";
import { config } from "../config.js";

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  purchase_history TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS purchases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  product_id TEXT NOT NULL,
  payment_provider TEXT NOT NULL,
  payment_id TEXT NOT NULL,
  amount INTEGER,
  currency TEXT,
  status TEXT NOT NULL,
  raw_payload TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(payment_provider, payment_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS licenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  license_hash TEXT NOT NULL UNIQUE,
  license_hint TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'inactive',
  activation_date TEXT,
  device_id INTEGER,
  device_rebind_count INTEGER NOT NULL DEFAULT 0,
  last_verification TEXT,
  expiry_date TEXT,
  license_type TEXT NOT NULL DEFAULT 'standard',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS devices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  license_id INTEGER NOT NULL,
  hardware_fingerprint_hash TEXT NOT NULL,
  activation_timestamp TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_activity TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(license_id, hardware_fingerprint_hash),
  FOREIGN KEY (license_id) REFERENCES licenses(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS activation_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT,
  license_hint TEXT,
  device_fingerprint_hash TEXT,
  ip_address TEXT,
  user_agent TEXT,
  result TEXT NOT NULL,
  reason TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS extension_versions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  version TEXT NOT NULL,
  edition TEXT NOT NULL DEFAULT 'current',
  download_path TEXT NOT NULL,
  notes TEXT,
  is_active INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(edition,version)
);

CREATE TABLE IF NOT EXISTS download_tokens (
  token_hash TEXT PRIMARY KEY,
  license_hash TEXT NOT NULL,
  edition TEXT NOT NULL CHECK(edition IN ('legacy','current')),
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_download_expiry ON download_tokens(expires_at);

CREATE TABLE IF NOT EXISTS admins (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS site_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS product_plans (
  plan_key TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  amount INTEGER NOT NULL,
  currency TEXT NOT NULL,
  license_type TEXT NOT NULL DEFAULT 'standard',
  description TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS coupons (
  code TEXT PRIMARY KEY,
  discount_type TEXT NOT NULL CHECK(discount_type IN ('percent', 'fixed')),
  discount_value INTEGER NOT NULL,
  currency TEXT,
  max_redemptions INTEGER,
  redeemed_count INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_licenses_user_id ON licenses(user_id);
CREATE INDEX IF NOT EXISTS idx_devices_license_id ON devices(license_id);
CREATE INDEX IF NOT EXISTS idx_activation_attempts_created ON activation_attempts(created_at);
-- Imported ISO timestamps use T while SQLite timestamps use a space.
CREATE INDEX IF NOT EXISTS admin_users_recent ON users(replace(substr(created_at,1,19),'T',' '), id);
CREATE INDEX IF NOT EXISTS admin_licenses_recent ON licenses(replace(substr(created_at,1,19),'T',' '), id);
CREATE INDEX IF NOT EXISTS admin_licenses_status ON licenses(status, replace(substr(created_at,1,19),'T',' '), id);

-- Recovery is separate from the activation record. Never backfill historical hints.
CREATE TABLE IF NOT EXISTS admin_license_keys (
  license_id INTEGER PRIMARY KEY REFERENCES licenses(id) ON DELETE CASCADE,
  sealed BLOB NOT NULL,
  source TEXT NOT NULL CHECK(source IN ('manual','purchase','replacement')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS admin_key_access (
  id INTEGER PRIMARY KEY,
  admin_id INTEGER NOT NULL,
  license_id INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
`);

try {
  db.prepare("ALTER TABLE licenses ADD COLUMN device_rebind_count INTEGER NOT NULL DEFAULT 0").run();
} catch (error) {
  if (!String(error.message || "").includes("duplicate column")) throw error;
}

// Issuance defaults apply to new keys. Never rewrite existing license validity
// or device state during schema setup or an admin release.

db.prepare(`
  DELETE FROM activation_attempts
  WHERE created_at < datetime('now', '-2 hours')
`).run();

const admin = db.prepare("SELECT id FROM admins WHERE email = ? COLLATE NOCASE").get(config.adminEmail);
if (!config.useLocalPreview && !admin) {
  db.prepare("INSERT INTO admins (email, password_hash) VALUES (?, ?)").run(
    config.adminEmail,
    bcrypt.hashSync(config.adminPassword, 12)
  );
}

// Preserve existing uploads as the current edition when upgrading the original schema.
if (!db.pragma("table_info(extension_versions)").some(column => column.name === "edition")) {
  db.transaction(() => {
    db.exec(`
      ALTER TABLE extension_versions RENAME TO previous_versions;
      CREATE TABLE extension_versions (
        id INTEGER PRIMARY KEY AUTOINCREMENT, version TEXT NOT NULL,
        edition TEXT NOT NULL DEFAULT 'current', download_path TEXT NOT NULL,
        notes TEXT, is_active INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(edition,version)
      );
      INSERT INTO extension_versions (id,version,download_path,notes,is_active,created_at)
        SELECT id,version,download_path,notes,is_active,created_at FROM previous_versions;
      DROP TABLE previous_versions;
    `);
  })();
}
db.exec(`
CREATE TABLE IF NOT EXISTS members (
  sub TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, subscribed INTEGER DEFAULT 0,
  unsubscribe TEXT NOT NULL UNIQUE, joined_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS pending_captures (
  payment_id TEXT PRIMARY KEY, order_id TEXT NOT NULL, due INTEGER NOT NULL, attempts INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS replacement_challenges (
    id TEXT PRIMARY KEY, email_tag TEXT NOT NULL, license_id INTEGER, kind TEXT NOT NULL,
    code_tag TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL, consumed INTEGER DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS replacement_requests_by_email ON replacement_challenges(email_tag,created);
  CREATE INDEX IF NOT EXISTS licenses_by_owner_hint ON licenses(user_id,license_hint);
  CREATE TABLE IF NOT EXISTS license_replacements (
    id TEXT PRIMARY KEY, original_id INTEGER NOT NULL UNIQUE REFERENCES licenses(id),
    kind TEXT NOT NULL CHECK(kind IN ('lost','transfer')), registered_email TEXT NOT NULL,
    order_id TEXT UNIQUE, payment_id TEXT UNIQUE, replacement_id INTEGER UNIQUE REFERENCES licenses(id),
    amount INTEGER NOT NULL, currency TEXT NOT NULL, created INTEGER NOT NULL, paid INTEGER, sent INTEGER,
    state TEXT NOT NULL, sealed_key TEXT, attempts INTEGER DEFAULT 0, due INTEGER DEFAULT 0, lease TEXT,
    backup_pending INTEGER DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS replacement_delivery ON license_replacements(state,due);
  CREATE TABLE IF NOT EXISTS delivery_status (
  payment_provider TEXT NOT NULL, payment_id TEXT NOT NULL, state TEXT NOT NULL,
  PRIMARY KEY(payment_provider,payment_id)
);
CREATE TABLE IF NOT EXISTS campaigns (
  id INTEGER PRIMARY KEY, subject TEXT NOT NULL, body TEXT NOT NULL, due INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS campaign_mail (
  campaign INTEGER NOT NULL REFERENCES campaigns(id), member TEXT NOT NULL REFERENCES members(sub),
  state TEXT NOT NULL DEFAULT 'queued', PRIMARY KEY(campaign,member)
);
CREATE TABLE IF NOT EXISTS reviews (
  id INTEGER PRIMARY KEY, license_hash TEXT UNIQUE NOT NULL, name TEXT NOT NULL, city TEXT,
  rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5), comment TEXT NOT NULL,
  state TEXT DEFAULT 'pending', created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
`);

const activeVersion = db.prepare("SELECT id, download_path FROM extension_versions WHERE edition = 'current' AND is_active = 1").get();
if (!activeVersion) {
  db.prepare(`
    INSERT OR IGNORE INTO extension_versions (version, download_path, notes, is_active)
    VALUES (?, ?, ?, 1)
  `).run("1.0.0", config.extensionZipPath, "Initial extension ZIP");
}

const plans = [
  ["India Launch", "India Launch", 9900, "INR", "standard", "Keshav With Velo India Launch"],
  ["International", "International", 200, "USD", "standard", "Keshav With Velo International"]
];

for (const plan of plans) {
  db.prepare(`
    INSERT OR IGNORE INTO product_plans (plan_key, title, amount, currency, license_type, description)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(...plan);
}



console.log("Database initialized.");
