import path from "path";
import express from "express";
import { storeCors } from "./middleware/storeCors.js";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { fileURLToPath } from "url";
import { config } from "./config.js";
import "./db/init.js";
import { community, deliverCampaigns } from "./routes/community.js";
import { publicRoutes, captureWebhook, recoverCaptures } from "./routes/publicRoutes.js";
import { recoverReplacements } from "./routes/replacements.js";
import { adminRoutes } from "./routes/adminRoutes.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();

app.set("trust proxy", 1);
app.use(
  helmet({
    contentSecurityPolicy: false,
  }),
);

app.use(storeCors(config));
app.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 220,
    standardHeaders: true,
    legacyHeaders: false,
  }),
);

app.post(
  "/api/razorpay/webhook",
  express.raw({ type: "application/json", limit: "512kb" }),
  captureWebhook,
);
setInterval(
  () => recoverCaptures().catch((error) => console.error("Capture queue failed", error.message)),
  15000,
).unref();
setInterval(()=>recoverReplacements().catch(()=>console.error("Replacement delivery queue unavailable")),15000).unref();
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));

app.use("/api/community", community);
setInterval(
  () => deliverCampaigns().catch((error) => console.error("Campaign queue failed", error.message)),
  10000,
).unref();
app.use("/api", (req, res, next) => {
  // Keep authenticated responses and temporary download URLs out of shared caches.
  res.set({ "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" });
  next();
});
app.use("/api", publicRoutes);
app.use("/api/admin", adminRoutes);
app.get(["/admin.js", "/admin.css"], (req, res) =>
  res.sendFile(path.join(__dirname, "../admin", path.basename(req.path))),
);
app.get(["/admin.php", "/admin.html"], (req, res) => {
  res.sendFile(path.join(__dirname, "../admin/index.html"));
});
app.use("/admin", express.static(path.join(__dirname, "../admin")));

app.use((req, res) => {
  res.status(404).json({ error: "Not found" });
});

app.use((error, req, res, next) => {
  console.error("API request failed", req.method, error.name, error.code || error.statusCode || 500);
  const statusCode = error.statusCode || 500;
  res.status(statusCode).json({
    error: statusCode === 500 ? "Internal server error" : error.message,
    message: config.nodeEnv === "production" ? undefined : error.message,
  });
});

app.listen(config.port, config.nodeEnv === "production" ? undefined : "127.0.0.1", () => {
  console.log(`Licensing API running on http://localhost:${config.port}`);
});
