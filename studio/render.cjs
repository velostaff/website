// Velo 400X / Full HD, 30fps. Capture the CEP surfaces first with capture.cjs,
// type-clips.cjs and grid.cjs. No CEP code or project files are distributed.
const { createCanvas, loadImage, Path2D } = require("@napi-rs/canvas");
const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os"),
  { spawn } = require("node:child_process"),
  { once } = require("node:events"),
  sharp = require("sharp");
require("../panel-motion.js");
require("../motion.js");
const { paint, duration: seconds } = VeloMotion;
const FPS = 30,
  W = 1280,
  H = 720,
  canvas = createCanvas(1920, 1080),
  c = canvas.getContext("2d");
const temp = path.join(os.tmpdir(), "kwv-store-test"),
  dir = path.join(temp, "cuts"),
  audio = process.env.VELO_MIX || path.join(temp, "velo-v3.pcm");
const clamp = (t) => Math.min(1, Math.max(0, t)),
  lerp = (x, y, p) => x + (y - x) * p,
  ease = (t) => (1 - Math.cos(Math.PI * clamp(t))) / 2,
  out = (t) => 1 - (1 - clamp(t)) ** 4;
const images = {},
  red = "#ff3048",
  white = "#fafaff",
  grey = "#b1b1ba";
const sections = [0, 5, 19, 25, 52, 61, 82, 96, 112, 156, 181, 189, 196, 204, 213];
const { GlobalFonts } = require("@napi-rs/canvas");
for (const [file, alias] of [
  ["BOLD", "Velo Bold"],
  ["MEDIUM", "Velo Medium"],
]) {
  if (
    !GlobalFonts.registerFromPath(
      path.join(process.env.VELO_FONTS || "C:/Windows/Fonts", "SFPRODISPLAY" + file + ".OTF"),
      alias,
    )
  )
    throw Error("Missing " + file);
}
// Coordinates are logical pixels in the 420px panel. Each tap actually
// switches to the captured state, or opens a measured accordion.
const actions = [
  [4.73, 44, 120, "quick", false],
  [5.55, 298, 251],
  [7.47, 235, 287, 1],
  [8.8, 172, 316],
  [10.84, 103, 424, 1],
  [12.08, 288, 424, 1],
  [13.99, 82, 561, 1],
  [16.75, 333, 561, 1],
  [17.62, 205, 561, 1],
  [18.36, 82, 594, 1],
  [19.94, 34, 57, "graph"],
  [20.86, 139, 391, "graph1"],
  [22.06, 281, 391, "graph3"],
  [23.21, 68, 453, "graph5"],
  [24.08, 327, 505, 1],
  [24.62, 368, 55, "quick"],
  [25.52, 98, 120, "manual"],
  [26.92, 363, 189, "auto"],
  [28.16, 210, 280, "lang"],
  [29.42, 86, 317, "english"],
  [30.58, 208, 373, "sentence"],
  [31.88, 180, 328, "english"],
  [33.12, 187, 463, 1],
  [33.48, 141, 463, "three"],
  [34.14, 187, 463, "english"],
  [35.03, 118, 535],
  [35.94, 76, 610],
  [36.79, 113, 662],
  [37.56, 56, 717],
  [38.47, 335, 770, "styled"],
  [39.54, 132, 820],
  [40.65, 281, 820, "wordfade"],
  [41.52, 114, 876],
  [42.16, 298, 876],
  [43.03, 121, 920],
  [44.35, 207, 964, "ready"],
  [45.7, 368, 1073, "edit"],
  [46.34, 169, 1137],
  [47.04, 367, 1073, "ready"],
  [47.62, 163, 1200],
  [48.42, 210, 1022, 1],
  [52.46, 152, 120, "apple"],
  [53.32, 165, 190, "preset"],
  [54.38, 143, 223, "catEFFECTS"],
  [55.23, 203, 223, "catSHAKE"],
  [56.08, 276, 223, "catCC"],
  [57.09, 69, 223, "preset"],
  [58.06, 121, 448, "hoverText", false],
  [59.77, 121, 448, 1],
  [60.65, 161, 190, "apple"],
  [61.88, 148, 235, "glass"],
  [62.92, 68, 284],
  [63.68, 209, 284],
  [64.48, 352, 284],
  [65.22, 350, 355],
  [66.04, 208, 355, 1],
  [67.47, 134, 355],
  [68.41, 122, 437, 1],
  [69.32, 293, 437, "sized"],
  [70.42, 137, 284, 1],
  [72.42, 202, 493],
  [73.64, 368, 548, "value"],
  [74.43, 103, 678],
  [75.1, 119, 731],
  [75.79, 105, 770, "sized"],
  [76.42, 137, 548, 1],
  [77.63, 368, 586, "depth"],
  [78.53, 92, 706, "depth45"],
  [79.62, 300, 743, "sized"],
  [80.34, 138, 586, 1],
  [82.66, 207, 120, "carousel"],
  [83.85, 66, 232, 1],
  [85.15, 162, 232],
  [86.34, 256, 232],
  [87.5, 350, 232],
  [88.68, 350, 327],
  [89.93, 256, 327],
  [91.05, 162, 327],
  [92.16, 66, 327],
  [93.32, 66, 421],
  [94.6, 162, 421],
  [96.18, 153, 120, "apple"],
  [96.89, 128, 280, "beats"],
  [97.81, 127, 415, "detailed"],
  [98.71, 315, 415],
  [99.49, 211, 469, 1],
  [100.69, 140, 280, "apple"],
  [101.41, 150, 328, "silence"],
  [102.22, 112, 388],
  [103, 290, 388],
  [103.79, 207, 430, 1],
  [104.77, 122, 328, "apple"],
  [105.44, 142, 382, "audio"],
  [106.1, 168, 421],
  [106.85, 116, 490, 1],
  [107.85, 304, 490],
  [108.68, 119, 382, "apple"],
  [109.36, 161, 430, "mp3"],
  [110.1, 256, 473],
  [110.85, 112, 545, 1],
  [112.42, 263, 120, "library"],
  [113.42, 84, 244, "folders"],
  [114.72, 83, 264, "expanded"],
  [116.13, 196, 302],
  [118.71, 238, 367],
  [120.93, 160, 399],
  [125, 289, 352],
  [129.45, 149, 344],
  [135.1, 178, 380],
  [140, 341, 390],
  [147.4, 303, 333],
  [154.72, 136, 330],
  [156.95, 119, 185, "sfx"],
  [158.04, 94, 242, "sounds"],
  [159, 277, 350],
  [162.8, 192, 342],
  [167.21, 53, 356, 1],
  [170.16, 53, 391, 1],
  [173.05, 117, 346],
  [177.84, 54, 352, 1],
  [180.2, 187, 379],
  [181.54, 318, 119, "save"],
  [182.73, 189, 276, 1],
  [185.24, 207, 233, "projects"],
  [186.65, 205, 274],
  [189.34, 375, 120, "gradient"],
  [190.55, 97, 321, "colour0"],
  [192.27, 208, 489, "colour1"],
  [193.9, 320, 601, "colour2"],
  [196.62, 211, 69, "downloader"],
  [197.75, 140, 139, "link"],
  [199.64, 81, 482, "download14"],
  [200.25, 81, 482, "download48", false],
  [200.88, 81, 482, "download82", false],
  [201.35, 81, 482, "download100", false],
  [202.17, 287, 548],
  [203.34, 224, 610],
  [204.44, 349, 68, "media"],
  [206.37, 207, 198],
  [209.38, 69, 68, "enhancer"],
  [210.67, 208, 186],
  [211.65, 199, 240],
];
const tap = (a) => a && a[3] && a[4] !== false;
// Camera tracks use the top row of the visible crop and optical scale.
const camera = [
  [0, 0, 1.36],
  [5.3, 0, 1.36],
  [6.29, 70, 1.63],
  [8.9, 73, 1.6],
  [10.47, 222, 1.42],
  [11.91, 225, 1.42],
  [13.65, 263, 1.38],
  [18.55, 260, 1.38],
  [19.6, 0, 1.22],
  [20.65, 19, 1.15],
  [23.86, 29, 1.15],
  [24.52, 0, 1.25],
  [25.75, 0, 1.35],
  [26.8, 87, 1.54],
  [27.5, 116, 1.54],
  [28.83, 226, 1.55],
  [29.64, 219, 1.54],
  [30.2, 185, 1.56],
  [32, 193, 1.54],
  [32.94, 268, 1.54],
  [34.3, 272, 1.54],
  [35.03, 346, 1.4],
  [36.84, 469, 1.49],
  [37.8, 500, 1.47],
  [38.84, 594, 1.52],
  [41.89, 637, 1.52],
  [43, 705, 1.44],
  [44.3, 762, 1.42],
  [45.42, 854, 1.35],
  [47.6, 848, 1.35],
  [48.4, 815, 1.52],
  [52, 0, 1.4],
  [53.68, 92, 1.32],
  [56.97, 92, 1.32],
  [58.38, 175, 1.55],
  [60.09, 183, 1.55],
  [60.6, 67, 1.36],
  [61, 69, 1.37],
  [62.55, 160, 1.43],
  [63.73, 161, 1.59],
  [66.22, 159, 1.59],
  [67.82, 185, 1.49],
  [69.5, 198, 1.48],
  [70.47, 189, 1.53],
  [71.7, 192, 1.53],
  [72.62, 246, 1.42],
  [73.52, 252, 1.42],
  [74.08, 512, 1.56],
  [75.68, 519, 1.56],
  [76.24, 249, 1.46],
  [77.58, 250, 1.46],
  [78.08, 518, 1.58],
  [79.62, 520, 1.58],
  [80.18, 244, 1.46],
  [81.55, 239, 1.46],
  [82.47, 0, 1.32],
  [83.78, 75, 1.33],
  [87.81, 83, 1.35],
  [89.8, 113, 1.49],
  [94.5, 117, 1.5],
  [95.46, 97, 1.37],
  [96.12, 0, 1.34],
  [97.57, 170, 1.41],
  [100.88, 174, 1.43],
  [103.85, 173, 1.51],
  [105.42, 214, 1.5],
  [108.85, 226, 1.46],
  [109.75, 277, 1.46],
  [111.28, 282, 1.46],
  [112.16, 0, 1.12],
  [113.61, 107, 1.12],
  [115.03, 188, 1.16],
  [155.53, 164, 1.16],
  [157, 155, 1.16],
  [159.15, 170, 1.16],
  [180.37, 168, 1.16],
  [181.4, 0, 1.23],
  [188.21, 0, 1.23],
  [189.7, 0, 1.23],
  [191, 128, 1.22],
  [194, 163, 1.22],
  [195.4, 142, 1.23],
  [196.5, 0, 1.03],
  [197.65, 0, 1.06],
  [200.95, 80, 1.04],
  [203.4, 82, 1.04],
  [204.39, 0, 1.26],
  [212.8, 0, 1.26],
];
const cues = [
  [5, "Quick Tools", "Anchor Point", "anchor"],
  [10, "Quick Tools", "Quick Split", "timeline"],
  [11.73, "Quick Tools", "Sequence", "timeline"],
  [13.51, "Layer Creation", "Adjustment Layer", "timeline"],
  [16.3, "Layer Creation", "Camera, Null & Text", "timeline"],
  [19, "Graph Editor", "Speed Graph", "graphShot"],
  [20.86, "Graph Editor", "Speed Glide", "graphShot"],
  [22.06, "Graph Editor", "Fast In", "graphShot"],
  [23.21, "Graph Editor", "Soft Coast", "graphShot"],
  [25, "SRT Pro", "Auto Captions"],
  [28, "SRT Pro", "Language"],
  [30.1, "SRT Pro", "Phrase or|Sentence"],
  [32.7, "SRT Pro", "Words per|caption"],
  [35, "SRT Pro", "Caption Style"],
  [38, "SRT Pro", "Caption Styler"],
  [40.55, "Luxury Stack", "Word by|Word Fade"],
  [42.7, "SRT Pro", "Generate|Captions"],
  [45, "SRT Pro", "Edit Transcript"],
  [47.56, "SRT Pro", "Add to Comp"],
  [52, "Apple", "Preset Library"],
  [57.4, "Text Presets", "Bounce Animation", "template"],
  [61, "Apple", "Liquid Glass"],
  [63.24, "Liquid Glass", "Ten shapes"],
  [66.04, "Liquid Glass", "Star", "glass", { shape: "Star", width: 670, height: 940 }],
  [68.2, "Liquid Glass", "Width & Height"],
  [70.42, "Liquid Glass", "Rectangle", "glass", { shape: "Rectangle", width: 680, height: 320 }],
  [73.16, "Value Counter", "Before & After"],
  [76.42, "Value Counter", "Count up", "counter"],
  [77.84, "3D Extruder", "Depth"],
  [80.34, "3D Extruder", "Depth 45", "depth", { depth: 45 }],
  [82, "Carousel Pro", "Ten layouts"],
  ...[0, 1, 2, 3, 7, 6, 5, 4, 8, 9].map((k, i) => [
    actions.filter((a) => a[0] > 83 && a[0] < 95)[i][0],
    "Carousel Pro",
    "",
    "orbit",
    { template: k },
  ]),
  [96, "Audio", "Beat Markers", "beats"],
  [101, "Audio", "Silence Detect", "silence"],
  [105, "Audio", "Audio Cleaner", "audio"],
  [109, "Audio", "MP4 to MP3", "mp3"],
  [112, "Overlays", "Overlays"],
  [156, "Audio", "Sound Effects"],
  [181, "Comp Saver", "Save Active|Comp"],
  [185, "Comp Saver", "AE Projects"],
  [189, "Gradient Vault", "Gradients", "colour"],
  [196, "Media", "Downloader", "downloaded"],
  [204, "Media", "BG Remover", "photo"],
  [209, "Media", "Photo & Video|Enhancer"],
];
function shape(x, y, w, h, r, fill) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fillStyle = fill;
  c.fill();
}
function label(str, x, y, size, fill = white, weight = 700, width = 1100, font = "Arial") {
  c.font = weight + " " + size + 'px "' + font + '"';
  c.textBaseline = "alphabetic";
  c.fillStyle = fill;
  c.fillText(str, x, y, width);
}
const backgrounds = [0, 1].map((side) => {
  const base = createCanvas(1920, 1080),
    ctx = base.getContext("2d");
  ctx.scale(1.5, 1.5);
  ctx.fillStyle = "#08080c";
  ctx.fillRect(0, 0, W, H);
  for (const [x, y, r, col] of [
    [865, 480, 593, "#a80c24"],
    [910, 230, 454, "#ff112d"],
    [280, 850, 710, "#24202f"],
    [1200, -90, 380, "#371522"],
  ]) {
    const g = ctx.createRadialGradient(side ? W - x : x, y, 0, side ? W - x : x, y, r);
    g.addColorStop(0, col);
    g.addColorStop(1, col + "00");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  return base;
});
function background(t, side) {
  c.drawImage(backgrounds[+side], 0, 0, W, H);
  c.save();
  c.translate(side ? 240 : 1030, 370);
  c.rotate(-0.35 + 0.13 * Math.sin(t * 0.6));
  for (let j = 0; j < 9; j++) {
    c.beginPath();
    c.ellipse(0, 0, 367 + j * 13, 536 + j * 20, 0, 0, Math.PI * 2);
    c.lineWidth = j === 0 ? 1.5 : 1;
    c.strokeStyle = "rgba(255,175,190," + (0.23 - j * 0.021) + ")";
    c.stroke();
  }
  c.restore();
}
// Load just the animated cells needed by each frame.
const lib = path.join(temp, "library"),
  tree = require(path.join(lib, "tree.json"));
const selected = require(path.join(dir, "choices.json"));
const cells = new Map();
function scrollAt(t) {
  const tracks =
    t < 156
      ? [
          [115.5, 0],
          [117, 202],
          [119.5, 1000],
          [123, 2180],
          [127.4, 4100],
          [129, 4498],
          [136.4, 8740],
          [143, 13200],
          [148, 17500],
          [154.7, 22696],
        ]
      : [
          [158.2, 0],
          [159, 270],
          [164.12, 10190],
          [166.52, 13380],
          [167.5, 13380],
          [169.45, 16145],
          [170.51, 16145],
          [172.25, 18433],
          [175.12, 22660],
          [177.58, 24680],
          [178.3, 24680],
          [180.2, 26338],
        ];
  let i = tracks.findLastIndex((p) => p[0] <= t);
  if (i < 0) return 0;
  const a = tracks[i],
    b = tracks[i + 1];
  if (!b) return a[1];
  const u = (t - a[0]) / (b[0] - a[0]);
  return lerp(a[1], b[1], i === 0 || (b[1] - a[1] > 1700 && t > 156) ? ease(u) : u);
}
async function prepare(t) {
  if (t < 114 || t >= 156) {
    cells.clear();
    return;
  }
  const scroll = scrollAt(t),
    now = new Set();
  for (const [id, x, y, w, h] of tree.pictures.cells) {
    if (y + h < scroll - 60 || y > scroll + 515) continue;
    now.add(id);
    if (!cells.has(id)) {
      const file = require("crypto").createHash("sha1").update(id).digest("hex").slice(0, 16) + ".jpg";
      cells.set(id, { x, y, w, h, img: await loadImage(path.join(lib, "motion", file)) });
    }
  }
  for (const key of cells.keys()) if (!now.has(key)) cells.delete(key);
}
function shelf(t, name) {
  const strip = tree[name],
    scroll = scrollAt(t);
  const i = strip.offsets.findLastIndex((v) => v <= scroll);
  c.save();
  c.translate(24, 229);
  c.beginPath();
  c.rect(0, 0, 369, 430);
  c.clip();
  for (let j = i; j < Math.min(strip.offsets.length, i + 3); j++) {
    const top = strip.offsets[j] - scroll;
    if (top >= 430) break;
    c.drawImage(images[name + "Strip"][j], 0, top, 369, 430);
  }
  const k = Math.floor(t * 12) % 24;
  if (name === "pictures")
    for (const { x, y, w, h, img } of cells.values()) {
      const a = img.width / 6,
        b = img.height / 4;
      c.drawImage(img, (k % 6) * a, Math.floor(k / 6) * b, a, b, x, y - scroll, w, h);
    }
  c.restore();
}
const arrow = new Path2D("M0 0 L1 23 L6.8 17.2 L11 26 L15 24.1 L10.8 15.4 L19.4 15 Z");
function pointer(x, y, age) {
  c.save();
  c.translate(x, y);
  if (age < 0.33) {
    c.beginPath();
    c.arc(0, 0, 3 + 15 * out(age / 0.33), 0, Math.PI * 2);
    c.strokeStyle = "rgba(255,255,255," + 0.65 * (1 - age / 0.33) + ")";
    c.lineWidth = 1.25;
    c.stroke();
  }
  const size = 0.85 - 0.125 * Math.exp(-((age - 0.056) ** 2) / 0.004);
  c.scale(size, size);
  c.lineWidth = 2;
  c.lineJoin = "round";
  c.strokeStyle = "#070709";
  c.shadowColor = "#0008";
  c.shadowBlur = 4;
  c.shadowOffsetY = 2;
  c.stroke(arrow);
  c.fillStyle = "#fff";
  c.shadowColor = "transparent";
  c.fill(arrow);
  c.restore();
}
function interpolate(keys, t, limit = 1.37) {
  const i = keys.findLastIndex((a) => a[0] <= t),
    a = keys[Math.max(i, 0)],
    b = keys[i + 1] || a;
  const d = Math.max(0.01, Math.min(limit, b[0] - a[0])),
    p = ease(1 - (b[0] - t) / d);
  return [lerp(a[1], b[1], p), lerp(a[2], b[2], p), Math.sin(p * Math.PI)];
}
function panel(t, side) {
  const action = actions.findLast((a) => a[0] <= t && typeof a[3] === "string");
  const state = action[3],
    elapsed = t - action[0];
  let [scroll, zoom] = interpolate(camera, t);
  if (t >= 82.75 && t < 95.53) scroll = Math.min(62, scroll);

  const center = side ? 335 : 948,
    arm = sections.findLast((sec) => sec <= t);
  const entry = out((t - arm + 0.035) / 0.52);
  zoom = Math.min(zoom, 1.345);
  const h = t >= 204 ? 358 : t >= 181 && t < 189 ? 458 : 606;
  if (t >= 112 && t < 181) zoom = 1.17;
  if (t >= 114.4 && t < 180.55) scroll = Math.min(151, scroll);
  const slide = (1 - entry) * 90 * (side ? -1 : 1);
  const left = center - 210 * zoom + slide,
    top = (720 - h) / 2;
  c.save();
  c.translate(center + slide, 360);
  c.rotate((side ? 1 : -1) * (0.012 * Math.sin(t * 1.75) + 0.046 * (1 - entry)));
  c.translate(-center - slide, -360);
  const g = c.createLinearGradient(left, top, left + 410 * zoom, top + h);
  ["#ededf2", "#37373e", "#181818", "#7a777c", "#303037"].forEach((col, i) => g.addColorStop(i / 4, col));
  shape(left - 6, top - 5, 420 * zoom + 12, h + 15, 31, "#070508");
  shape(left - 5, top - 5, 420 * zoom + 10, h + 11, 30, g);
  c.save();
  shape(left, top, 420 * zoom, h, 26, "#030303");
  c.clip();
  c.translate(left, top - scroll * zoom);
  c.scale(zoom, zoom);
  function still(id) {
    const img = images[id];
    c.drawImage(img, 0, 0, 420, (img.height * 420) / img.width);
  }
  function frame() {
    still(state);
    if (state === "glass" && t > 68.64) {
      c.save();
      c.beginPath();
      c.rect(31, 392, 175, 69);
      c.clip();
      still("sized");
      c.restore();
    }
    const dropdown = {
      glass: [253, 357],
      preset: [207, 319],
      beats: [301, 245],
      audio: [403, 209],
      mp3: [450, 210],
      silence: [350, 115],
    }[state];
    if (dropdown && elapsed < 0.38) {
      const [y, n] = dropdown,
        p = out(elapsed / 0.38);
      c.save();
      c.beginPath();
      c.rect(0, y + n * p, 420, 740);
      c.clip();
      c.translate(0, n * p);
      still("apple");
      c.restore();
    }
    if (state === "styled" && elapsed < 0.34) {
      const p = out(elapsed / 0.34);
      c.save();
      c.beginPath();
      c.rect(0, 794 + 148 * p, 420, 490);
      c.clip();
      c.translate(0, 148 * p);
      still("english");
      c.restore();
    }
    if (state === "hoverText")
      c.drawImage(images.bounce[Math.floor(elapsed * 30) % 75], 257, 287, 126, 221);
    if (state === "carousel") c.drawImage(images.grid[Math.floor(elapsed * 30) % 90], 13, 160, 391, 315);
    if (state === "media") shape(0, 292, 420, 40, 0, "#080808");
    if (state === "expanded") shelf(t, "pictures");
    if (state === "sounds") shelf(t, "sounds");
  }
  frame();
  c.restore();
  c.translate(left, top - scroll * zoom);
  c.scale(zoom, zoom);
  const [tx, ty, flight] = interpolate(actions, t, 0.63);
  const press = actions.findLast((a) => a[0] <= t && tap(a));
  const age = t - (press?.[0] ?? -5);
  const x = tx,
    y = ty;
  c.restore();
  const a = (side ? 1 : -1) * (0.012 * Math.sin(t * 1.75) + 0.046 * (1 - entry)),
    u = (x - 210) * zoom,
    v = (y - scroll) * zoom - h / 2 - 6 * flight;
  const px = center + slide + Math.cos(a) * u - Math.sin(a) * v,
    py = 360 + Math.sin(a) * u + Math.cos(a) * v;
  if (py > top - 14 && py < top + h + 12) pointer(px, py, age);
}
function visual(kind, progress, o, x, y, w) {
  c.save();
  c.translate(x, y);
  const scale = w / 720;
  c.scale(scale, scale);
  c.beginPath();
  c.roundRect(0, 0, 720, 405, 20);
  c.clip();
  paint(c, kind, clamp(progress), o);
  c.restore();
}
function editorial(str, x, y, sz, col = white, width = 551, medium = false) {
  const set = () => {
    c.font = (medium ? 500 : 700) + " " + sz + 'px "' + (medium ? "Velo Medium" : "Velo Bold") + '"';
  };
  set();
  const natural = c.measureText(str).width;
  if (natural > width) {
    sz *= width / natural;
    set();
  }
  c.fillStyle = col;
  c.textBaseline = "alphabetic";
  c.fillText(str, x, y);
}
function crop(img, sx, sy, sw, sh, x, y, w, r = 14) {
  c.save();
  c.beginPath();
  c.roundRect(x, y, w, (w * sh) / sw, r);
  c.clip();
  c.drawImage(img, sx, sy, sw, sh, x, y, w, (w * sh) / sw);
  c.restore();
}
function timeline(t, x, y) {
  const stage =
    t < 10.84 ? 8 : t < 12.08 ? 2 : t < 13.99 ? 3 : t < 16.75 ? 4 : t < 17.62 ? 5 : t < 18.36 ? 6 : 7;
  const img = images.ae[stage];
  const full = img.width - 25;
  // Preserve AE's own switches, layer colours, names, time ruler and CTI.
  const top = img.height - 319;
  crop(img, 12, top, full, 246, x, y, 559, 5);
  const base = img.height - 258;
  crop(img, 40, base, 610, 157, x, y + 98, 559, 8);
}
function titles(t, side) {
  const x = side ? 683 : 54,
    libView = t >= 112 && t < 181;
  let [start, kicker, head, kind, options] = cues.findLast((a) => a[0] <= t);
  let title = head;
  if (kind === "orbit") title = PanelMotion.names[options.template];
  if (libView) {
    const snd = t >= 156;
    const { rows } = tree[snd ? "sounds" : "pictures"];
    const ix = Math.max(
      0,
      rows.findLastIndex((a) => a[1] <= scrollAt(t) + 196),
    );
    const group = rows[ix][0].replace(/[_ ]+$/, "");
    kicker = snd
      ? "Sound effects"
      : ix >= 14
        ? "Still images"
        : ix >= 10
          ? "Animated icons"
          : "Video overlays";
    title = t < 114.96 ? "Overlays" : t >= 156 && t < 158 ? "Sound effects" : group;
  }
  const age = t - start,
    p = out(age / 0.43);
  c.save();
  c.translate(x, 0);
  c.globalAlpha = out(age / 0.29);
  const result = kind && !libView;
  const y = result ? 184 : 310;
  editorial(kicker, 1, y - 41, 24, "#ff5967", 525, true);
  const lines = title.split("|");
  for (const [i, line] of lines.entries()) {
    const slide = out((age - i * 0.07) / 0.54);
    editorial(line, -2, y + 40 + i * 82 + 22 * (1 - slide), result ? 69 : 82, white, 539);
  }
  if (libView) {
    const sound = t >= 156,
      ratio = scrollAt(t) / (tree[sound ? "sounds" : "pictures"].height - 430);
    const count = sound
      ? "667 sounds"
      : kicker === "Video overlays"
        ? "118 videos"
        : kicker === "Animated icons"
          ? "132 GIFs"
          : "441 images";
    editorial(count, 1, 420, 24, grey, 404, true);
    shape(2, 455, 450, 2, 1, "#ffffff30");
    shape(2, 455, Math.max(0.01, 450 * ratio), 2, 1, red);
  } else if (result) {
    const top = 274 + (lines.length - 1) * 80 + (1 - p) * 20;
    if (kind === "anchor") {
      const ae = images.ae[t < 7.47 ? 0 : 1];
      const mid = ae.width > 1900 ? 1018 : 990;
      crop(ae, mid - 328, ae.width > 1900 ? 246 : 230, 656, 340, 0, top, 550, 12);
    } else if (kind === "timeline") timeline(t, 0, top);
    else if (kind === "graphShot") {
      const img = images[actions.findLast((a) => a[0] <= t && typeof a[3] === "string")[3]];
      if (t >= 19.94 && t < 24.62) crop(img, 270, 257, 704, 706, 0, top - 17, 357);
    } else if (kind === "colour") {
      const k = t < 192.27 ? 0 : t < 193.9 ? 1 : 2;
      if (t >= 190.55) {
        const [a, b] = selected.colors[k][3].match(/rgb\([^)]+\)/g);
        const g = c.createLinearGradient(0, top, 0, top + 289);
        g.addColorStop(0, a);
        g.addColorStop(1, b);
        shape(0, top, 519, 289, 16, g);
      }
    } else if (kind === "captionSample") {
      editorial("Here is your", 0, top + 71, 58, white);
      editorial("auto generated", 0, top + 134, 58, "#e6c16b");
      editorial("caption", 0, top + 197, 58, white);
    } else if (kind === "photo") {
      editorial("Photos only", 0, top + 38, 31, grey, 525, true);
    } else if (kind === "downloaded") {
      const [, percent] = [
        [196, 0],
        [199.64, 14],
        [200.25, 48],
        [200.88, 82],
        [201.35, 100],
      ].findLast((a) => a[0] <= t);
      editorial(
        percent === 100 ? "Saved velo-400x.mp4" : percent ? percent + "%" : "Demo video",
        0,
        top + 31,
        28,
        grey,
        499,
        true,
      );
    } else if (kind === "template") {
      crop(images.hoverText, 106, 819, 633, 705, 0, top, 245, 8);
      if (t >= 58.06) c.drawImage(images.bounce[Math.floor((t - 58.06) * 30) % 75], 277, top, 151, 269);
    } else {
      const at = kind === "orbit" ? 2.4 : kind === "glass" ? 3.4 : kind === "counter" ? 1.52 : 2.85;
      visual(
        kind,
        age / at,
        kind === "beats" ? { detail: t >= 97.81 ? "Detailed" : "Balanced", color: "Green" } : options,
        0,
        top,
        527,
      );
    }
  }
  c.restore();
}
function branding(t, side) {
  const x = side ? 683 : 54;
  c.save();
  c.translate(x, 0);
  c.transform(1, 0, -0.14, 1, 0, 0);
  label("VELO", 8, 65, 23);
  label("400X", 75, 65, 23, red);
  c.restore();
}
function hero(t, end) {
  background(t, false);
  const age = end ? t - 213 : t;
  const d = out(age / 1.02);
  c.save();
  const frames = [
    ["quick", 0.085, 952],
    ["carousel", -0.026, 847],
    ["glass", -0.137, 731],
  ];
  for (let j = 0; j < frames.length; j++) {
    const [name, angle, x] = frames[j],
      p = out((age - 0.12 * j) / 1.02);
    c.save();
    c.globalAlpha = p;
    c.translate(x + 420 * (1 - p), 75 + j * 23 + Math.sin(age * 1.6 + j) * 9);
    c.rotate(angle);
    const w = 371 + j * 11,
      h = w * 1.5;
    shape(-5, -4, w + 10, h + 12, 25, "#030305");
    shape(-3, -3, w + 6, h + 6, 23, "#7f7b82");
    shape(0, 0, w, h, 22, "#010101");
    c.clip();
    const img = images[name];
    c.drawImage(img, 0, 0, w, (img.height * w) / 1260);
    c.restore();
  }
  c.translate(70, 0);
  c.globalAlpha = d;
  label("K E S H A V    W I T H    V E L O", 0, 202, 19, white, 700);
  c.save();
  c.transform(1, 0, -0.16, 1, 0, 0);
  label("VELO", 40 - 250 * (1 - d), 365, 163, white, 900);
  label("400X", 62 - 250 * (1 - out((age - 0.25) / 1)), 505, 162, red, 900);
  c.restore();
  c.globalAlpha = out((age - 0.73) / 0.64);
  label(end ? "keshavwithvelo.in" : "Inside the After Effects panel.", 2, 582, 32, white, 650, 594);
  c.restore();
  if (age < 0.93) {
    c.save();
    c.globalAlpha = 1 - ease(age / 0.93);
    c.translate(640, 360);
    c.scale(1 + age * 0.93, 1 + age * 0.93);
    c.transform(1, 0, -0.16, 1, 0, 0);
    label("400X", -661, 180, 495, red, 900, 1320);
    c.restore();
  }
  if (end) {
    c.fillStyle = "rgba(0,0,0," + ease((age - 4.43) / 0.57) + ")";
    c.fillRect(0, 0, W, H);
  }
}
function draw(i) {
  const t = i / 30;
  c.setTransform(1.5, 0, 0, 1.5, 0, 0);
  if (t < 5 || t >= 213) hero(t, t >= 213);
  else if (t >= 48.76 && t < 52) {
    background(t, false);
    c.save();
    c.textAlign = "center";
    ["Here is your", "auto generated", "caption"].forEach((line, j) => {
      const p = out((t - 48.76 - [0, 0.49, 1.36][j]) / 0.46);
      c.globalAlpha = p;
      editorial(
        line,
        640,
        269 + 110 * j + 34 * (1 - p),
        j === 1 ? 121 : 91,
        j === 1 ? "#eac66c" : white,
        1130,
      );
    });
    c.restore();
  } else {
    const side = (t >= 19 && t < 25) || (t >= 52 && t < 61) || (t >= 82 && t < 96) || (t >= 112 && t < 189);
    background(t, side);
    titles(t, side);
    panel(t, side);
    branding(t, side);
  }
  // Short diagonal wipe at chapter cuts. Temporal samples retain soft edges.
  const s = [...sections.slice(1), 48.76].find((mark) => Math.abs(t - mark) < 0.22);
  if (s) {
    const z = (t - s + 0.22) / 0.44,
      dx = lerp(-1680, 1530, ease(z));
    c.save();
    c.translate(dx, 0);
    c.transform(1, 0, -0.18, 1, 0, 0);
    const g = c.createLinearGradient(0, 0, 1580, 0);
    g.addColorStop(0, "#c31a2f");
    g.addColorStop(0.65, "#ff1938");
    g.addColorStop(1, "#a50119");
    shape(0, 0, 1540, 720, 0, g);
    c.restore();
  }
}
const accumulation = createCanvas(1920, 1080),
  acc = accumulation.getContext("2d");
