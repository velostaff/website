import { db } from "../db/connection.js";
import { hashLicenseKey } from "../utils/license.js";

// Only these fixed identifiers enter SQL. Keep contact searches in the request body.
const sections = {
  licenses: {
    table: "licenses", join: "JOIN users u ON u.id=t.user_id",
    fields: `t.id, t.license_hint, t.status, t.expiry_date, t.license_type, t.created_at, u.name, u.email,
      (SELECT source FROM admin_license_keys WHERE license_id=t.id) AS source,
      EXISTS(SELECT 1 FROM license_replacements WHERE original_id=t.id AND state='sent') AS retired`,
    search: ["u.email", "u.name", "t.license_hint"], filter: "status",
    states: ["active", "inactive", "blocked", "expired"],
  },
  customers: {
    table: "users",
    fields: `t.id, t.name, t.email, t.created_at, t.purchase_history,
      (SELECT COUNT(*) FROM licenses WHERE user_id=t.id) AS license_count`,
    search: ["t.email", "t.name"],
  },
  activity: {
    table: "activation_attempts",
    fields: "t.email, t.license_hint, t.result, t.reason, t.created_at",
    search: ["t.email", "t.license_hint", "t.reason"], filter: "result", states: ["success", "failed"],
  },
};

// Resolve delivery states in one indexed join for this page, including imported histories.
function purchases(rows) {
  const batch = [];
  for (const row of rows) {
    let history;
    try { history = JSON.parse(row.purchase_history); } catch { history = []; }
    row.purchase_history = [];
    if (!Array.isArray(history)) continue;
    for (const p of history) {
      if (!p?.paymentId) continue;
      const { paymentId, amount, currency } = p;
      batch.push([p.paymentProvider || "", paymentId]);
      row.purchase_history.push({ paymentId, amount, currency });
    }
  }
  if (!batch.length) return;
  const states = db.prepare(`SELECT j.key idx, d.state FROM json_each(?) j
    LEFT JOIN delivery_status d ON d.payment_provider=json_extract(j.value, '$[0]')
    AND d.payment_id=json_extract(j.value, '$[1]')`).all(JSON.stringify(batch));
  const byIndex = new Map(states.map(({ idx, state }) => [idx, state]));
  let i = 0;
  for (const row of rows)
    for (const p of row.purchase_history) p.delivery = byIndex.get(i++) || "unknown";
}

export function adminRecords(section, input = {}) {
  if (!Object.hasOwn(sections, section)) return null;
  const spec = sections[section];
  const limit = [10, 20, 50].includes(input.size) ? input.size : 20;
  const q = typeof input.q === "string" ? input.q.trim().slice(0, 254) : "";
  const direction = input.oldest === true ? "ASC" : "DESC";
  const parts = [], params = [];
  const exact = section === "licenses" && /^(?:[A-Z0-9]{4}-){3}[A-Z0-9]{4}$/i.test(q);
  if (exact) {
    parts.push("t.license_hash=?");
    params.push(hashLicenseKey(q));
  } else if (q && input.exactEmail === true && section === "licenses") {
    parts.push("u.email=? COLLATE NOCASE");
    params.push(q);
  } else if (q) {
    parts.push("(" + spec.search.map(column => `${column} LIKE ? ESCAPE '!'`).join(" OR ") + ")");
    params.push(...spec.search.map(() => "%" + q.replace(/[!%_]/g, "!$&") + "%"));
  }
  const retired = "EXISTS(SELECT 1 FROM license_replacements WHERE original_id=t.id AND state='sent')";
  if (section === "licenses" && input.status === "replaced") {
    parts.push(retired);
  } else if (section === "licenses" && input.status === "expired") {
    parts.push("(t.status='expired' OR (t.status IN ('active','inactive') AND julianday(t.expiry_date)<julianday('now')))");
  } else if (spec.states?.includes(input.status)) {
    parts.push(`t.${spec.filter}=?`);
    params.push(input.status);
    if (section === "licenses") {
      if (input.status === "blocked") parts.push("NOT " + retired);
      else parts.push("(t.expiry_date IS NULL OR julianday(t.expiry_date)>=julianday('now'))");
    }
  }
  const where = parts.length ? " WHERE " + parts.join(" AND ") : "";
  const join = spec.join || "";
  const total = db.prepare(`SELECT COUNT(*) n FROM ${spec.table} t ${q && !exact ? join : ""}${where}`).get(...params).n;
  const pages = Math.max(1, Math.ceil(total / limit));
  const page = Math.min(pages, Math.max(1, Number.isSafeInteger(input.page) ? input.page : 1));
  const sort = section === "activity" ? "t.created_at" : "replace(substr(t.created_at,1,19),'T',' ')";
  const rows = db.prepare(`SELECT ${spec.fields} FROM ${spec.table} t ${join}${where}
    ORDER BY ${sort} ${direction}, t.id ${direction} LIMIT ? OFFSET ?`)
    .all(...params, limit, (page - 1) * limit);
  if (section === "customers") purchases(rows);
  return { rows, page, pages, total, size: limit };
}
