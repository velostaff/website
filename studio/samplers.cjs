// Store demo proxies only. No project data, CEP scripts or original media in the public build.
const fs = require("fs"),
  path = require("path"),
  os = require("os"),
  sharp = require("sharp"),
  crypto = require("crypto");
const { promisify } = require("util"),
  exec = promisify(require("child_process").execFile);
const temp = path.join(os.tmpdir(), "kwv-store-test", "library");
const base =
  process.env.VELO_LEGACY ||
  "C:/Program Files (x86)/Common Files/Adobe/CEP/extensions/KESHAVWITHVELO-Legacy";
const out = "assets/tabs/";
const hash = (s, n) => crypto.createHash("sha1").update(s).digest("hex").slice(0, n);
const files = (dir) =>
  fs
    .readdirSync(path.join(base, dir), { withFileTypes: true })
    .flatMap((e) =>
      e.isSymbolicLink() ? [] : e.isDirectory() ? files(dir + "/" + e.name) : [dir + "/" + e.name],
    );
// Never publish a directory listing, disk paths or full source filenames.
// Preserve the visible categories, search labels and format badges.
function displayItem(file, hover = -1) {
  const folders = file.split("/");
  const name = folders.pop();
  const ext = path.extname(name);
  const label = name
    .slice(0, -ext.length)
    .replace(/(?:https?:|www\.|\w+\.(?:online|com|net))\S*/gi, "")
    .replace(/[#_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 56);
  return [folders, label || "Preview", ext.slice(1).toUpperCase(), hover];
}
// Repeat the actual store mark in the encoded proxy, including every hover
// frame. This remains visible when the sheet is viewed outside the storefront.
function badge(width, height) {
  const mark = fs.readFileSync("assets/velo.svg", "utf8").match(/<path [^>]*\/>/)[0];
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    width +
    '" height="' +
    height +
    '">' +
    '<g transform="translate(' +
    (width - 21) +
    " " +
    (height - 15) +
    ')"><rect width="19" height="13" rx="3" opacity=".45"/>' +
    '<g fill="#fff" opacity=".74" transform="translate(2 2) scale(.28)">' +
    mark +
    "</g></g></svg>";
  return { input: Buffer.from(svg), tile: true, gravity: "northwest" };
}
async function samplers() {
  const original = new Map(files("overlays").map((f) => ["/" + f.toLowerCase(), f]));
  const cells = require(path.join(temp, "tree.json")).pictures.cells;
  const moving = new Set(cells.map(([key]) => key));
  for (const key of original.keys()) if (!moving.has(key) && /\.(jpg|png)$/.test(key)) cells.push([key]);
  if (cells.length !== 691) throw Error("Unexpected preview count " + cells.length);
  const tiles = [],
    clips = [],
    pictures = [];
  for (const [key] of cells) {
    const file = original.get(key);
    const input = path.join(temp, hash(file, 12) + ".webp");
    const i = tiles.length;
    tiles.push({
      input: await sharp(input).resize(112, 64, { fit: "contain" }).png().toBuffer(),
      left: (i % 20) * 112,
      top: Math.floor(i / 20) * 64,
    });
    const motion = path.join(temp, "motion", hash(key, 16) + ".jpg");
    const index = clips.length;
    if (fs.existsSync(motion))
      clips.push({
        input: await sharp(motion).resize(576, 216, { fit: "fill" }).png().toBuffer(),
        left: (index % 5) * 576,
        top: Math.floor((index % 50) / 5) * 216,
      });
    pictures.push(displayItem(file.slice(9), index === clips.length ? -1 : index));
  }
  const sheet = (list, w, h, file) =>
    sharp({ create: { width: w, height: h, channels: 3, background: "#000" } })
      .composite([...list, file === "library" ? badge(112, 64) : badge(96, 54)])
      .webp({ quality: 64 })
      .toFile(out + file + ".webp");
  await sheet(tiles, 2240, Math.ceil(tiles.length / 20) * 64, "library");
  for (let i = 0; i < clips.length; i += 50)
    await sheet(clips.slice(i, i + 50), 2880, 2160, "hover" + i / 50);
  console.log(tiles.length, clips.length);
  const sounds = files("SFX")
    .filter((s) => /\.(wav|mp3)$/i.test(s))
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  // Short, band-limited audition clips. One stream and a fixed seek interval for all sound rows.
  const pcm = [];
  let j = 0;
  const ff = process.env.FFMPEG || "ffmpeg";
  if (!process.argv.includes("--reuse-audio")) {
    await Promise.all(
      [0, 1, 2].map(async () => {
        while (j < sounds.length) {
          const i = j++;
          const { stdout } = await exec(
            ff,
            [
              "-v",
              "error",
              "-i",
              path.join(base, sounds[i]),
              "-af",
              "highpass=f=130,lowpass=f=4800,afade=t=out:st=0.48:d=0.11",
              "-t",
              "0.60",
              "-ar",
              "12000",
              "-ac",
              "1",
              "-f",
              "s16le",
              "pipe:1",
            ],
            { encoding: "buffer", windowsHide: true },
          );
          pcm[i] = Buffer.alloc(16000);
          stdout.copy(pcm[i]);
        }
      }),
    );
    const raw = path.join(temp, "sampler.pcm");
    fs.writeFileSync(raw, Buffer.concat(pcm));
    await exec(
      ff,
      [
        "-v",
        "error",
        "-y",
        "-f",
        "s16le",
        "-ar",
        "12000",
        "-ac",
        "1",
        "-i",
        raw,
        "-b:a",
        "24k",
        "-movflags",
        "+faststart",
        out + "audition.m4a",
      ],
      { windowsHide: true },
    );
  }
  fs.writeFileSync(
    "panel-library.js",
    "window.veloLibrary=" +
      JSON.stringify({ pictures, sounds: sounds.map((s) => displayItem(s.slice(4))) }) +
      ";\n",
  );
  const manifest = {};
  for (const name of [
    "library.webp",
    ...Array.from({ length: 5 }, (_, i) => "hover" + i + ".webp"),
    "audition.m4a",
  ]) {
    manifest[out + name] = crypto
      .createHash("sha256")
      .update(fs.readFileSync(out + name))
      .digest("hex");
  }
  fs.writeFileSync("studio/preview-integrity.json", JSON.stringify(manifest, null, 2) + "\n");
  console.log(sounds.length);
}
samplers().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
