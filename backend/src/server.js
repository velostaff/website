import { app } from "./app.js";
import { config } from "./config.js";
import { recoverCaptures } from "./routes/publicRoutes.js";
import { recoverReplacements } from "./routes/replacements.js";
import { deliverCampaigns } from "./routes/community.js";

// Start background work only on the live listener. The deployment rehearsal
// loads the same routes without starting delivery, payment or email workers.
app.listen(config.port, config.nodeEnv === "production" ? undefined : "127.0.0.1", () => {
  console.log(`Licensing API running on http://localhost:${config.port}`);
  setInterval(
    () => recoverCaptures().catch((error) => console.error("Capture queue failed", error.message)),
    15000,
  ).unref();
  setInterval(
    () => recoverReplacements().catch(() => console.error("Replacement delivery queue unavailable")),
    15000,
  ).unref();
  setInterval(
    () => deliverCampaigns().catch((error) => console.error("Campaign queue failed", error.message)),
    10000,
  ).unref();
});
