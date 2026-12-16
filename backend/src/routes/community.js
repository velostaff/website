import { supportEnabled, supportHandlers } from "../services/support.js";

import crypto from "node:crypto";
import express from "express";
import jwt from "jsonwebtoken";
import { OAuth2Client } from "google-auth-library";
import { z } from "zod";
import { db } from "../db/connection.js";
import { config } from "../config.js";
import { validate } from "../middleware/validate.js";
import { customerAccessSchema } from "../schemas.js";
import { hashLicenseKey } from "../utils/license.js";
import { authorizedLicense } from "../utils/downloadLink.js";
import { sendWithResend, sendWithSmtp } from "../services/emailService.js";

export const community = express.Router();
export const manageCommunity = express.Router();
const clientId = config.googleClientId;
const google = new OAuth2Client(clientId);
const preferences = z.object({ subscribed: z.boolean() });
// Only the account holder can change marketing consent.
const memberById = (sub) => db.prepare("SELECT email, subscribed FROM members WHERE sub=?").get(sub);
community.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
community.get("/config", (req, res) => res.json({ googleClientId: clientId, supportEnabled }));
community.post("/support", member, ...supportHandlers);
// Fetch the public invite only on demand. Keep the join link available during outages.
let communitySnapshot,
  refreshAfter = 0;
