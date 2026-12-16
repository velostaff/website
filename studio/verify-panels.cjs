// Run with store.mjs on port 8080. Browser-only checks, no checkout or host calls.
const { chromium } = require("playwright-core"),
  assert = require("node:assert/strict"),
  fs = require("node:fs");
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    for (const mobile of [false, true]) {
      const errors = [];
      const page = await browser.newPage({
        viewport: mobile ? { width: 390, height: 844 } : { width: 1480, height: 1000 },
        isMobile: mobile,
        hasTouch: mobile,
      });
      page.on("pageerror", (e) => errors.push(e.message));
      page.setDefaultTimeout(5100);
      await page.goto(process.env.STORE_URL || "http://127.0.0.1:8080/");
      // The same AE chrome must stay clear of selection paths on every surface.
      await page.waitForFunction(
        () =>
          document.querySelector(".ae-frame")?.getContext("2d").getImageData(0, 631, 1, 1).data[0] === 25,
      );
      const views = await page.locator(".ae-frame").evaluateAll((frames) =>
        frames.map((frame) => {
          const ctx = frame.getContext("2d");
          const clean = (x, y, w, h) =>
            ctx.getImageData(x, y, w, h).data.every((v, i) => i % 4 === 3 || v === 35);
          return (
            clean(324, 53, 122, 555) &&
            clean(1406, 53, 123, 555) &&
            clean(446, 53, 960, 7) &&
            clean(446, 600, 960, 8)
          );
        }),
      );
      assert.deepEqual(views, [true, true, true]);
      const spacing = await page.evaluate(() => {
        const canvas = document.createElement("canvas");
        canvas.width = 720;
        canvas.height = 405;
        const ctx = canvas.getContext("2d");
        const placements = [];
        const fill = ctx.fillText.bind(ctx);
        ctx.fillText = (glyph, x, y) => {
          placements.push({ glyph, x, end: x + ctx.measureText(glyph).width });
          fill(glyph, x, y);
        };
        VeloMotion.paint(ctx, "text", 0.92);
        return {
          word: placements.map((letter) => letter.glyph).join(""),
          gaps: placements.slice(1).map((letter, i) => letter.x - placements[i].end),
        };
      });
      assert.equal(spacing.word, "MOTION");
      assert.ok(spacing.gaps.every((gap) => Math.abs(gap) < 9));
      const loc = page.locator(mobile ? "#preview" : "#workflow");
      // Stop the idle 3D rotation while Playwright resolves small click targets.
      const pause = loc.getByRole("button", { name: "Pause panel motion" });
      if (await pause.count()) await pause.click();
      const control = (k) =>
        loc
          .locator('[data-id="' + k + '"]')
          .first()
          .click();
      const get = (key) => loc.getByRole("button", { name: key, exact: true });
      const hit = (name) => (mobile ? get(name).tap() : get(name).click());
      const title = () => loc.locator(".readout b").textContent();
      await control("text");
      await hit("Apple Liquid Glass");
      await loc.getByLabel("Width", { exact: true }).fill("680");
      await loc.getByLabel("Height", { exact: true }).fill("320");
      for (const shape of [
        "Circle",
        "Rectangle",
        "Square",
        "Triangle",
        "Oval",
        "Pentagon",
        "Hexagon",
        "Star",
        "Diamond",
        "Cylinder",
      ]) {
        await hit(shape);
        assert.ok((await title()).endsWith(shape));
      }
      assert.match(await loc.locator(".readout p").textContent(), /680 × 320/);
      await hit("3D Extruder Settings");
      await loc.getByLabel("Depth", { exact: true }).fill("45");
      await hit("Save");
      await hit("3D Extruder");
      assert.match(await loc.locator(".readout p").textContent(), /45/);
      await hit("Value Settings");
      await loc.getByLabel("After", { exact: true }).fill("%");
      await hit("Save");
      await hit("Value Counter");
      await hit("Value Settings");
      await control("quick");
      await control("text");
      await hit("Preset");
      if (!mobile) await get("Bounce Animation").hover();
      await hit("Bounce Animation");
      await page.waitForFunction(() =>
        [...document.querySelectorAll(".kw-display video")].some((v) => v.currentTime > 0),
      );
      await hit("Auto Beat Marker");
      await loc.getByLabel("beatIntensity").selectOption("Detailed");
      await hit("Generate Beat Markers");
      for (const [panel, b] of [
        ["Silence Detect", "Detect Silence"],
        ["Audio Cleaner", "Noise Remover"],
        ["MP4 to MP3 Converter", "Convert to MP3"],
        ["Video Format Converter", "Convert video"],
      ]) {
        await hit(panel);
        await hit(b);
      }
      await control("carousel");
      for (const name of await page.evaluate(() => PanelMotion.names)) {
        await hit(name);
        assert.ok((await title()).endsWith(name));
      }
      assert.ok(await loc.locator(".kw-grid video").evaluate((el) => el.currentTime > 0));
      await control("srt");
      await hit("Auto");
      if (mobile) {
        const pageEl = loc.locator(".kw-page");
        await pageEl.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
        await page.waitForTimeout(350);
        const client = await page.context().newCDPSession(page);
        const box = await pageEl.boundingBox();
        for (let i = 0; i < 16; i++) {
          await client.send("Input.dispatchTouchEvent", {
            type: i === 0 ? "touchStart" : "touchMove",
            touchPoints: [{ x: box.x + box.width * 0.38, y: box.y + box.height * 0.8 - i * 15 }],
          });
          await page.waitForTimeout(16);
        }
        await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        await client.detach();
        assert.ok(
          await pageEl.evaluate((el) => el.scrollTop > 110),
          "The panel should scroll on a touch swipe",
        );
        await pageEl.evaluate((el) => (el.scrollTop = 0));
      }
      await loc.getByLabel("Language", { exact: true }).selectOption("English");
      await hit("Sentence");
      assert.equal(await loc.locator("input[type=range]").isVisible(), false);
      await hit("Phrase");
      await hit("Keshav Caption Styler");
      await loc.getByLabel("Styler animation").selectOption("Word by Word Fade");
      await hit("Generate Captions");
      await hit("Edit");
      await loc.getByLabel("Caption 1", { exact: true }).fill("A new intro");
      await hit("Done");
      await hit("Add to Comp");
      assert.match(await title(), /Luxury Gold/);
      const [download] = await Promise.all([page.waitForEvent("download"), hit("SRT")]);
      const srt = fs.readFileSync(await download.path(), "utf8");
      assert.match(srt, /A new intro/);
      assert.match(srt, /auto generated/);
      await hit("Delete Subs");
      await hit("Manual");
      await loc
        .locator("input[type=file]")
        .setInputFiles({ name: "demo.srt", mimeType: "application/x-subrip", buffer: Buffer.from(srt) });
      await hit("Add to Comp");
      assert.match(await title(), /Captions/);
      await control("quick");
      await control("btnSplit");
      assert.match(await title(), /Split/i);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      if (!mobile) {
        const reel = page.locator("#reel");
        await reel.scrollIntoViewIfNeeded();
        await page.waitForFunction(() => document.querySelector("#reel").readyState >= 2);
        assert.equal(await reel.evaluate((v) => v.duration), 218);
        await reel.evaluate((v) => (v.textTracks[0].mode = "hidden"));
        await page.waitForFunction(() => document.querySelector("#reel").textTracks[0]?.cues?.length >= 47);
        const chapters = await page.evaluate(() =>
          VeloMotion.chapters.map(([key]) => VeloMotion.starts[key]),
        );
        assert.equal(chapters.length, 21);
        for (const [index, start] of chapters.entries()) {
          const button = page.locator(".chapters button").nth(index);
          await button.click();
          await page.waitForFunction(
            ({ index, start }) => {
              const video = document.querySelector("#reel");
              return (
                video.readyState >= 2 &&
                !video.seeking &&
                Math.abs(video.currentTime - start) < 1.65 &&
                document.querySelectorAll(".chapters button")[index].classList.contains("current")
              );
            },
            { index, start },
          );
        }
        await page.locator("#features [data-dialog=film]").click();
        await page.waitForFunction(() => document.querySelector("#fullFilm").currentTime > 0);
        assert.equal(await page.locator("#fullFilm").evaluate((v) => v.duration), 218);
        await page.keyboard.press("Escape");
        console.log("Film playback and 21 chapter seeks passed");
      }
      assert.deepEqual(errors, []);
      console.log(mobile ? "Mobile touch" : "Desktop", "panel checks passed");
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
