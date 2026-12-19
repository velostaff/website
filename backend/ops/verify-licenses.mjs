// The caller attaches the backup as "old" to a disposable rehearsal database.
// Compare by primary key so a large store need not sort all licenses into a temp table.
export function verifyLicenseSnapshot(db) {
  for (const [table, key] of [["licenses", "id"], ["devices", "id"], ["admin_license_keys", "license_id"]]) {
    const original = db.pragma("old.table_info(" + table + ")");
    const current = db.pragma("main.table_info(" + table + ")");
    const stop = () => { throw Error("Preflight stopped. Existing " + table + " changed during rehearsal."); };
    if (!current.length) stop();
    if (!original.length) {
      // First install of recovery storage must start empty.
      if (table !== "admin_license_keys" || db.prepare("SELECT 1 FROM main.admin_license_keys LIMIT 1").get()) stop();
      continue;
    }
    const fields = original.map(c => c.name);
    if (!fields.includes(key) || fields.some(name => !current.some(c => c.name === name))) stop();
    const changes = fields.map(name => {
      const column = '"' + name.replaceAll('"', '""') + '"';
      return "b." + column + " IS NOT a." + column;
    });
    const count = schema => db.prepare("SELECT COUNT(*) n FROM " + schema + "." + table).get().n;
    if (count("old") !== count("main") ||
        db.prepare(`SELECT 1 FROM old.${table} b LEFT JOIN main.${table} a ON a.${key}=b.${key}
          WHERE ${changes.join(" OR ")} LIMIT 1`).get()) stop();
  }
}
