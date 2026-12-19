// Explicit public file list shared by the local preview and static deployment build.
import fs from "node:fs";
import { checkPublicFile } from "./studio/public-guard.mjs";
import path from "node:path";
import http from "node:http";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const files = new Set([
  "index.html",
  "404.html",
  "admin/index.html",
  "admin/admin.css",
  "admin/admin.js",
  "controls.js",
  "panel-samples.js",
  "panel-library.js",
  "navigation.js",
  "studio.css",
  "assets/tabs/audition.m4a",
  ...[
    "library",
    "hover0",
    "hover1",
    "hover2",
    "hover3",
    "hover4",
    ...[
      "quick",
      "folders",
      "graph",
      "notes",
      "social",
      "color",
      "effects",
      "saved",
      "projects",
      "download",
      "enhance",
      "media",
    ].map((k) => "p-" + k),
  ].map((k) => "assets/tabs/" + k + ".webp"),
  "admin.html",
  "admin.php",
  "terms.html",
  "privacy.html",
  "refund.html",
  "shipping.html",
  "contact.html",
  "styles.css",
  "preview.css",
  "script.js",
  "traffic.js",
  "admin/traffic-admin.js",
  "traffic-admin.js",
  "catalog.js",
  "preview.js",
  "motion.js",
  "panel-layout.js",
  "panel-ui.js",
  "panel-ui.css",
  "panel-motion.js",
  "panel-data.js",
  "assets/tabs/carousel.mp4",
  ...Array.from({ length: 21 }, (_, i) => "assets/type/" + i + ".mp4"),
  "community.js",
  "community.css",
  "admin.js",
  "admin.css",
  "favicon.ico",
  "favicon-48x48.png",
  "favicon-96x96.png",
  "favicon-192x192.png",
  "apple-touch-icon.png",
  ".well-known/apple-developer-merchantid-domain-association",
  ...[
    "inter.woff2",
    "inter-license.txt",
    "velo.svg",
    "workspace.webp",
    "motion.webp",
    "poster.webp",
    "velo-400x.mp4",
    "velo-web.mp4",
    "donate-paypal-qr.png",
    "donate-razorpay-qr.png",
  ].map((name) => "assets/" + name),
  ...[
    "quick",
    "srt",
    "text",
    "carousel",
    "overlays",
    "beat",
    "color",
    "glass",
    "beats",
    "silence",
    "audio",
    "mp3",
    "video",
  ].map((tab) => "assets/tabs/" + tab + ".webp"),
]);

