import { randomUUID } from "node:crypto";
import Database from "better-sqlite3";
import express from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";

const minute = 60000;
const hour = 60 * minute;
const minuteIST = ms => new Date(ms + 330 * minute).toISOString().slice(0, 16);
const ranges = new Map([["24h", 24], ["7d", 7], ["30d", 30], ["12m", 12], ["5y", 60]]);

function buckets(today, range) {
  const monthly = range.endsWith("m") || range.endsWith("y");
  const [year, month, day] = today.split("-").map(Number);
  const length = ranges.get(range);
  return Array.from({ length }, (_, i) => {
    const offset = i - length + 1;
    const time = monthly ? Date.UTC(year, month - 1 + offset, 1) : Date.UTC(year, month - 1, day + offset);
    return new Date(time).toISOString().slice(0, monthly ? 7 : 10);
  });
}

// The VPS has one API process. Short-lived browser IDs stay in its memory.
// Only counters persist in a separate analytics database.
export function createTraffic(db, clock = Date.now) {
  db.pragma("busy_timeout = 50");
  db.pragma("journal_mode = WAL");
  db.exec(`CREATE TABLE IF NOT EXISTS traffic_totals (
    unit TEXT NOT NULL, period TEXT NOT NULL, country TEXT NOT NULL,
    visits INTEGER NOT NULL, views INTEGER NOT NULL,
    PRIMARY KEY(unit, period, country)
  ) WITHOUT ROWID`);
  db.exec("CREATE TABLE IF NOT EXISTS traffic_coverage (unit TEXT PRIMARY KEY, started TEXT NOT NULL) WITHOUT ROWID");
  const startTracking = db.prepare("INSERT OR IGNORE INTO traffic_coverage VALUES('hour', ?)");
  const readStart = db.prepare("SELECT started FROM traffic_coverage WHERE unit='hour'");
  // A single atomic write maintains all resolutions. The five-year chart
  // reads at most 60 buckets per country, independent of page view volume.
  const increment = db.prepare(`INSERT INTO traffic_totals VALUES
    ('minute', @time, @country, @visits, 1),
    ('hour', substr(@time, 1, 13), @country, @visits, 1),
    ('day', @day, @country, @visits, 1),
    ('month', substr(@day, 1, 7), @country, @visits, 1)
    ON CONFLICT(unit, period, country) DO UPDATE SET
      visits = visits + excluded.visits, views = views + 1`);
  const trim = db.prepare("DELETE FROM traffic_totals WHERE unit = ? AND period < ?");
  const series = db.prepare(`SELECT period AS label, SUM(visits) AS visits, SUM(views) AS views
    FROM traffic_totals WHERE unit = ? AND period BETWEEN ? AND ? GROUP BY period ORDER BY period`);
  const countries = db.prepare(`SELECT country, SUM(visits) AS visits FROM traffic_totals
    WHERE unit = ? AND period BETWEEN ? AND ? GROUP BY country HAVING SUM(visits)>0 ORDER BY visits DESC, country`);
  const first = db.prepare("SELECT MIN(period) AS day FROM traffic_totals WHERE unit='day'");
  // Only the oldest partial hour needs minute counters. Read the rest from
  // indexed hourly totals, keeping country shares and the graph in sync.
  const hourly = db.prepare(`SELECT period, country, visits, views FROM traffic_totals
      WHERE unit='hour' AND period > @firstHour AND period <= @lastHour
    UNION ALL
    SELECT @firstHour, country, SUM(visits), SUM(views) FROM traffic_totals
      WHERE unit='minute' AND period >= @start AND period < @nextHour GROUP BY country`);
  const browsers = new Map();
  const cache = new Map();
  const recent = [];
  const waiting = new Set();
  const instance = randomUUID();
  let nextVisitor = 0, changes = 0;
  const version = now => instance + "." + changes + "." + Math.floor(now / minute);
  let currentDay, currentMinute, sinceHour;

  function last24Hours(now) {
    // Include the current minute and the preceding 1,439 minutes. Use IST
    // clock hours, splitting the two edge hours at the rolling cutoff.
    const from = now - 24 * hour + minute;
    const start = minuteIST(from);
    const firstHour = start.slice(0, 13);
    const end = minuteIST(now);
    const lastHour = end.slice(0, 13);
    const points = new Map();
    const byCountry = new Map();
    for (let time = from; ; time += hour) {
      const key = minuteIST(time).slice(0, 13);
      const label = key === firstHour ? start : key + ":00";
      const until = key === lastHour ? null : minuteIST(time + hour).slice(0, 13) + ":00";
      points.set(key, { label, until, visits: 0, views: 0 });
      if (key === lastHour) break;
    }
    const nextHour = points.get(firstHour).until;
    for (const row of hourly.iterate({ start, firstHour, lastHour, nextHour })) {
      const point = points.get(row.period);
      point.visits += row.visits;
      point.views += row.views;
      if (row.visits) byCountry.set(row.country, (byCountry.get(row.country) || 0) + row.visits);
    }
    const countries = Array.from(byCountry, ([country, visits]) => ({ country, visits }))
      .sort((a,b) => b.visits - a.visits || a.country.localeCompare(b.country));
    return {
      range: "24h", today: end.slice(0,10), start, end, since: sinceHour,
      points: Array.from(points.values()), countries,
    };
  }

  function maintain(now) {
    const time = minuteIST(now);
    const today = time.slice(0, 10);
    if (!sinceHour) {
      startTracking.run(time);
      sinceHour = readStart.get().started;
    }
    if (currentMinute !== time) {
      if (currentMinute?.slice(0,13) !== time.slice(0,13)) {
        const cutoff = minuteIST(now - 24 * hour).slice(0,13);
        trim.run("minute", cutoff);
        trim.run("hour", cutoff);
      }
      currentMinute = time;
      cache.delete("24h");
    }
    if (currentDay !== today) {
      const cutoff = buckets(today, "5y")[0];
      trim.run("day", cutoff + "-01");
      trim.run("month", cutoff);
      currentDay = today;
      cache.clear();
    }
    // Insertion order is also last seen order. Don't scan all sessions per pulse.
    maintainSessions(now);
    return today;
  }
  const sweep = setInterval(() => maintainSessions(clock()), minute).unref();
  function maintainSessions(now) {
    while (recent.length && now - recent.at(-1).time >= minute) recent.pop();
    for (const [id, { seen }] of browsers) {
      if (now - seen < 30 * minute) break;
      browsers.delete(id);
    }
  }
  return {
    close() {
      clearInterval(sweep);
      for (const finish of waiting) finish();
      db.close();
    },
    record({ id, country, event, page = "store" }) {
      const now = clock();
      const today = maintain(now);
      const prior = browsers.get(id);
      const fresh = !prior;
      const visitor = prior?.visitor ?? ++nextVisitor;
      const changed = fresh || event === "view";
      if (changed) {
        increment.run({ day: today, time: currentMinute, country, visits: Number(fresh) });
        cache.clear();
        changes++;
        // Only the most recent minute of page opens, without browser IDs.
        recent.unshift({ visitor, country, page, time: now, fresh });
        if (recent.length > 30) recent.pop();
      }
      browsers.delete(id);
      if (browsers.size >= 100000) browsers.delete(browsers.keys().next().value);
      browsers.set(id, { seen: now, visitor });
      if (changed) for (const finish of waiting) finish();
    },
    // Wake an authenticated dashboard immediately on a page open. If nothing
    // changed, still update the rolling count within one five-second cycle.
    waitForView(after, updated, res) {
      if (after !== version(clock()) || waiting.size >= 100) return;
      return new Promise(resolve => {
        function finish() {
          clearTimeout(timer);
          waiting.delete(finish);
          res.off("close", finish);
          resolve();
        }
        // Include time already spent between requests in the five-second budget.
        const elapsed = Math.max(0, clock() - (Number(updated) || clock()));
        const timer = setTimeout(finish, Math.max(0, 4750 - elapsed));
        waiting.add(finish);
        res.once("close", finish);
      });
    },
    live() {
      const now = clock();
      maintainSessions(now);
      let active = 0;
      for (const { seen } of browsers.values()) if (now - seen < minute) active++;
      return { active, updated: now, version: version(now), recent: recent.slice() };
    },
    report(range) {
      const now = clock();
      const today = maintain(now);
      if (cache.has(range)) return cache.get(range);
      if (range === "24h") {
        const report = last24Hours(now);
        cache.set(range, report);
        return report;
      }
      const labels = buckets(today, range);
      const args = [labels[0].length === 7 ? "month" : "day", labels[0], labels.at(-1)];
      const totals = series.all(...args);
      const byDate = new Map(totals.map(row => [row.label, row]));
      const result = {
        range, today, since: first.get().day,
        points: labels.map(label => byDate.get(label) || { label, visits: 0, views: 0 }),
        countries: countries.all(...args),
      };
      cache.set(range, result);
      return result;
    },
  };
}

