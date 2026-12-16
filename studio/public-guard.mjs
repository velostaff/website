import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const previews = JSON.parse(fs.readFileSync(new URL("./preview-integrity.json", import.meta.url)));
const proxy = /^assets\/tabs\/(?:(?:library|hover\d+)\.webp|audition\.m4a)$/;
const privateData = [
  /-----BEGIN (?:\w+ )*PRIVATE KEY-----|GOCSPX-[\w-]{12,}|sk-(?:proj-)?[\w-]{24,}/,
  /\b(?:JWT_SECRET|SUPPORT_AI_KEY|RAZORPAY_KEY_SECRET|MASTER_LICENSE_KEY|DOWNLOAD_API_KEY|RESEND_API_KEY|SMTP_PASS(?:WORD)?)\s*[:=]\s*["']?[\w.-]{8,}/i,
  /\b(?!XXXX-XXXX-XXXX-XXXX\b)[A-Z0-9]{4}(?:-[A-Z0-9]{4}){3}\b/,
  /(?:^|["'(\s])(?:file:\/\/\/|[a-z]:[\\/]|(?:\.{1,2}\/|\/)*(?:MAIN-KESHAVWITHVELO-EXTENSION|backend\/storage|extension\/(?:CSXS|jsx|overlays|SFX))\/)/i,
  /(?:sourceMappingURL=|<ExtensionManifest\b|#target\s+aftereffects)/i,
];

// A static origin needs the same independent release boundary as the dev server.
// Refuse an accidentally substituted original, even at an allowed public path.
export function checkPublicFile(name, source) {
  const reject = (why) => {
    throw Error("Public file blocked (" + why + "): " + name);
  };
  if (path.resolve(source) !== fs.realpathSync(source) || !fs.lstatSync(source).isFile())
    reject("not a regular local file");
  const fd = fs.openSync(source, "r");
  const head = Buffer.alloc(16);
  try {
    fs.readSync(fd, head, 0, head.length, 0);
  } finally {
    fs.closeSync(fd);
  }
  if (head.readUInt16LE(0) === 0x4b50 || head.toString("ascii").startsWith("SQLite format"))
    reject("archive or database");
  if (proxy.test(name)) {
    const hash = createHash("sha256").update(fs.readFileSync(source)).digest("hex");
    if (hash !== previews[name]) reject("unapproved library data, rerun studio/samplers.cjs");
  }
  if (/\.(html|js|css|php|svg|txt)$/i.test(name)) {
    const code = fs.readFileSync(source, "utf8");
    if (privateData.some((pattern) => pattern.test(code))) reject("sensitive data or private source");
    if (name === "panel-library.js" && /[\\/]|[.](mp4|mov|wav|m4v|gif|mp3|png|jpg)"/i.test(code))
      reject("source media paths");
  }
}
