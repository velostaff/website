const { chromium } = require("playwright-core");
const fs = require("fs"),
  path = require("path"),
  os = require("os"),
  { pathToFileURL } = require("url");
const out = path.join(os.tmpdir(), "kwv-store-test", "cuts");
fs.mkdirSync(out, { recursive: true });
const base = process.env.VELO_LEGACY
  ? path.resolve(process.env.VELO_LEGACY).replaceAll("\\", "/") + "/"
  : "C:/Program Files (x86)/Common Files/Adobe/CEP/extensions/KESHAVWITHVELO-Legacy/";
const source = (name) => fs.readFileSync(path.join(base, name), "utf8");
const dirs = {};
function readNames(folder) {
  const names = fs.readdirSync(path.join(base, folder), { withFileTypes: true });
  dirs["/" + folder.toLowerCase()] = names.map((n) => n.name);
  names
    .filter((n) => n.isDirectory() && !n.isSymbolicLink())
    .forEach((n) => readNames(folder + "/" + n.name));
}
readNames("presets");
module.exports = async function withLegacyPanel(scale, callback) {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 420, height: 730 }, deviceScaleFactor: scale });
    page.setDefaultTimeout(2600);
    page.on("pageerror", (e) =>
      console.log("Error", e.message.slice(0, 140), e.stack?.split("\n")[1]?.slice(-110)),
    );
    // Load the installed controls in an isolated browser. No live host, network, user project or credentials.
    let html = source("index.html").replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
    const head = pathToFileURL(base).href;
    await page.route("**/*", (r) => {
      const url = r.request().url();
      if (r.request().resourceType() === "document")
        return r.fulfill({ contentType: "text/html; charset=utf-8", body: html });
      if (
        url.startsWith(head) &&
        ["font", "image", "media", "stylesheet"].includes(r.request().resourceType())
      )
        return r.continue();
      r.abort();
    });
    await page.addInitScript(
      ({ dirs, base }) => {
        window.csInterface = null;
        window.SystemPath = { EXTENSION: "extension" };
        window.CSInterface = class {
          getSystemPath() {
            return base.replace(/\/$/, "");
          }
          evalScript() {}
          addEventListener() {}
          getHostEnvironment() {
            return { appName: "AEFT", appVersion: "17.7" };
          }
          getExtensionID() {
            return "local.demo";
          }
        };
        window.cep = {
          fs: {
            readdir: (folder) => {
              const data =
                dirs[
                  folder
                    .replaceAll("\\", "/")
                    .toLowerCase()
                    .split("keshavwithvelo-legacy")
                    .pop()
                    .replace(/\/$/, "")
                ];
              return data ? { err: 0, data } : { err: 3 };
            },
            stat: () => ({ err: 3 }),
            readFile: () => ({ err: 3 }),
            makedir: () => ({ err: 3 }),
          },
        };
      },
      { dirs, base },
    );
    await page.goto(head + "index.html");
    await page.addStyleTag({
      content:
        "*{transition:none!important;scrollbar-width:none!important}*::-webkit-scrollbar{display:none}body{background:#030303!important}#projectTimerValue{visibility:hidden}",
    });
    for (const file of ["text-panel", "captionStylePresets", "captionStyleEngine", "main"]) {
      let src = source("js/" + file + ".js");
      if (file === "main")
        src = src.replace(
          "    function renderAutoCaptionDraft() {",
          "    window.demoProgress = p => {setVideoDownloaderProgress(p, p===100?'Complete':'Downloading');setVideoDownloaderStatus(p===100?'Saved velo-400x.mp4':'Downloading velo-400x.mp4',false)}; window.demoTranscript = captions => {autoCaptionDraft=captions;renderAutoCaptionDraft()};\n    function renderAutoCaptionDraft() {",
        );
      await page.addScriptTag({ content: src });
    }
    await page.evaluate(() => document.dispatchEvent(new Event("DOMContentLoaded")));
    const wait = (ms) => page.waitForTimeout(ms);
    const tap = async (sel) =>
      page
        .locator(sel)
        .first()
        .evaluate((el) => el.click());
    const tab = async (name) => {
      await tap('[data-tab="tab-' + name + '"]');
      await wait(460);
    };
    await callback({ page, wait, tap, tab, out });
  } finally {
    await browser.close();
  }
};
