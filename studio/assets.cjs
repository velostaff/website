// Only visual samples + measured screen geometry can leave the local capture folder.
const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os"),
  sharp = require("sharp");
const out = path.join(os.tmpdir(), "kwv-store-test", "cuts"),
  ui = require(path.join(out, "ui.json"));
(async () => {
  const slices = {};
  for (const [name, id, offset] of [
    ["glass", "glass", 36],
    ["beats", "beats", 36],
    ["silence", "silence", 41],
    ["audio", "audio", 41],
    ["mp3", "mp3", 41],
    ["video", "video", 41],
    ["graph", "graph", 0],
  ]) {
    const [, x, y, w, h] = name === "graph" ? ["graph", 11, 11, 396, 547] : ui[id][0];
    const top = y + offset;
    const img = sharp(path.join(out, id + ".png")).extract({
      left: x * 3,
      top: top * 3,
      width: w * 3,
      height: (h - offset) * 3,
    });
    const data = await img
      .resize(w * 2)
      .webp({ quality: 94 })
      .toBuffer();
    slices[name] = { x, y: top, w, h: h - offset, controls: ui[id]?.slice(2) || [] };
    fs.writeFileSync("assets/tabs/" + name + ".webp", data);
  }
  const names = require(path.join(out, "names.json"));
  fs.writeFileSync(
    "panel-data.js",
    "// Legacy panel artwork coordinates and public display names.\nwindow.veloPanels=" +
      JSON.stringify({ slices, names, languages: ui.languages, templates: ui.carousel.slice(1) }) +
      ";\n",
  );
  for (const [name, id] of [
    ["carousel", "carousel"],
    ["text", "apple"],
    ["srt", "manual"],
    ["color", "gradient"],
  ]) {
    await sharp(path.join(out, id + ".png"))
      .extract({ left: 0, top: 0, width: 1260, height: 2190 })
      .resize(840)
      .webp({ quality: 94 })
      .toFile("assets/tabs/" + name + ".webp");
  }
  console.log("Visual panels extracted");
})();
