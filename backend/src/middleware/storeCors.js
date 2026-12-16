import cors from "cors";

const preview = /^https:\/\/[a-f0-9]{8}\.keshavwithvelo\.pages\.dev$/;
const local = /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/;
const storePath =
  /^\/api\/(?:health|pricing|site-settings\/[\w-]+|checkout\/quote|razorpay\/order|purchase|customer-login|customer-download(?:\/(?:legacy|current|drive))?|replacements\/(?:request|order)|community\/(?:config|google|me|preferences|support|reviews|discord))\/?$/;

export function storeCors({ nodeEnv, frontendOrigins }) {
  const trusted = new Set([
    ...frontendOrigins,
    "https://api.keshavwithvelo.in",
    "https://keshavwithvelo.in",
    "https://keshavwithvelo.pages.dev",
    "https://www.keshavwithvelo.in",
    "https://website-0fny.onrender.com",
    "http://localhost:8080",
    "file://",
  ]);
  const normal = cors({ origin: true, credentials: true });
  const storefront = cors({
    origin: true,
    methods: ["GET", "POST"],
    allowedHeaders: ["Content-Type", "Authorization"],
  });
  return (req, res, next) => {
    res.vary("Origin");
    const origin = req.get("origin");
    // Direct clients, payment webhooks and the existing CEP panel do not have a web origin.
    if (!origin || origin === "null") return normal(req, res, next);
    if (nodeEnv === "production") {
      // Preview builds never get the admin API or cookie credentials.
      if (preview.test(origin)) {
        if (storePath.test(req.path)) return storefront(req, res, next);
      } else if (trusted.has(origin)) return normal(req, res, next);
    } else if (local.test(origin)) return normal(req, res, next);
    return res.status(403).set("Cache-Control", "no-store").json({ error: "Store origin not allowed." });
  };
}
