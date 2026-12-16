// Run from the project root with the backend dependencies installed. No SMTP or API calls.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { buildPurchaseEmail } from "../backend/src/services/emailService.js";

const require = createRequire(new URL("../backend/package.json", import.meta.url));
const nodemailer = require("nodemailer");
const output = new URL("./email-review/", import.meta.url);
mkdirSync(output, { recursive: true });

const cover = readFileSync(new URL("../backend/src/services/400x-purchase-cover.jpg", import.meta.url));
const logo = readFileSync(new URL("../assets/velo.svg", import.meta.url)).toString("base64");
const sample = {
  name: "Aarav Mehta",
  email: "aarav@example.com",
  licenseKey: "DEMO-400X-TEST-ONLY",
  links: { legacy: "https://example.invalid/2019-2022", current: "https://example.invalid/2023-2027" },
};
const messages = {
  purchase: buildPurchaseEmail(sample),
  gift: buildPurchaseEmail({
    ...sample, gift: { from: "Ananya", message: "For your next short film. I can’t wait to see the first cut!" },
  }),
  replacement: buildPurchaseEmail({ ...sample, replacement: true }),
};

// Export actual multipart mail files for offline inspection, using an in-memory stream only.
const transport = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: "windows" });
const cid = messages.purchase.html.match(/src="cid:([^"]+)"/)[1];
const routes = new Map([["/", "index.html"]]);
for (const [name, message] of Object.entries(messages)) {
  const { message: buffer } = await transport.sendMail({
    from: "Keshav With Velo <preview@example.com>", to: sample.email, ...message,
    attachments: [{ filename: "400x-cover.jpg", cid, content: cover, contentType: "image/jpeg" }],
  });
  writeFileSync(new URL(name + ".eml", output), buffer);
  routes.set("/" + name + ".eml", name + ".eml");
}

const review = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Velo 400X · Email preview</title>
<style>
*{box-sizing:border-box}
body{margin:0;background:#f5f5f7;color:#17171a;font:14px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif}
header,nav,span{display:flex;align-items:center;gap:12px}
header{background:#141416;color:white;padding:13px 4vw;justify-content:space-between;flex-wrap:wrap}
nav{flex-wrap:wrap}
strong{font-size:16px;letter-spacing:-.4px}
select,a{font:inherit;font-weight:500;color:#fff;background:#2d2d32;border:1px solid #47474d;border-radius:18px;padding:7px 13px;cursor:pointer;text-decoration:none}
select:hover,a:hover{background:#44444a}
p{text-align:center;margin:14px 10px 0;color:#62626b;font-size:13px}
iframe{display:block;border:none;width:100%;margin:0 auto}
iframe.phone{max-width:390px;outline:1px solid #dddde1;border-radius:16px;margin:18px auto}
output{position:fixed;bottom:5vh;left:50%;transform:translateX(-50%);width:max-content;max-width:95%;padding:12px 20px;border-radius:18px;background:#141416;color:white;box-shadow:0 6px 24px #0002;text-align:center}
@media(max-width:560px){nav{gap:5px}select,a{font-size:12px;padding:7px}}
</style></head>
<body>
<header>
  <span><img alt="" width="34" src="data:image/svg+xml;base64,${logo}"><strong>Email preview</strong></span>
  <nav>
    <select aria-label="Email type" id="type"><option value="purchase">Purchase</option><option value="gift">Gift</option><option value="replacement">Replacement</option></select>
    <select aria-label="View" id="view"><option>Desktop</option><option>Mobile</option><option>Plain text</option></select>
    <a id="export" download>Save .eml</a>
  </nav>
</header>
<p>Sample details only · Downloads simulated · No email sent</p>
<iframe title="Email" sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"></iframe>
<output hidden></output>
<script>
const messages = ${JSON.stringify(messages).replaceAll("<", "\\u003c")};
const cover = 'data:image/jpeg;base64,${cover.toString("base64")}';
const type = document.querySelector("#type"), view = document.querySelector("#view");
const frame = document.querySelector("iframe"), toast = document.querySelector("output");
let timer, observer;
function render() {
  toast.hidden = true;
  const mail = messages[type.value];
  document.querySelector("#export").href = type.value + ".eml";
  frame.classList.toggle("phone",view.value === "Mobile");
  frame.onload = () => {
    const doc = frame.contentDocument;
    if (view.value === "Plain text") doc.querySelector("pre").textContent = mail.text;
    for (const a of doc.links) {
      a.rel = "noreferrer noopener";
      a.target = "_blank";
      if (a.hostname === "example.invalid") a.onclick = event => {
        event.preventDefault();
        toast.textContent = "Preview only · Download for After Effects " + a.pathname.slice(1).replace("-", "–");
        toast.hidden = false;
        clearTimeout(timer);
        timer = setTimeout(() => toast.hidden = true, 3200);
      };
    }
    observer?.disconnect();
    observer = new ResizeObserver(() => frame.style.height = Math.ceil(doc.body.getBoundingClientRect().height) + "px");
    observer.observe(doc.body);
  };
  frame.srcdoc = view.value === "Plain text"
    ? '<body style="margin:0;padding:25px"><pre style="margin:auto;line-height:1.6;white-space:pre-wrap;max-width:620px;overflow-wrap:anywhere"></pre></body>'
    : mail.html.replace("cid:${cid}", cover);
}
view.onchange = type.onchange = render;
render();
</script></body></html>`;
writeFileSync(new URL("index.html", output), review);
console.log(fileURLToPath(new URL("index.html", output)));
if (process.argv.includes("--serve")) {
  createServer((req, res) => {
    const filename = routes.get(req.url);
    if (!filename || req.method !== "GET") return res.writeHead(404).end();
    res.writeHead(200, {
      "Content-Type": filename.endsWith(".eml") ? "message/rfc822" : "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    });
    res.end(readFileSync(new URL(filename, output)));
  }).listen(8092, "127.0.0.1", () => console.log("Review at http://127.0.0.1:8092/"));
}