community.get("/discord", async (req, res) => {
  if (!communitySnapshot || Date.now() >= refreshAfter) {
    refreshAfter = Date.now() + 300000;
    communitySnapshot = fetch("https://discord.com/api/v10/invites/Yx5VaqPtFq?with_counts=true", {
      signal: AbortSignal.timeout(4000),
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((invite) => ({
        members: invite?.approximate_member_count,
        online: invite?.approximate_presence_count,
      }))
      .catch(() => ({}));
  }
  res.json(await communitySnapshot);
});
community.post(
  "/google",
  validate(z.object({ credential: z.string().min(20).max(10000) })),
  async (req, res, next) => {
    if (!clientId) return res.status(503).json({ error: "Google sign-in is not configured." });
    let profile;
    try {
      const ticket = await google.verifyIdToken({ idToken: req.body.credential, audience: clientId });
      profile = ticket.getPayload();
    } catch {
      return res.status(401).json({ error: "Google could not verify this sign-in." });
    }
    if (!profile?.sub || !profile.email || profile.email_verified !== true)
      return res.status(401).json({ error: "A verified email is required." });
    const email = profile.email.trim().toLowerCase();
    // These claims come from the verified Google token, never the request body.
    // Third-party Google accounts can use mailboxes that Google does not manage.
    if (!email.endsWith("@gmail.com") && !(typeof profile.hd === "string" && profile.hd.trim()))
      return res.status(403).json({ error: "Please use Gmail or a managed Google Workspace account." });
    try {
      db.prepare(
        `INSERT INTO members(sub,email,unsubscribe) VALUES (?,?,?)
      ON CONFLICT(sub) DO UPDATE SET email=excluded.email,
      subscribed=CASE WHEN email=excluded.email THEN subscribed ELSE 0 END`,
      ).run(profile.sub, email, crypto.randomBytes(32).toString("hex"));
    } catch (err) {
      if (err.code === "SQLITE_CONSTRAINT_UNIQUE")
        return res.status(409).json({ error: "Please contact support to update this address." });
      return next(err);
    }
    const token = jwt.sign({ sub: profile.sub, role: "member", googleEmail: email }, config.jwtSecret, {
      expiresIn: "4h",
      audience: "store-updates",
    });
    res.json({ token, expiresAt: jwt.decode(token).exp * 1000, ...memberById(profile.sub) });
  },
);
function member(req, res, next) {
  try {
    const claims = jwt.verify(req.get("authorization")?.replace(/^Bearer /, ""), config.jwtSecret, {
      audience: "store-updates",
      algorithms: ["HS256"],
    });
    if (
      claims.role !== "member" ||
      !claims.exp ||
      !claims.googleEmail ||
      memberById(claims.sub)?.email !== claims.googleEmail
    )
      throw Error();
    req.sub = claims.sub;
    req.expiresAt = claims.exp * 1000;
    next();
  } catch {
    res.status(401).json({ error: "Please sign in with Google again." });
  }
}
community.get("/me", member, (req, res) => res.json({ ...memberById(req.sub), expiresAt: req.expiresAt }));
community.post("/preferences", member, validate(preferences), (req, res) => {
  db.prepare("UPDATE members SET subscribed=? WHERE sub=?").run(+req.body.subscribed, req.sub);
  res.json({ ...memberById(req.sub), expiresAt: req.expiresAt });
});
community.get("/unsubscribe/:code", (req, res) => {
  if (!db.prepare("SELECT 1 FROM members WHERE unsubscribe=?").get(req.params.code))
    return res.sendStatus(404);
  res
    .set("Referrer-Policy", "no-referrer")
    .send(
      '<title>Velo updates</title><form method="post"><h1>Keshav With Velo</h1><button>Unsubscribe from product emails</button></form>',
    );
});
community.post("/unsubscribe/:code", (req, res) => {
  db.prepare("UPDATE members SET subscribed=0 WHERE unsubscribe=?").run(req.params.code);
  res.send("You are unsubscribed from Velo product emails.");
});
community.get("/reviews", (req, res) =>
  res.json(
    db
      .prepare(
        "SELECT name,city,comment,rating FROM reviews WHERE state='approved' ORDER BY id DESC LIMIT 24",
      )
      .all(),
  ),
);
const review = customerAccessSchema.extend({
  name: z.string().trim().min(2).max(32),
  city: z.string().trim().max(40),
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().min(8).max(500),
});
community.post("/reviews", validate(review), async (req, res, next) => {
  const { licenseKey, email, name, city, rating, comment } = req.body;
  try {
    const hash = hashLicenseKey(licenseKey);
    if (!(await authorizedLicense(hash, email)))
      return res.status(403).json({ error: "Check the activation email and full license key." });
    if (
      [name, city, comment].some(
        (s) =>
          s.includes("@") ||
          s
            .replace(/[^a-z0-9]/gi, "")
            .toLowerCase()
            .includes(licenseKey.replace(/[^a-z0-9]/gi, "").toLowerCase()),
      )
    )
      return res.status(400).json({ error: "Remove private details from public fields." });
    const result = db
      .prepare("INSERT OR IGNORE INTO reviews(license_hash,name,city,rating,comment) VALUES(?,?,?,?,?)")
      .run(hash, name, city, rating, comment);
    if (!result.changes)
      return res.status(409).json({ error: "This license has already submitted a review." });
    res.status(201).json({ state: "pending" });
  } catch (err) {
    next(err);
  }
});
manageCommunity.get("/reviews", (req, res) =>
  res.json(db.prepare("SELECT id,name,city,rating,comment,state FROM reviews ORDER BY id DESC").all()),
);
manageCommunity.post(
  "/reviews/:id",
  validate(z.object({ state: z.enum(["approved", "hidden"]) })),
  (req, res) => {
    db.prepare("UPDATE reviews SET state=? WHERE id=?").run(req.body.state, req.params.id);
    res.json({ ok: true });
  },
);

export const mailReady = !!(
  config.resend.apiKey ||
  (config.smtp.host && config.smtp.user && config.smtp.pass)
);
const campaignSchema = z.object({
  subject: z
    .string()
    .trim()
    .min(3)
    .max(110)
    .regex(/^[^\r\n]+$/),
  body: z.string().trim().min(5).max(4000),
  due: z.number().int().nonnegative().max(8640000000000000).optional(),
});
const escape = (s) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
function compose(subject, body, link) {
  return {
    cover: false,
    subject,
    text: subject + "\n\n" + body + "\n\nVisit https://keshavwithvelo.in\nUnsubscribe " + link,
    html: `<div style="font:16px/1.55 Arial;color:#19191c;max-width:540px;margin:auto;padding:32px"><b style="color:#d31030">KESHAV WITH VELO</b><h1 style="line-height:1.15">${escape(subject)}</h1><p>${escape(body).replaceAll("\n", "<br>")}</p><p><a style="color:#c61332" href="https://keshavwithvelo.in/">Visit the store →</a></p><small>Velo product updates · <a href="${escape(link)}">Unsubscribe</a></small></div>`,
  };
}
export function releaseMessage(edition, version, notes) {
  const years = edition === "legacy" ? "2019–2022" : "2023–2027";
  return {
    subject: "Velo 400X " + version + " is here",
    body:
      "For After Effects " +
      years +
      ". Sign in to the store with your license to download the update.\n\n" +
      String(notes || "")
        .trim()
        .slice(0, 1000),
  };
}
manageCommunity.post(
  "/campaigns/release-preview",
  validate(
    z.object({
      edition: z.enum(["legacy", "current"]),
      version: z
        .string()
        .regex(/^[0-9]+(?:\.[0-9]+)*$/)
        .max(40),
      notes: z.string().max(1000),
    }),
  ),
  (req, res) => {
    const { subject, body } = releaseMessage(req.body.edition, req.body.version, req.body.notes);
    res.json({ html: compose(subject, body, "#").html });
  },
);
export const queueLaunch = db.transaction(({ subject, body, due }) => {
  const id = db
    .prepare("INSERT INTO campaigns(subject,body,due) VALUES(?,?,?)")
    .run(subject, body, due || Date.now()).lastInsertRowid;
  return db
    .prepare("INSERT INTO campaign_mail(campaign,member) SELECT ?,sub FROM members WHERE subscribed=1")
    .run(id).changes;
});
manageCommunity.get("/campaigns", (req, res) =>
  res.json({
    mailReady,
    googleReady: !!clientId,
    count: db.prepare("SELECT COUNT(*) AS n FROM members WHERE subscribed=1").get().n,
    campaigns: db
      .prepare(
        `SELECT id,subject,due,COUNT(member) total,SUM(state='sent') sent,SUM(state='failed') failed,SUM(state='queued') queued FROM campaigns LEFT JOIN campaign_mail ON id=campaign GROUP BY id ORDER BY id DESC LIMIT 30`,
      )
      .all(),
  }),
);
manageCommunity.post("/campaigns/preview", validate(campaignSchema), (req, res) =>
  res.json({ html: compose(req.body.subject, req.body.body, "#").html }),
);
manageCommunity.post("/campaigns", validate(campaignSchema), (req, res) => {
  if (!mailReady) return res.status(503).json({ error: "Set up a mail provider before publishing." });
  res.status(201).json({ queued: queueLaunch(req.body) });
});
manageCommunity.post("/campaigns/:id/cancel", (req, res) => {
  db.prepare("UPDATE campaign_mail SET state='cancelled' WHERE campaign=? AND state='queued'").run(
    req.params.id,
  );
  res.json({ ok: true });
});
// Claim each address before sending. A process restart must never resend a claimed message.
let processing = false;
export async function deliverCampaigns() {
  if (processing || !mailReady) return;
  processing = true;
  try {
    const pending = db
      .prepare(
        `SELECT campaign,member,subject,body FROM campaign_mail JOIN campaigns ON campaign=id WHERE due<=? AND state='queued' ORDER BY due LIMIT 8`,
      )
      .all(Date.now());
    for (const { campaign, member, subject, body } of pending) {
      if (
        !db
          .prepare(
            "UPDATE campaign_mail SET state='sending' WHERE campaign=? AND member=? AND state='queued'",
          )
          .run(campaign, member).changes
      )
        continue;
      const recipient = db.prepare("SELECT * FROM members WHERE sub=? AND subscribed=1").get(member);
      let state = "skipped";
      if (recipient) {
        const link =
          config.publicBaseUrl.replace(/\/$/, "") + "/api/community/unsubscribe/" + recipient.unsubscribe;
        const mail = { email: recipient.email, ...compose(subject, body, link) };
        try {
          const result = await (config.resend.apiKey ? sendWithResend(mail) : sendWithSmtp(mail));
          state = result?.sent ? "sent" : "failed";
        } catch {
          state = "failed";
        }
      }
      db.prepare("UPDATE campaign_mail SET state=? WHERE campaign=? AND member=?").run(
        state,
        campaign,
        member,
      );
      if (recipient) await new Promise((r) => setTimeout(r, 600));
    }
  } finally {
    processing = false;
  }
}