const message = z.object({
  id: z.string().uuid(),
  country: z.string().regex(/^[A-Z]{2}$/),
  event: z.enum(["view", "pulse"]),
  page: z.enum(["store", "contact", "terms", "privacy", "shipping", "refund", "not-found"]).optional(),
}).strict();

export function mountTraffic(app, config) {
  let tracker;
  // Open lazily. A full disk or unavailable analytics must not stop the store.
  app.locals.traffic = () => {
    if (!tracker) {
      const file = config.databasePath === ":memory:" ? ":memory:" : config.databasePath + ".traffic.sqlite";
      const db = new Database(file);
      try { tracker = createTraffic(db); }
      catch (error) { db.close(); throw error; }
    }
    return tracker;
  };
  const limit = rateLimit({ windowMs: minute, limit: 180, legacyHeaders: false, standardHeaders: true });
  const allowed = config.nodeEnv === "production"
    ? /^https:\/\/(?:(?:www\.)?keshavwithvelo\.in|keshavwithvelo\.pages\.dev)$/
    : /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/;
  app.post("/api/traffic", limit, express.text({ type: "text/plain", limit: 512, inflate: false }), (req, res) => {
    if (!allowed.test(req.get("origin"))) return res.sendStatus(403);
    let event;
    try { event = message.parse(JSON.parse(req.body)); }
    catch { return res.sendStatus(400); }
    try {
      app.locals.traffic().record(event);
      res.status(204).end();
    } catch {
      res.sendStatus(503);
    }
  }, (_error, _req, res, _next) => res.sendStatus(400));
  return () => tracker?.close();
}

// Mounted only behind the existing admin authentication middleware.
export async function trafficReport(req, res) {
  res.set("Cache-Control", "private, no-store");
  const range = req.query.range ?? "5y";
  if (!ranges.has(range)) return res.status(400).json({ error: "Invalid reporting period." });
  try {
    const traffic = req.app.locals.traffic();
    if (req.path.startsWith("/traffic/live")) {
      await traffic.waitForView(req.query.after, req.query.updated, res);
      if (!res.destroyed) res.json(traffic.live());
      return;
    }
    const sample = req.app.locals.sampleTraffic;
    const selected = sample && req.query.sample === "1" ? sample : traffic;
    res.json({ ...selected.report(range), demo: !!sample, sample: selected !== traffic });
  } catch {
    res.status(503).json({ error: "Traffic reports are temporarily unavailable." });
  }
}
