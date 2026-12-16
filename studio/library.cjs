// Run locally. Full-res asset files stay in the installed extension.
const fs = require("fs"),
  path = require("path"),
  os = require("os"),
  sharp = require("sharp");
const { promisify } = require("util"),
  execute = promisify(require("child_process").execFile);
const base =
  process.env.VELO_LEGACY ||
  "C:/Program Files (x86)/Common Files/Adobe/CEP/extensions/KESHAVWITHVELO-Legacy";
const dir = path.join(os.tmpdir(), "kwv-store-test", "library");
fs.mkdirSync(dir, { recursive: true });
const dirs = {},
  previews = {},
  todo = [];
function visit(folder) {
  const children = fs
    .readdirSync(path.join(base, folder), { withFileTypes: true })
    .filter((e) => !e.isSymbolicLink());
  dirs["/" + folder.toLowerCase()] = children.map((e) => e.name);
  for (const e of children) {
    const file = folder + "/" + e.name;
    if (e.isDirectory()) visit(file);
    else if (!file.startsWith("SFX") && /\.(?:mp4|m4v|mov|png|gif|jpg)$/i.test(file)) todo.push(file);
  }
}
visit("overlays");
visit("SFX");
async function thumb(file) {
  const src = path.join(base, file),
    id = require("crypto").createHash("sha1").update(file).digest("hex").slice(0, 12);
  const out = path.join(dir, id + ".webp");
  if (!fs.existsSync(out)) {
    const video = /\.(?:mp4|m4v|mov)$/i.test(file);
    let data;
    if (video) {
      const { stdout } = await execute(
        process.env.FFMPEG || "ffmpeg",
        [
          "-v",
          "error",
          "-threads",
          "2",
          "-i",
          src,
          "-vf",
          "scale=212:212:force_original_aspect_ratio=decrease,thumbnail=36",
          "-frames:v",
          "1",
          "-f",
          "image2pipe",
          "-vcodec",
          "png",
          "pipe:1",
        ],
        { encoding: "buffer", windowsHide: true },
      );
      data = stdout;
    } else data = src;
    await sharp(data, /\.gif$/i.test(file) ? { page: 1 } : {})
      .resize(210, 210, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 88 })
      .toFile(out);
  }
  previews["/" + file.toLowerCase()] = "data:image/webp;base64," + fs.readFileSync(out).toString("base64");
}
async function run() {
  let ix = 0;
  await Promise.all(
    [0, 1, 2, 3].map(async () => {
      while (ix < todo.length) await thumb(todo[ix++]);
    }),
  );
  console.log("Sampled", Object.keys(previews).length);
  await require("./legacy-panel.cjs")(2, async ({ page, tab, wait, tap }) => {
    const html = fs.readFileSync(path.join(base, "index.html"), "utf8");
    let script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)].find((m) =>
      m[1].includes("function createFolderNode"),
    )[1];
    // Use the real panel tree, rows, badges and sorting. Substitute small local
    // frame proxies to avoid loading hundreds of full videos into Chromium.
    script = script.replace(
      "function activateOvPreviewsInContainer(container) {",
      "function activateOvPreviewsInContainer(container) { return;",
    );
    const a = script.indexOf(
        "var assetUrl = overlayAssetToUrl(filePath);",
        script.indexOf("function createAssetCard"),
      ),
      b = script.indexOf("var info = document.createElement", a);
    if (a < 0 || b < a) throw Error("preview markup changed");
    script =
      script.slice(0, a) +
      `var img=document.createElement('img');img.dataset.asset=filePath.substring(getExtPath().length).toLowerCase();img.src=window.poster[filePath.substring(getExtPath().length).toLowerCase()];img.className='is-ready'; previewArea.appendChild(img);` +
      script.slice(b);
    script = script.replace("if (mediaType === 'video') {", "if(false){");
    await page.evaluate(
      ({ dirs, previews }) => {
        window.poster = previews;
        const key = (f) =>
          f.replaceAll("\\", "/").toLowerCase().slice(new CSInterface().getSystemPath().length);
        window.cep.fs.stat = (p) => ({ err: 0, data: { isDirectory: () => !!dirs[key(p)] } });
        window.cep.fs.readdir = (p) => ({ err: 0, data: dirs[key(p)] || [] });
      },
      { dirs, previews },
    );
    await page.addScriptTag({ content: script });
    await page.evaluate(() => window.dispatchEvent(new Event("load")));
    await tab("overlays");
    await wait(450);
    const shot = async (name) => {
      await wait(100);
      await page.screenshot({ path: path.join(dir, name + ".png") });
    };
    const openAll = () =>
      page.evaluate(async () => {
        for (const row of document.querySelectorAll("#ovTreeWrap .folder-row:not(.expanded)")) row.click();
        await Promise.all(
          [...document.querySelectorAll(".ov-card-preview-area img")].map((e) => e.decode()),
        );
      });
    const data = {};
    // Capture exactly one scroll viewport at a time. Store measured origins
    // so the overlapping end of the final screenshot isn't shown twice.
    async function captureStrip(name) {
      await wait(250);
      const meta = await page.evaluate(() => {
        const tree = document.getElementById("ovTreeWrap"),
          base = tree.getBoundingClientRect();
        tree.scrollTop = 0;
        return {
          cells: [...tree.querySelectorAll(".ov-card-preview-area img")]
            .filter((el) => /\.(mp4|gif|m4v|mov)$/i.test(el.dataset.asset))
            .map((el) => {
              const r = el.parentNode.getBoundingClientRect();
              return [el.dataset.asset, r.x - base.x, r.y - base.y, r.width, r.height];
            }),
          height: tree.scrollHeight,
          rows: [...tree.querySelectorAll(".folder-row")].map((row) => [
            row.querySelector(".folder-label").textContent,
            Math.round(row.getBoundingClientRect().top - base.y),
          ]),
          count: tree.querySelectorAll(".ov-card,.sfx-row").length,
        };
      });
      meta.offsets = [];
      for (let y = 0; y < meta.height; y += 426) {
        const pos = await page.evaluate((y) => {
          const node = document.getElementById("ovTreeWrap");
          node.scrollTop = y;
          return node.scrollTop;
        }, y);
        if (meta.offsets.at(-1) === pos) break;
        const index = meta.offsets.length;
        meta.offsets.push(pos);
        await page.screenshot({
          clip: { x: 24, y: 229, width: 369, height: 430 },
          path: path.join(dir, name + index + ".png"),
        });
        if (pos + 430 >= meta.height) break;
      }
      data[name] = meta;
      console.log(name, meta.height, meta.count, meta.cells.length);
    }
    await shot("initial");
    await tap("#ovTreeWrap .folder-row");
    await shot("folders");
    await openAll();
    await shot("expanded");
    await captureStrip("pictures");
    await tap("#btnOverlaySfx");
    await wait(320);
    await shot("sfx");
    await openAll();
    await shot("sounds");
    await captureStrip("sounds");
    if (data.pictures.count !== 691 || data.sounds.count !== 667) throw Error("Library count mismatch");
    fs.writeFileSync(path.join(dir, "tree.json"), JSON.stringify(data));
  });
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
