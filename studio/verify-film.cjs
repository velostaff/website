// Check the encoded master, independent of DOM tests.
const { execFileSync } = require("node:child_process");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const file = process.env.VELO_FILM || "assets/velo-400x.mp4",
  ffmpeg = process.env.FFMPEG || "ffmpeg";

require("../motion.js");
const { duration, starts, chapters } = VeloMotion;
function decode(args) {
  return execFileSync(ffmpeg, ["-hide_banner", "-v", "error", "-xerror", ...args], {
    maxBuffer: 1024 * 1024 * 5,
    windowsHide: true,
  });
}
function frame(t, rect) {
  return decode([
    "-ss",
    String(t),
    "-i",
    file,
    "-an",
    "-frames:v",
    "1",
    "-vf",
    "crop=" + rect.join(":") + ",scale=160:100,format=rgb24",
    "-f",
    "rawvideo",
    "pipe:1",
  ]);
}
function diff(a, b, rect) {
  const x = frame(a, rect),
    y = frame(b, rect);
  assert.equal(x.length, 48000);
  assert.equal(y.length, x.length);
  let sum = 0;
  for (let i = 0; i < x.length; i++) sum += Math.abs(x[i] - y[i]);
  return sum / x.length;
}
function differences(label, a, b, rect) {
  const delta = diff(a, b, rect);
  console.log(label, a, b, delta.toFixed(2));
  assert.ok(delta > 1, label + " should visibly change");
}
const front = fs.openSync(file, "r"),
  head = Buffer.alloc(128);
fs.readSync(front, head, 0, 128, 0);
fs.closeSync(front);
assert.ok(head.includes("moov"), "Fast start expected");
// Fail on truncated H.264 or AAC, even outside the sampled shots.
decode(["-i", file, "-map", "0:v:0", "-map", "0:a:0", "-f", "null", "-"]);
console.log("Complete video and audio decode passed");
const all = chapters.map(([key]) => starts[key]);
assert.ok(all.every((t, i) => t < duration && (!i || t > all[i - 1])));
for (const [a, b] of [
  [21.62, 22.77],
  [22.77, 23.85],
]) {
  differences("Graph panel", a, b, [390, 390, 300, 195]);
  differences("Result graph", a, b, [500, 500, 1040, 395]);
}
for (const [a, b] of [
  [191.65, 193.32],
  [193.32, 194.82],
])
  differences("Gradient", a, b, [560, 280, 150, 490]);
differences("Library", 116.6, 120.2, [540, 580, 240, 230]);
differences("GIF set", 130.2, 131.9, [540, 580, 240, 230]);
differences("SFX folders", 157.51, 161.6, [540, 580, 240, 230]);
differences("Downloader URL", 197.25, 198.64, [550, 344, 1140, 243]);
differences("Download status", 200.11, 202.39, [550, 90, 1140, 760]);
console.log("Motion checks passed");
