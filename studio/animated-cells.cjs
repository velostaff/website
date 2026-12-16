// Small, private motion strips for the library scroll.
const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os");
const exec = require("node:util").promisify(require("node:child_process").execFile);
const folder = path.join(os.tmpdir(), "kwv-store-test", "library", "motion");
fs.mkdirSync(folder, { recursive: true });
const base =
  process.env.VELO_LEGACY ||
  "C:/Program Files (x86)/Common Files/Adobe/CEP/extensions/KESHAVWITHVELO-Legacy";
const clips = fs
  .readdirSync(path.join(base, "overlays"), { recursive: true })
  .filter((s) => /\.(mp4|m4v|mov|gif)$/i.test(s));
let next = 0;
async function generate() {
  while (next < clips.length) {
    const clip = clips[next++],
      key = "/overlays/" + clip.replaceAll("\\", "/").toLowerCase();
    const name = require("crypto").createHash("sha1").update(key).digest("hex").slice(0, 16) + ".jpg";
    const dest = path.join(folder, name);
    if (/\.gif$/i.test(clip)) {
      const sharp = require("sharp"),
        src = path.join(base, "overlays", clip);
      const { data, info } = await sharp(src, { animated: true })
        .resize(108, 108, { fit: "contain", background: "#101010" })
        .flatten({ background: "#101010" })
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      const frames = [];
      const count = Math.round(info.height / 108);
      for (let k = 0; k < 24; k++) {
        const size = 108 * 108 * info.channels,
          start = Math.floor((k * count) / 24) * size;
        frames.push({
          input: data.subarray(start, start + size),
          raw: { width: 108, height: 108, channels: info.channels },
          left: (k % 6) * 108,
          top: Math.floor(k / 6) * 108,
        });
      }
      await sharp({ create: { width: 648, height: 432, channels: 3, background: "#101010" } })
        .composite(frames)
        .jpeg({ quality: 90 })
        .toFile(dest);
      continue;
    }
    if (fs.existsSync(dest)) continue;
    const size = clip.endsWith(".gif") ? "108:108" : "184:104";
    await exec(
      process.env.FFMPEG || "ffmpeg",
      [
        "-hide_banner",
        "-v",
        "error",
        "-threads",
        "2",
        "-i",
        path.join(base, "overlays", clip),
        "-vf",
        "fps=12,scale=" +
          size +
          ":force_original_aspect_ratio=decrease,pad=" +
          size +
          ":(ow-iw)/2:(oh-ih)/2:black,setsar=1,tpad=stop_mode=clone:stop_duration=2,tile=6x4",
        "-frames:v",
        "1",
        "-q:v",
        "3",
        "-y",
        dest,
      ],
      { windowsHide: true },
    );
  }
}
Promise.all([generate(), generate(), generate()])
  .then(() => console.log("Animated", clips.length))
  .catch((e) => {
    console.error(e.message.slice(-390));
    process.exitCode = 1;
  });