async function frameAt(i) {
  const t = i / FPS;
  await prepare(t);
  // 180 degree shutter on moving panels and type. Settled text and the
  // extension screenshots stay at full sharpness.
  const cut = [...sections, 48.76].some((mark) => Math.abs(t - mark) < 0.235);
  const moving =
    cut ||
    cues.some(([mark]) => t >= mark && t < mark + 0.45) ||
    [0, 213, 48.76, 49.25, 50.12].some((mark) => t >= mark && t < mark + 1.36);
  const travel = actions.some(([mark]) => t > mark - 0.59 && t < mark) || (t >= 112 && t <= 180);
  const samples = cut ? 5 : moving ? 3 : travel ? 2 : 1;
  if (samples === 1) {
    draw(i);
    return;
  }
  for (let j = 0; j < samples; j++) {
    draw(Math.max(0, i + (0.5 - (j + 0.5) / samples) * (cut ? 0.77 : 0.5)));
    acc.globalAlpha = 1 / (j + 1);
    acc.drawImage(canvas, 0, 0);
  }
  c.save();
  c.resetTransform();
  c.drawImage(accumulation, 0, 0);
  c.restore();
}
function score() {
  const hz = 44100,
    n = hz * seconds,
    wave = new Float32Array(n);
  let rng = 33;
  function noise() {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    return rng / 2147483648 - 1;
  }
  function add(start, len, fn) {
    const ix = Math.round(start * hz);
    for (let j = 0; j < hz * len && ix + j < n; j++) if (ix + j >= 0) wave[ix + j] += fn(j / hz);
  }
  const sin = (u) => Math.sin(2 * Math.PI * u);
  for (let i = 0; i < seconds * 4; i++) {
    const t = i / 4,
      bar = Math.floor(t / 2) % 4,
      note = [0, -5, 3, -2][bar],
      f = 55 * 2 ** (note / 12);
    const soft = t < 4 || t >= 213 || (t >= 48 && t < 52);
    if (i % 8 === 0) {
      const a = f * 4,
        b = a * 2 ** ([3, 7, 4, 4][bar] / 12);
      add(
        t,
        2.45,
        (r) =>
          0.046 *
          (sin(a * r) + sin(1.503 * a * r) + sin(b * r) + sin(a * 0.999 * r)) *
          (1 - Math.exp(-6 * r)) *
          Math.exp(-1.28 * r),
      );
    }
    if (i % 4 === 0 || i % 8 === 3) {
      add(
        t,
        0.85,
        (r) =>
          (soft ? 0.09 : 0.16) *
          Math.exp(-4 * r) *
          (1 - Math.exp(-14 * r)) *
          (sin(f * r) + 0.49 * sin(f * 2 * r)),
      );
    }
    if (i % 2 === 0) {
      if (!soft)
        add(t, 0.45, (r) => 0.31 * Math.exp(-13 * r) * sin(47 * r + 4.2 * (1 - Math.exp(-40 * r))));
      if (!soft && i % 4 === 2)
        add(t, 0.23, (r) => 0.054 * noise() * Math.exp(-22 * r) + 0.05 * sin(190 * r) * Math.exp(-36 * r));
    } else {
      const freq = f * 2 ** ([24, 31, 36, 31, 24, 38, 31, 43][(i >> 1) % 8] / 12);
      add(
        t,
        0.68,
        (r) => (soft ? 0.055 : 0.042) * sin(freq * r) * Math.exp(-7 * r) * (1 - Math.exp(-90 * r)),
      );
      if (!soft) add(t, 0.066, (r) => 0.044 * noise() * Math.exp(-59 * r));
    }
  }
  require("./mix.cjs")(wave, audio);
}
(async () => {
  if (process.argv.includes("--audio-only")) return score();
  const ids = new Set(actions.map((a) => a[3]).filter((a) => typeof a === "string"));
  for (const [id, src] of Object.entries({
    library: "initial",
    folders: "folders",
    expanded: "expanded",
    sfx: "sfx",
    sounds: "sounds",
  })) {
    ids.delete(id);
    images[id] = await loadImage(path.join(lib, src + ".png"));
  }
  images.ae = [];
  for (let i = 0; i <= 8; i++) {
    const img = await loadImage(path.join(temp, "take" + i + ".png"));
    if (img.width < 1700) throw Error("Incomplete timeline capture " + i);
    images.ae.push(img);
  }
  for (const name of ["pictures", "sounds"]) {
    images[name + "Strip"] = [];
    for (const i of tree[name].offsets.keys())
      images[name + "Strip"].push(await loadImage(path.join(lib, name + i + ".png")));
  }
  for (const id of ids) {
    const height = /auto|english|lang|three|sentence|styled|wordfade|edit|ready/.test(id)
      ? 1300
      : /depth|value/.test(id)
        ? 990
        : 745;
    images[id] = await loadImage(
      await sharp(path.join(dir, id + ".png"))
        .extract({ left: 0, top: 0, width: 1260, height: 3 * height })
        .png({ compressionLevel: 1 })
        .toBuffer(),
    );
  }
  for (const [name, n] of [
    ["bounce", 75],
    ["grid", 90],
  ]) {
    images[name] = [];
    for (let j = 0; j < n; j++)
      images[name].push(await loadImage(path.join(dir, name, String(j).padStart(3, "0") + ".png")));
  }
  if (process.argv.includes("--verify")) {
    for (let t = 0; t < seconds; t += 0.49) {
      await prepare(t);
      draw(t * 30);
      c.getImageData(0, 0, 1, 1);
    }
    console.log("Shot timeline passed");
    return;
  }
  if (process.argv.includes("--check"))
    for (const time of [
      2, 7.89, 11.1, 12.74, 15.1, 18.75, 21.32, 22.63, 24, 30.88, 44.19, 46.5, 50.9, 59, 67.22, 72, 86.92,
      116.5, 121, 131, 147, 157.38, 171, 191.33, 192.83, 194.53, 198, 202.83, 206, 215,
    ]) {
      await frameAt(Math.round(time * FPS));
      await sharp(canvas.toBuffer("image/png"))
        .resize(640)
        .png()
        .toFile(path.join(temp, "r" + Math.floor(time) + ".png"));
    }
  draw(72);
  fs.writeFileSync(path.join(temp, "poster-v3.webp"), canvas.toBuffer("image/webp", 92));
  if (process.argv.includes("--check")) return;
  score();
  const proc = spawn(
    process.env.FFMPEG || "ffmpeg",
    [
      "-loglevel",
      "error",
      "-y",
      "-f",
      "rawvideo",
      "-pix_fmt",
      "rgba",
      "-s",
      "1920x1080",
      "-r",
      "30",
      "-i",
      "pipe:0",
      "-f",
      "s16le",
      "-ar",
      "44100",
      "-ac",
      "1",
      "-i",
      audio,
      "-c:v",
      "libx264",
      "-threads",
      "4",
      "-crf",
      "18",
      "-preset",
      "veryfast",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      "-c:a",
      "aac",
      "-b:a",
      "160k",
      process.env.VELO_FILM || "assets/velo-400x.mp4",
    ],
    { stdio: ["pipe", "inherit", "inherit"] },
  );
  const completed = once(proc, "exit");
  try {
    for (let i = 0; i < seconds * FPS; i++) {
      await frameAt(i);
      const pixels = c.getImageData(0, 0, canvas.width, canvas.height).data;
      if (!proc.stdin.write(Buffer.from(pixels.buffer))) await once(proc.stdin, "drain");
      if (i % 300 === 0) {
        fs.writeFileSync(path.join(temp, "film-progress.txt"), i / FPS + "s");
        console.log(i / FPS + "s");
      }
    }
  } finally {
    proc.stdin.end();
  }
  const [code] = await completed;
  process.exitCode = code;
  console.log("Encoder exit " + code);
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
