const fs = require("node:fs"),
  path = require("node:path"),
  sharp = require("sharp");
require("./legacy-panel.cjs")(3, async ({ page, wait, tap, tab, out }) => {
  const shot = async (name) => {
    await wait(185);
    const buf = await page.screenshot({ animations: "disabled" });
    fs.writeFileSync(path.join(out, name + ".png"), buf);
    await sharp(buf)
      .resize(370)
      .png()
      .toFile(path.join(out, name + "-s.png"));
  };
  await wait(400);

  const report = {};
  async function save(name, sel) {
    await shot(name);
    report[name] = await page.evaluate((s) => {
      const root = document.querySelector(s);
      const pos = (e) => [
        e.id || e.title || e.getAttribute("aria-label") || e.innerText?.trim().slice(0, 24),
        ...[e.getBoundingClientRect().x, e.getBoundingClientRect().y, e.offsetWidth, e.offsetHeight].map(
          Math.round,
        ),
      ];
      return [
        pos(root),
        ...Array.from(
          root.querySelectorAll(
            "button,select,input,[role=button],label[for=captionStyleEnabled],.apple-preset-row,.apple-preset-preview,.apple-section",
          ),
        )
          .filter((e) => e.offsetWidth && e.offsetHeight)
          .map((e) => pos(e)),
      ];
    }, sel);
    fs.writeFileSync(path.join(out, "ui.json"), JSON.stringify(report));
  }
  const set = async (sel, value) =>
    page.locator(sel).evaluate((el, v) => {
      el.value = v;
      for (const type of ["change", "input"]) el.dispatchEvent(new Event(type, { bubbles: true }));
    }, String(value));
  await page.setViewportSize({ width: 420, height: 1390 });
  await save("quick", "#tab-quick");
  await tab("text");
  await save("apple", "#tab-text");
  const names = {};
  await tap("#applePresetToggle");
  await save("preset", "#applePresetShell");
  for (const cat of ["TEXT", "EFFECTS", "SHAKE", "CC"]) {
    await tap('[data-preset-category="' + cat + '"]');
    await wait(250);
    names[cat] = await page.locator("#applePresetContent .apple-preset-row-label").allTextContents();
    if (cat !== "TEXT") await shot("cat" + cat);
  }
  await tap('[data-preset-category="TEXT"]');
  await wait(220);
  const preview = page.locator(".apple-preset-row").nth(6);
  await preview.hover();
  await wait(520);
  await shot("hoverText");
  await page.mouse.move(0, 0);
  fs.writeFileSync(path.join(out, "names.json"), JSON.stringify(names));
  await tap("#applePresetToggle");
  await tap("#appleLiquidToggle");
  await save("glass", "#appleLiquidShell");
  await set("#appleWidthNumber", 680);
  await set("#appleHeightNumber", 320);
  await shot("sized");
  await tap("#btnAppleExtrusionSettings");
  await save("depth", "#appleSettingsBody");
  await set("#appleSettingExtrusionDepth", 45);
  await shot("depth45");
  await tap("#btnAppleSettingsCancel");
  await tap("#btnAppleNumberSettings");
  await save("value", "#appleSettingsBody");
  await tap("#btnAppleSettingsCancel");
  await tap("#appleLiquidToggle");
  for (const [name, id] of Object.entries({
    beats: "appleBeat",
    silence: "appleSilence",
    audio: "appleAudioCleaner",
    mp3: "appleMp3Converter",
    video: "appleVideoConverter",
  })) {
    const head = "#" + id + "Shell .apple-section-head";
    await tap(head);
    if (name === "beats") {
      await page.evaluate(() => {
        const list = document.getElementById("beatAudioLayer");
        list.replaceChildren(new Option("Velo score.wav", "1"));
        document.querySelectorAll("#appleBeatShell *,#appleStatus").forEach((n) => {
          if (n.children.length === 0 && /scanning active comp/i.test(n.textContent))
            n.textContent = "Ready";
        });
      });
    }
    await save(name, "#" + id + "Shell");
    if (name === "beats") {
      await set("#beatIntensity", "High");
      await shot("detailed");
    }
    await tap(head);
  }
  await tab("srt");
  await save("manual", "#tab-srt");
  await tap("#btnSrtModeAuto");
  await wait(480);
  await save("auto", "#tab-srt");
  report.languages = await page.locator("#autoCaptionLanguage option").allTextContents();
  await tap("#autoCaptionLanguageCustom button");
  await save("lang", "#tab-srt");
  await tap("#autoCaptionLanguageCustom [role=option]");
  await shot("english");
  await tap('[data-auto-mode="sentence"]');
  await shot("sentence");
  await tap('[data-auto-mode="phrase"]');
  await set("#autoWordsPerCaption", 3);
  await shot("three");
  await set("#autoWordsPerCaption", 4);
  await tap("#captionStyleEnabled");
  await save("styled", "#tab-srt");
  await set("#captionAnimation", "wordfade");
  await shot("wordfade");
  await page.evaluate(() => {
    window.demoTranscript([
      { text: "Here is your", inPoint: 0 },
      { text: "auto generated", inPoint: 1.6 },
      { text: "caption", inPoint: 3.2 },
    ]);
    document.querySelector("#autoCaptionStatus").textContent = "Sample transcript · 3 captions";
  });
  await save("ready", "#tab-srt");
  await tap("#btnAutoEditTranscript");
  await shot("edit");
  await tap("#btnAutoEditTranscript");
  await tab("beat");
  await save("save", "#tab-beat");
  await page.evaluate(() => {
    for (const n of document.querySelectorAll(".comp-saver-tab-btn,.comp-saver-pane"))
      n.classList.toggle(
        "active",
        n.dataset.compSaverTab === "projects" || n.id === "compSaverProjectsPane",
      );
  });
  await shot("projects");
  await tab("color");
  await shot("gradient");
  const hitInfo = async (el) =>
    el.evaluate((b) => {
      const box = b.getBoundingClientRect();
      return [
        Math.round(box.x + box.width / 2),
        Math.round(box.y + box.height / 2),
        b.title,
        getComputedStyle(b).backgroundImage,
      ];
    });
  const colors = [];
  for (const [k, idx] of [0, 10, 17].entries()) {
    const tile = page.locator("#cocoGradientBoard .coco-gradient-box").nth(idx);
    colors.push(await hitInfo(tile));
    await tile.evaluate((e) => e.click());
    await shot("colour" + k);
  }
  console.log(colors);
  await tab("overlays");
  await save("overlay", "#tab-overlays");
  await tap("#btnOverlaySfx");
  await shot("sfx");
  await tab("carousel");
  await save("carousel", "#kwvCarouselProPanel");
  await tab("quick");
  await tap("#btnGraphPanel");
  await shot("graph");
  const graphs = [];
  for (const idx of [1, 3, 5]) {
    const b = page.locator(".graph-preset-btn").nth(idx);
    await b.evaluate((e) => e.click());
    await shot("graph" + idx);
    graphs.push([...(await hitInfo(b)), await page.locator("#graphCurvePath").getAttribute("d")]);
  }
  console.log(graphs.map((g) => g.slice(0, 2)));
  fs.writeFileSync(path.join(out, "choices.json"), JSON.stringify({ graphs, colors }));
  await tap("#btnGraphPanel");
  await tap("#btnAiHub");
  await shot("media");
  await tap("#btnAiVideoDownloaderTab");
  await shot("downloader");
  const link = "http://127.0.0.1:8080/assets/velo-400x.mp4";
  const poster = fs.readFileSync("assets/poster.webp").toString("base64");
  await page.evaluate(
    ({ link, poster }) => {
      document.querySelector("#videoDownloaderUrl").value = link;
      document.querySelector("#videoDownloaderPreview").classList.add("has-thumb");
      document.querySelector("#videoDownloaderThumb").src = "data:image/webp;base64," + poster;
    },
    { link, poster },
  );
  await shot("link");
  const result = await fetch(link);
  if (!result.ok) throw Error("Demo unavailable");
  const data = Buffer.from(await result.arrayBuffer());
  if (!data.equals(fs.readFileSync("assets/velo-400x.mp4"))) throw Error("Incomplete demo");
  for (const progress of [14, 48, 82, 100]) {
    await page.evaluate((p) => window.demoProgress(p), progress);
    await shot("download" + progress);
  }
  await tap("#btnAiEnhancerTab");
  await shot("enhancer");

  console.log("Controls", Object.keys(report).length);
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
