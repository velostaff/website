// Exercise the storefront without contacting real APIs or downloading a release.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createPreview } from "../store.mjs";

const { chromium } = createRequire(new URL("../backend/package.json", import.meta.url))("playwright-core");
const server = createPreview();
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const site = "http://localhost:" + server.address().port;
const api = "http://localhost:4000/api/";
const legacy = api + "download-link?token=test-legacy";
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage({ acceptDownloads: true });
  page.setDefaultTimeout(6000);
  const requests = [];
  let driveUrl, denied = false;
  await page.route("**/*", (route) => {
    const url = route.request().url();
    if (url.startsWith(site + "/")) return route.continue();
    if (url.startsWith("https://drive.google.com/")) return route.fulfill({ status: 204 });
    if (url === legacy)
      return route.fulfill({
        headers: { "Content-Disposition": 'attachment; filename="test.zip"' },
        contentType: "application/zip",
        body: "fixture",
      });
    if (!url.startsWith(api)) return route.abort();
    const path = url.slice(api.length);
    const reply = (json, status = 200) =>
      route.fulfill({
        status, json,
        headers: { "Access-Control-Allow-Origin": site, "Access-Control-Allow-Credentials": "true" },
      });
    if (path === "customer-login")
      return reply({ customer: { email: "buyer@example.test", licenseStatus: "Verified" } });
    if (path.startsWith("customer-download/")) {
      requests.push(path);
      if (denied) return reply({ reason: "License unavailable" }, 403);
      if (path === "customer-download/drive") return reply({ driveUrl });
      if (path === "customer-download/legacy") return reply({ downloadUrl: legacy });
    }
    return reply({}, 404);
  });
  await page.goto(site, { waitUntil: "domcontentloaded" });
  await page.locator(".login").first().click();
  await page.fill('#loginForm [name="email"]', "buyer@example.test");
  await page.fill('#loginForm [name="licenseKey"]', "temporary-fixture-only");
  await page.click("#loginForm button[type=submit]");
  await page.waitForSelector("#downloads");
  assert.doesNotMatch(await page.innerText("#downloads"), /google drive/i);
  const current = page.getByRole("button", { name: "Download for AE 2023–2027" });
  const download = async (button) => {
    const [file] = await Promise.all([page.waitForEvent("download"), button.click()]);
    assert.equal(await file.failure(), null);
    return file.url();
  };
  assert.equal(await download(page.getByRole("button", { name: "Download for AE 2019–2022" })), legacy);
  const drive = "https://drive.google.com/";
  const pages = [
    "file/d/demo_file-1/view?usp=sharing&resourcekey=test-key",
    "open?id=demo_file-1&resourcekey=test-key",
    "drive/folders/demo?usp=sharing",
    "drive/u/0/folders/demo",
    "uc?export=download&id=demo_file-1&resourcekey=test-key",
  ];
  for (const path of pages) {
    driveUrl = drive + path;
    const [request] = await Promise.all([
      page.waitForRequest((r) => r.isNavigationRequest() && r.url().startsWith(drive)),
      current.click(),
    ]);
    const expected = path.startsWith("uc?") ? "file/d/demo_file-1/view?resourcekey=test-key" : path;
    assert.equal(request.url(), drive + expected);
  }
  for (const invalid of [drive + "uc?id=bad/path", "https://drive.google.com.invalid/file/d/demo"]) {
    driveUrl = invalid;
    await current.click();
    await page.waitForSelector("#loginStatus:text('Download unavailable')");
  }
  denied = true;
  await current.click();
  await page.waitForSelector("#loginStatus:text('License unavailable')");
  assert.deepEqual(requests, ["customer-download/legacy", ...Array(pages.length + 3).fill("customer-download/drive")]);
  console.log("PASS · legacy download, Drive file and folder pages, license denial and invalid URLs");
} finally {
  await browser.close();
  server.close();
}
