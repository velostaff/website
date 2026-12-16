// Collect only visual samples, positions and public labels from the installed AE 2020 panel.
const fs = require("fs"),
  sharp = require("sharp");
require("./legacy-panel.cjs")(2, async ({ page, tap, wait, tab }) => {
  const deck = {};
  async function controls(selector) {
    return page.locator(selector).evaluateAll((nodes) =>
      nodes.flatMap((b) => {
        const { x, y, width, height } = b.getBoundingClientRect();
        if (!width || !height || y < 0 || x < 0 || x > 420) return [];
        const name =
          b.title ||
          b.placeholder ||
          b.getAttribute("aria-label") ||
          b.innerText?.trim().slice(0, 36) ||
          b.id;
        return [[b.id || b.dataset.compSaverTab || name, name, ...[x, y, width, height].map(Math.round)]];
      }),
    );
  }
  async function snap(id, selector, y = 0, end = 730) {
    await wait(270);
    const data = await page.screenshot({
      clip: { x: 0, y, width: 420, height: end - y },
      animations: "disabled",
    });
    await sharp(data)
      .webp({ quality: 94 })
      .toFile("assets/tabs/p-" + id + ".webp");
    deck[id] = { y, end, buttons: selector ? await controls(selector) : [] };
    console.log(id, deck[id].buttons.map((x) => x[0]).join(", "));
  }
  await page.setViewportSize({ width: 420, height: 1390 });
  await wait(350);
  await snap("quick", null, 153, 922);
  await tab("color");
  deck.gradients = await page
    .locator("#cocoGradientBoard .coco-gradient-box")
    .evaluateAll((nodes) => nodes.map((n) => [n.title, getComputedStyle(n).backgroundImage]));
  console.log(deck.gradients.length, deck.gradients[0]);
  await snap("color", "#tab-color button", 153, 301);
  await tab("beat");
  for (const tabName of ["saved", "projects", "effects"]) {
    if (tabName !== "saved")
      await page.evaluate((name) => {
        for (const n of document.querySelectorAll(".comp-saver-tab-btn,.comp-saver-pane"))
          n.classList.toggle(
            "active",
            n.dataset.compSaverTab === name || n.id.toLowerCase() === "compsaver" + name + "pane",
          );
      }, tabName);
    await snap(tabName, "#tab-beat button,#tab-beat input", 153, 310);
  }
  await tab("overlays");
  await snap("folders", "#tab-overlays button,#tab-overlays input", 153, 213);
  await tab("quick");
  await page.setViewportSize({ width: 420, height: 730 });
  await tap("#btnGraphPanel");
  await wait(420);
  const graph = () =>
    page.evaluate(() => ({
      curve: document
        .getElementById("graphCurvePath")
        .getAttribute("d")
        .replace(/\d+\.\d+/g, (m) => String(+Number(m).toFixed(2))),
      handles: [1, 2].map((i) =>
        ["cx", "cy"].map((a) => +document.getElementById("graphHandle" + i).getAttribute(a)),
      ),
    }));
  const list = [await graph()];
  for (let i = 0; i < 8; i++) {
    await page
      .locator(".graph-preset-btn")
      .nth(i)
      .evaluate((b) => b.click());
    await wait(420);
    list.push(await graph());
  }
  await tap("#btnGraphReset");
  await wait(420);
  deck.curves = list;
  await page.addStyleTag({
    content:
      "#graphCurvePath,#graphHandle1,#graphHandle2,#graphHandleLineStart,#graphHandleLineEnd {visibility:hidden!important}",
  });
  await snap(
    "graph",
    "#btnGraphClose,#btnGraphSavePreset,#graphEditorSvg,.graph-preset-btn,#btnGraphRead,#btnGraphReset,#btnGraphApply",
  );
  await tap("#btnGraphClose");
  await wait(400);
  for (const [key, name] of [
    ["btnStickyNotes", "notes"],
    ["btnKwvSocials", "social"],
  ]) {
    await tap("#" + key);
    await wait(410);
    console.log(
      name,
      JSON.stringify(
        (await controls("button,textarea,a,input")).filter((n) =>
          /note|social|sticky|discord|youtube|instagram|links|gmail|twitter/i.test(n[0]),
        ),
      ),
    );
    await snap(name, null);
    await page.keyboard.press("Escape");
    await wait(210);
  }
  await tap("#btnAiHub");
  await page.addStyleTag({ content: "[id*=Path],[class*=path]{color:transparent!important}" });
  const items =
    "button[id*=Ai],button[id*=VideoDownloader],input[id*=videoDownloader],select[id*=videoDownloader],button[id*=Bg],button[id*=Enhanc], [id*=DropZone]";
  await snap("media", items);
  await tap("#btnAiVideoDownloaderTab");
  await snap("download", items);
  await tap("#btnAiEnhancerTab");
  await snap("enhance", items);
  fs.writeFileSync("panel-samples.js", "window.veloSamples=" + JSON.stringify(deck) + ";\n");
});
