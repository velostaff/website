// Local, read-only UI checks. No orders, ZIP uploads, messages or license changes.
const { chromium } = require("playwright-core"),
  assert = require("node:assert/strict");
const root = "http://127.0.0.1:8080/";
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const errors = [];
    for (const mode of ["desktop", "touch", ...(process.argv.includes("--admin") ? ["admin"] : [])]) {
      const touch = mode === "touch";
      const page = await browser.newPage({
        viewport: touch ? { width: 390, height: 844 } : { width: 1440, height: 900 },
        isMobile: touch,
        hasTouch: touch,
      });
      page.on("pageerror", (e) => errors.push(e.message));
      page.setDefaultTimeout(7500);
      const wait = (ms = 360) => page.waitForTimeout(ms),
        click = (sel) => page.locator(sel).first().click(),
        size = (width, height) => page.setViewportSize({ width, height });
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.goto(root, { waitUntil: "domcontentloaded" });
      if (mode !== "admin") {
        const opening = await page.evaluate(() => {
          const turns = document.getAnimations().filter((animation) => animation.id === "velo-opening-turn");
          return turns.map(({ effect }) => ({
            hero: effect.target.matches("#workflow .body3d"),
            poses: effect.getKeyframes().map((frame) => frame.transform),
            iterations: effect.getTiming().iterations,
          }));
        });
        assert.deepEqual(opening, [{ hero: true, poses: ["rotateY(0deg)", "rotateY(360deg)"], iterations: 1 }]);
        await page.waitForFunction(() => document.querySelector("#workflow .drift").classList.contains("moving"));
        assert.equal(
          await page.locator("#workflow .body3d").evaluate((node) => new DOMMatrix(getComputedStyle(node).transform).isIdentity),
          true,
        );
        console.log(mode, "single 360° opening turn and front-facing finish verified");
      }
      await page.evaluate(() => document.fonts.ready);
      await wait();
      if (mode === "desktop") {
        const lab = page.locator("#workflow"),
          orbit = lab.locator(".orbit"),
          area = lab.locator(".kw-page");
        const hit = (name) => lab.getByRole("button", { name, exact: true }).click();
        const tab = async (id) => {
          await lab
            .locator('[data-id="' + id + '"]')
            .first()
            .click();
          await wait(200);
        };

        // A pointer over the panel must never create a second floating tab label.
        const motion = lab.locator(".motion-toggle");
        const pose = () => lab.locator(".drift").evaluate((el) => getComputedStyle(el).transform);
        const initial = await pose();
        await page.waitForFunction(
          (initial) => getComputedStyle(document.querySelector("#workflow .drift")).transform !== initial,
          initial,
        );
        await motion.click();
        await lab.locator(".drift").evaluate((el) => el.getAnimations()[0].ready.then(() => true));
        const paused = await pose();
        await wait(320);
        assert.equal(await pose(), paused);
        assert.equal(await lab.locator(".panel-tabs button").count(), 7);
        for (const id of ["srt", "text", "carousel", "overlays"]) {
          await lab.locator('.panel-tabs [data-id="' + id + '"]').hover();
          assert.equal(await lab.locator(".tool-tip, .orbit [title]").count(), 0);
          assert.equal(await lab.locator(".spin-help span").textContent(), "Drag 360° · Tap any tool");
        }
        await motion.click();
        console.log("Panel motion, pause and hover labels checked");
        const title = () => lab.locator(".readout b").textContent();
        const pos = await orbit.boundingBox();
        await page.mouse.move(pos.x + 130, pos.y + 260);
        await page.mouse.wheel(0, 580);
        await wait();
        assert.ok(await area.evaluate((n) => n.scrollTop > 60));
        console.log("Quick scroll", await area.evaluate((n) => n.scrollTop), await title());
        await lab.getByLabel("Solid hex colour").fill("#21BFFF");
        await hit("Create Solid");
        assert.equal(await title(), "Solid layer");

        await tab("btnGraphPanel");
        for (const a of ["Speed Glide", "Fast In", "Soft Coast", "Whip |"]) {
          await hit(a);
          assert.equal(await lab.locator(".readout p").textContent(), a);
        }
        await hit("Save Graph");
        await lab.locator('button[aria-label="Speed Slot"]').first().click();
        await hit("APPLY TO AE");
        await hit("Close Graph Editor");
        await tab("color");
        assert.equal(await lab.locator(".swatches button").count(), 50);
        await hit("Apply gradient 1");
        await hit("Apply gradient 50");
        assert.equal(await title(), "Gradient");
        await tab("beat");
        await hit("SAVE ACTIVE COMP");
        await hit("AE PROJECTS");
        await hit("SAVE OPEN");
        await hit("EFFECTS");
        await hit("REFRESH");
        await tab("overlays");
        assert.equal(await lab.locator(".asset-card").count(), 691);
        await lab.locator(".asset-tree summary").first().click();
        await lab.locator(".asset-tree summary").nth(1).click();
        await lab.locator(".asset-card").first().hover();
        await wait();
        await lab.locator(".asset-card").first().click();
        await hit("SFX");
        assert.equal(await lab.locator(".sample-sound").count(), 667);
        await lab.locator(".asset-tree summary").first().click();
        await lab.locator(".sample-sound button").first().click();
        await tab("btnAiHub");
        await hit("DOWNLOADER");
        await hit("Use demo video");
        await hit("CLEAR");
        await hit("ENHANCER");
        await hit("EXPORT");
        await hit("BG REMOVER");
        await hit("IMPORT");
        await hit("Close AI Hub Modal");
        await tab("btnStickyNotes");
        await lab.getByLabel("Note", { exact: true }).fill("Velo");
        await hit("Close notes");
        await tab("btnKwvSocials");
        await hit("Close social links");
        await tab("quick");
        const prior = await title();
        await page.evaluate(() => {
          window.picks = 0;
          document.addEventListener("dragstart", () => window.picks++);
        });
        const x = pos.x + 160,
          y = pos.y + 210;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + 250, y + 126, { steps: 15 });
        await page.mouse.up();
        await wait();
        console.log("drag", await lab.locator(".body3d").evaluate((e) => e.style.transform));
        assert.equal(await page.evaluate(() => window.picks), 0);
        assert.equal(await title(), prior);
        await hit("Reset rotation");
        console.log("Checked controls");
        for (const n of await page.locator("nav > *").all()) {
          await n.hover();
          await wait(480);
          assert.ok(await page.locator(".nav-preview").isVisible());
          await page.waitForFunction(() => !document.querySelector(".nav-preview video").paused);
        }
        await page.keyboard.press("Escape");
        await wait();
        assert.ok(await page.locator(".nav-preview").isHidden());
        await page.route("https://accounts.google.com/gsi/client", (route) =>
          route.fulfill({
            contentType: "text/javascript",
            body: "window.google = {accounts:{id:{initialize(o){window.signIn=o.callback},disableAutoSelect(){},renderButton(n){n.innerHTML='<button id=googleTest>Sign in with Google</button>';n.firstChild.onclick=()=>window.signIn({credential:'sample-credential'})}}}}",
          }),
        );
        const sampleEmail = "test@example.com";
        const reply = (route, json) => route.fulfill({ json });
        await page.route("**/api/community/config", (r) => reply(r, { googleClientId: "sample-client" }));
        await page.route("**/api/community/google", (r) =>
          reply(r, { email: sampleEmail, token: "sample-session", subscribed: 0 }),
        );
        await page.route("**/api/community/preferences", (r) =>
          reply(r, { email: sampleEmail, subscribed: r.request().postDataJSON().subscribed }),
        );
        await click(".login");
        await click("#updateConsent");
        await click("#googleTest");
        await page.waitForSelector("#googleProfile:visible");
        await page.waitForSelector("#updateConsent:enabled");
        assert.ok(await page.locator("#updateConsent").isChecked());
        assert.equal(await page.locator("#googleProfile strong").textContent(), sampleEmail);
        await click("#logoutGoogle");
        assert.ok(await page.locator("#googleProfile").isHidden());
        await click("#accountRecovery");
        await page.waitForSelector("#replaceDetails:visible");
        await click(".reason-options label:last-child");
        const proof = page.locator("#replaceDetails [name=proof]");
        assert.equal(await proof.getAttribute("minlength"), "16");
        await click(".reason-options label:first-child");
        assert.equal(await proof.getAttribute("maxlength"), "4");
        await click("#replacementHelp summary");
        assert.ok(await page.locator("#replacementHelp a").isVisible());
        await page.keyboard.press("Escape");
        await click(".missing-nav");
        assert.ok(await page.locator("#replacementHelp a").isHidden());
        await page.keyboard.press("Escape");
        await click(".hero-actions [data-buy]");
        assert.equal(await page.locator("#buyTitle").textContent(), "Your order");
        await click("#regions label:last-child");
        assert.equal(await page.innerText("#orderTotal"), await page.innerText("#orderAmount"));
        console.log("Store checks passed");
      } else if (touch) {
        const client = await page.context().newCDPSession(page);
        const swipe = async (x, y, xx, yy) => {
          for (let i = 0; i <= 16; i++) {
            await client.send("Input.dispatchTouchEvent", {
              type: i ? "touchMove" : "touchStart",
              touchPoints: [{ x: x + (xx * i) / 16, y: y + (yy * i) / 16 }],
            });
            await wait(20);
          }
          await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
          await wait(330);
        };
        for (const name of ["workflow", "preview"]) {
          const root = page.locator("#" + name),
            orb = root.locator(".orbit");
          await orb.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
          await wait();
          assert.equal(
            await orb.locator(".drift").evaluate((el) => getComputedStyle(el).animationPlayState),
            "running",
          );
          const b = await orb.boundingBox(),
            x = b.x + b.width * 0.36,
            y = b.y + b.height * 0.75;
          const state = async () =>
            await root.evaluate((el) => [
              el.querySelector(".body3d").style.transform,
              el.querySelector(".kw-page").scrollTop,
              el.querySelector(".readout b").textContent,
            ]);
          const before = await state();
          console.log(name, b, before);
          await swipe(x, y, 0, -140);
          const scrolled = await state();
          console.log("vertical", scrolled);
          assert.equal(before[0], scrolled[0]);
          assert.ok(scrolled[1] > 80);
          assert.equal(before[2], scrolled[2]);
          await swipe(x, y - 115, 149, 0);
          const turned = await state();
          console.log("horizontal", turned);
          assert.ok(parseFloat(turned[0].split("rotateY(")[1]) > 90);
          await root.getByRole("button", { name: "Reset rotation" }).tap();
          await swipe(b.x + 134, b.y + 37, 0, 125);
          assert.ok(parseFloat((await state())[0].slice(8)) < -89);
        }
      } else {
        for (const addr of [
          root + "admin.php",
          root + "admin.html",
          "http://127.0.0.1:4000/admin/",
          root + "admin/",
        ]) {
          await page.goto(addr);
          await page.waitForSelector("#local:visible");
          assert.equal(
            await page.evaluate(() => getComputedStyle(document.body).color),
            "rgb(250, 250, 250)",
          );
          console.log(addr, "login ready");
        }
        await click("#local");
        await page.waitForSelector(".shortcuts");
        await wait();
        for (const route of [
          "Licenses/filter",
          "Replacements",
          "Licenses/manual-license",
          "Settings/tutorial",
          "Settings/maintenance",
          "Releases/versions",
          "Releases/upload",
          "Customers",
          "Activity",
        ]) {
          await click('.shortcuts [data-route="' + route + '"]');
          await page.waitForSelector("#workspace :is(form,article)");
          if (route === "Licenses/manual-license") {
            await page.waitForSelector('#licenseDialog form[data-path="manual-license"]');
            await page.keyboard.press("Escape");
          }
          await wait(100);
          console.log(
            route,
            await page.locator("#title").textContent(),
            await page.evaluate(() => document.activeElement.name || ""),
          );
          await click("nav [data-route=Overview]");
          await page.waitForSelector(".shortcuts");
        }
        await click("nav [data-route=Licenses]");
        await page.waitForSelector("[name=filter]");
        await page.reload();
        await page.waitForSelector("[name=filter]");
        await size(390, 844);
        await click("nav [data-route=Overview]");
        await page.waitForSelector(".shortcuts");
        await wait(400);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
        await click("#signout");
        await page.waitForSelector("#login");
        console.log("signout ok");
      }
      await page.close();
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
