// Node 22 and Playwright. Runs a disposable local API with a test Google provider.
// Does not read customer accounts, access a live Google account or send emails.
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const { createRequire } = require("node:module");
const { once } = require("node:events");
const fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const fromApi = createRequire(path.resolve(__dirname, "../backend/package.json"));
const express = fromApi("express");
const { OAuth2Client } = fromApi("google-auth-library");

(async () => {
  const before = process.cwd();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "velo-support-"));
  process.chdir(dir);
  Object.assign(process.env, {
    NODE_ENV: "test",
    DATABASE_PATH: "test.sqlite",
    GOOGLE_CLIENT_ID: "test-client",
    MONGODB_URI: "",
    SUPPORT_AI_KEY: "",
    ADMIN_EMAIL: "",
    ADMIN_PASSWORD: "",
  });
  const app = express();
  app.use(fromApi("cors")());
  app.use(express.json());
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { createPreview } = await import("../store.mjs");
  const store = createPreview(server.address().port);
  store.listen(0, "127.0.0.1");
  await once(store, "listening");
  const origin = "http://127.0.0.1:" + store.address().port;
  const fake = "local-google-test-credential";
  OAuth2Client.prototype.verifyIdToken = async ({ idToken, audience }) => {
    assert.equal(idToken, fake);
    assert.equal(audience, "test-client");
    return {
      getPayload: () => ({ email_verified: true, sub: "store-user", email: "store-user@gmail.com" }),
    };
  };
  let browser, db;
  try {
    await import("../backend/src/db/init.js");
    db = (await import("../backend/src/db/connection.js")).db;
    const { community } = await import("../backend/src/routes/community.js");
    let calls = 0;
    app.use("/api/community/support", (req, res, next) => {
      if (req.method === "POST") calls++;
      next();
    });
    app.use("/api/community", community);
    browser = await chromium.launch({ channel: "chrome", headless: true });
    for (const mobile of [false, true]) {
      const errors = [];
      const page = await browser.newPage({
        viewport: mobile ? { width: 360, height: 740 } : { width: 1440, height: 900 },
        isMobile: mobile,
        hasTouch: mobile,
      });
      page.setDefaultTimeout(5500);
      page.on("pageerror", (e) => errors.push(e.message));
      await page.route("https://accounts.google.com/gsi/client", (route) =>
        route.fulfill({
          contentType: "text/javascript",
          body:
            "window.google={accounts:{id:{initialize(o){window.onGoogle=o.callback},renderButton(n){const b=document.createElement('button');b.textContent='Sign in with Google';b.onclick=()=>window.onGoogle({credential:'" +
            fake +
            "'});n.replaceChildren(b)}}}}",
        }),
      );
      await page.goto(origin);
      const click = (selector) => page.locator(selector).first().click();
      const choose = async (name) => {
        await page.locator(".chat-options").getByRole("button", { name, exact: true }).click();
        await page.waitForSelector(".chat-log[aria-busy=false]");
      };
      const answer = () => page.locator(".chat-log p").last().innerText();
      const write = async (text) => {
        await page.locator("#chatRoom form input").fill(text);
        await click("#chatRoom form button");
        await page.waitForSelector(".chat-log[aria-busy=false]");
      };
      await click("#chatLauncher");
      await page.waitForSelector("#chatGoogle button");
      await click("#chatGate .local-google-help summary");
      assert.equal(await page.locator("#chatGate .local-google-help code").textContent(), origin);
      assert.equal(
        await page.locator("#chatGate .local-google-help a").getAttribute("href"),
        "https://console.cloud.google.com/auth/clients",
      );
      await click("#chatGate .local-google-help summary");
      assert.ok(await page.locator("#chatRoom").isHidden());
      await click("#chatGoogle button");
      await page.waitForSelector("#chatRoom:visible");
      assert.equal(await page.locator("#updateConsent").isChecked(), false);
      await choose("Missing email");
      assert.match(await answer(), /Before raising a ticket/);
      await choose("Gift email missing");
      assert.match(await answer(), /recipient/);
      await choose("Wrong email");
      assert.match(await answer(), /payment ID/);
      await choose("Check my delivery");
      assert.match(await answer(), /couldn’t match/);
      const count = calls;
      await write("here is my code 123456");
      assert.equal(calls, count);
      assert.ok(!(await page.locator(".chat-log").innerText()).includes("123456"));
      await write("Bhai mail nahi aayi");
      assert.match(await answer(), /spelling/);
      await choose("Checked spam");
      assert.match(await answer(), /replacement mat/);
      const rect = await page.locator("#supportChat").boundingBox();
      assert.ok(rect.x >= 0 && rect.y >= 0 && rect.x + rect.width <= page.viewportSize().width);
      if (process.env.CHAT_SHOT)
        await page
          .locator("#supportChat")
          .screenshot({ path: path.join(process.env.CHAT_SHOT, mobile ? "room-mobile.png" : "room.png") });
      await click("#supportChat header button");
      const launcher = page.locator("#chatLauncher");
      const checkClose = async () => {
        assert.equal(await launcher.evaluate((el) => el === document.activeElement), true);
        assert.equal(await launcher.evaluate((el) => getComputedStyle(el).outlineStyle), "none");
      };
      await checkClose();
      await page.keyboard.press("Enter");
      await page.waitForSelector("#chatRoom:visible");
      await page.keyboard.press("Escape");
      await checkClose();
      await click("#chatLauncher");
      await page.waitForSelector("#chatRoom:visible");
      assert.match(await answer(), /replacement mat/);
      await click("#chatLogout");
      assert.equal(await page.locator(".chat-log p").count(), 0);
      assert.equal(await page.evaluate(() => sessionStorage.getItem("velo.news")), null);
      await click("#chatGoogle button");
      await page.waitForSelector("#chatRoom:visible");
      db.prepare("DELETE FROM members").run();
      await page.locator("#chatRoom form input").fill("I need help");
      await click("#chatRoom form button");
      await page.waitForSelector("#chatGate:visible");
      assert.match(await page.locator("#chatStatus").innerText(), /expired/);
      assert.equal(await page.locator(".chat-log p").count(), 0);
      assert.deepEqual(errors, []);
      await page.close();
      console.log(
        mobile ? "Mobile" : "Desktop",
        "sign-in, guided replies, delivery, privacy, session expiry and sign-out verified.",
      );
    }
  } finally {
    await browser?.close();
    server.close();
    store.close();
    db?.close();
    process.chdir(before);
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
