// Export only small silent samples of the extension's typography previews.
const fs = require("fs"),
  os = require("os"),
  path = require("path"),
  { execFileSync } = require("child_process");
const base =
  process.env.VELO_LEGACY ||
  "C:/Program Files (x86)/Common Files/Adobe/CEP/extensions/KESHAVWITHVELO-Legacy/";
const cuts = path.join(os.tmpdir(), "kwv-store-test/cuts"),
  ff = process.env.FFMPEG || "ffmpeg";
fs.mkdirSync("assets/type", { recursive: true });
const at = path.join(cuts, "bounce");
fs.mkdirSync(at, { recursive: true });
for (const [i, name] of require(path.join(cuts, "names.json")).TEXT.entries()) {
  const dir = path.join(base, "presets/TEXT", name);
  const src = path.join(
    dir,
    fs.readdirSync(dir).find((f) => f.toLowerCase().endsWith(".mp4")),
  );
  execFileSync(ff, [
    "-loglevel",
    "error",
    "-y",
    "-i",
    src,
    "-t",
    "4",
    "-vf",
    "scale=216:384:force_original_aspect_ratio=decrease,pad=216:384:(ow-iw)/2:(oh-ih)/2,fps=25",
    "-pix_fmt",
    "yuv420p",
    "-an",
    "-map_metadata",
    "-1",
    "-c:v",
    "libx264",
    "-crf",
    "20",
    "-movflags",
    "+faststart",
    "assets/type/" + i + ".mp4",
  ]);
  if (name === "Bounce Animation")
    execFileSync(ff, [
      "-loglevel",
      "error",
      "-y",
      "-i",
      src,
      "-t",
      "2.5",
      "-vf",
      "fps=30,scale=384:-1",
      "-start_number",
      "0",
      path.join(at, "%03d.png"),
    ]);
}