const types = {
  m4a: "audio/mp4",
  mp4: "video/mp4",
  php: "text/html",
  html: "text/html",
  css: "text/css",
  js: "text/javascript",
  woff2: "font/woff2",
  txt: "text/plain",
  svg: "image/svg+xml",
  png: "image/png",
  webp: "image/webp",
  ico: "image/x-icon",
};
function source(name) {
  if (name.startsWith("admin/")) return path.join(root, "backend", name);
  if (name === "traffic-admin.js" || name === "admin.js" || name === "admin.css") return path.join(root, "backend/admin", name);
  return path.join(root, name);
}
for (const name of files) checkPublicFile(name, source(name));
const dist = path.join(root, "dist");
const invoked = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked && process.argv.includes("--build")) {
  // Pages checks out the repository into a fresh workspace. Never publish the repo root.
  const pages = process.argv.includes("--pages") || process.env.CF_PAGES === "1";
  if (pages) files.delete("assets/velo-400x.mp4");
  fs.mkdirSync(dist, { recursive: true });
  if (fs.lstatSync(dist).isSymbolicLink()) throw Error("dist must be a local directory");
  for (const entry of fs.readdirSync(dist, { recursive: true, withFileTypes: true })) {
    const file = path.relative(dist, path.join(entry.parentPath, entry.name)).replaceAll("\\", "/");
    if (
      entry.isSymbolicLink() ||
      (!entry.isDirectory() && (!files.has(file) || fs.statSync(path.join(dist, file)).nlink > 1))
    ) {
      throw Error("Unexpected file in dist. Use a clean output folder before publishing: " + file);
    }
  }
  for (const name of files) {
    if (pages && fs.statSync(source(name)).size > 24 * 1024 * 1024)
      throw Error("Public file exceeds the storefront upload budget: " + name);
    const target = path.join(dist, name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    if (pages && name === "index.html") {
      const markup = fs.readFileSync(source(name), "utf8");
      fs.writeFileSync(target, markup.replaceAll("assets/velo-400x.mp4?v=studio7", "assets/velo-web.mp4?v=2"));
    } else fs.copyFileSync(source(name), target);
    checkPublicFile(name, target);
  }
  console.log("Built " + files.size + " public files in dist/");
} else if (invoked) {
  const port = Number(process.env.STORE_PORT || 8080);
  const useLocalhost = port === 8081;
  const host = useLocalhost ? "localhost" : "127.0.0.1";
  createPreview(Number(process.env.STORE_API_PORT || 4000), { useLocalhost }).listen(
    port,
    "127.0.0.1",
    () => console.log("Store preview http://" + host + ":" + port),
  );
}

export function createPreview(apiPort = 4000, { useLocalhost = false } = {}) {
  if (!Number.isInteger(apiPort) || apiPort < 1 || apiPort > 65535) throw Error("Invalid local API port");
  return http.createServer((req, res) => {
    const url = req.url.split("?")[0];
    // The Google Web client allows localhost for the chat preview. Keep old IP
    // bookmarks working, including #support-chat and #account. Never redirect APIs or files.
    if (
      useLocalhost &&
      req.headers.host === "127.0.0.1:" + req.socket.localPort &&
      (url === "/" || url === "/index.html") &&
      (req.method === "GET" || req.method === "HEAD")
    ) {
      return res
        .writeHead(302, {
          Location: "http://localhost:" + req.socket.localPort + req.url,
          "Cache-Control": "no-store",
        })
        .end();
    }
    if (url === "/admin") return res.writeHead(302, { Location: "/admin/" }).end();
    const file = url === "/" ? "index.html" : url === "/admin/" ? "admin/index.html" : url.slice(1);
    if (!["GET", "HEAD"].includes(req.method) || !files.has(file)) {
      res.writeHead(404).end();
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader(
      "Content-Type",
      (types[path.extname(file).slice(1)] || "application/octet-stream") +
        (/\.(html|php|css|js|txt)$/.test(file) ? "; charset=utf-8" : ""),
    );
    const location = source(file);
    if (!fs.existsSync(location)) {
      res.writeHead(404).end();
      return;
    }
    try {
      checkPublicFile(file, location);
    } catch {
      res.writeHead(404).end();
      return;
    }
    // Multiple independent development or test servers may run side by side.
    // Only substitute local URLs. The deployment build never uses this branch.
    if (apiPort !== 4000 && ["community.js", "script.js", "traffic.js", "admin/admin.js", "admin.js"].includes(file)) {
      const code = fs
        .readFileSync(location, "utf8")
        .replace(/http:\/\/(localhost|127\.0\.0\.1):4000\b/g, "http://$1:" + apiPort);
      res.setHeader("Content-Length", Buffer.byteLength(code));
      res.end(req.method === "HEAD" ? undefined : code);
      return;
    }
    const size = fs.statSync(location).size;
    const range = req.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
    res.setHeader("Accept-Ranges", "bytes");
    let start = 0,
      end = size - 1;
    if (range) {
      start = Number(range[1]);
      end = range[2] ? Math.min(end, Number(range[2])) : end;
      if (start > end) {
        res.writeHead(416, { "Content-Range": "bytes */" + size }).end();
        return;
      }
      res.statusCode = 206;
      res.setHeader("Content-Range", "bytes " + start + "-" + end + "/" + size);
    }
    res.setHeader("Content-Length", end - start + 1);
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    fs.createReadStream(location, { start, end })
      .on("error", () => res.destroy())
      .pipe(res);
  });
}
