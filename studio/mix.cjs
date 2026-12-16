// Offline, mono 44.1 kHz master. Voice + ducked score + sparse accents.
const { execFileSync } = require("node:child_process"),
  fs = require("node:fs"),
  path = require("node:path");
const { folder, lines } = require("./voice.cjs");
const base =
  process.env.VELO_LEGACY ||
  "C:/Program Files (x86)/Common Files/Adobe/CEP/extensions/KESHAVWITHVELO-Legacy";
function samples(file, filters) {
  const out = execFileSync(
    process.env.FFMPEG || "ffmpeg",
    ["-v", "error", "-i", file, "-af", filters, "-ar", "44100", "-ac", "1", "-f", "f32le", "pipe:1"],
    { maxBuffer: 16e6, windowsHide: true },
  );
  return new Float32Array(out.buffer, out.byteOffset, out.byteLength / 4);
}
module.exports = function mix(music, dest) {
  const hz = 44100,
    n = music.length,
    track = new Float32Array(n),
    gain = new Float32Array(n).fill(0.45);
  function add(data, t, loudness, maxLen = 12, speech = false) {
    const at = Math.round(t * hz),
      len = Math.min(data.length, hz * maxLen, n - at);
    let peak = 0,
      sum = 0;
    for (let i = 0; i < len; i++) {
      peak = Math.max(peak, Math.abs(data[i]));
      sum += data[i] * data[i];
    }
    if (!peak) throw Error("No signal at " + t);
    const g = speech ? Math.min(0.94 / peak, loudness / Math.sqrt(sum / len)) : loudness / peak;
    for (let i = 0; i < len; i++)
      track[i + at] += data[i] * g * Math.min(1, i / 95, (len - i) / (speech ? 800 : 2500));
    if (speech)
      for (let j = Math.round(-0.19 * hz); j < len + 0.35 * hz && at + j < n; j++) {
        gain[at + j] = Math.min(
          gain[at + j],
          0.207 + 0.243 * Math.max(0, -j / (0.19 * hz), (j - len) / (0.35 * hz)),
        );
      }
  }
  for (const [i, [start, line]] of lines.entries()) {
    const file = path.join(folder, i + ".wav"),
      room = (lines[i + 1]?.[0] || 218) - start - 0.13;
    const tempo = Math.max(1, fs.statSync(file).size / 96000 / room);
    const data = samples(
      file,
      "highpass=f=85,acompressor=threshold=0.11:ratio=2.4:attack=12:release=110,atempo=" + tempo,
    );
    add(data, start, 0.143, room, true);
  }
  const fx = [
    [0.22, "Whooshes/LowWhoosh.wav", 0.21, 1.5],
    [7.47, "Button __/Button, Cursor, Select  (2).wav", 0.16, 0.4],
    [10.78, "Paper/Paper (1).wav", 0.12, 0.36],
    [13.98, "Button __/Button, Cursor, Select  (3).wav", 0.1, 0.35],
    [24.73, "Whooshes/Whoosh14.wav", 0.12, 0.57],
    [38.47, "Button __/Button, Cursor, Select  (1).wav", 0.115, 0.34],
    [48.43, "Whooshes/Whoosh4.wav", 0.113, 0.7],
    [61.82, "Button __/Button, Cursor, Select  (5).wav", 0.11, 0.32],
    [82, "Whooshes/Whoosh20.wav", 0.14, 0.55],
    [99.49, "Button __/Button, Cursor, Select  (3).wav", 0.1, 0.35],
    [113.42, "Button __/Button, Cursor, Select  (4).wav", 0.115, 0.33],
    [156.95, "Button __/Button, Cursor, Select  (1).wav", 0.14, 0.33],
    [164.95, "Button __/Button, Cursor, Select  (1).wav", 0.38, 0.65],
    [167.21, "Hits/Hit (4).wav", 0.33, 1.17],
    [170.16, "Paper/Paper (3).wav", 0.35, 1.4],
    [177.84, "Whooshes/Whoosh14.wav", 0.32, 1.15],
    [200.15, "Button __/Button, Cursor, Select  (3).wav", 0.115, 0.37],
    [212.8, "Whooshes/LowWhoosh.wav", 0.16, 1.17],
  ];
  for (const [t, name, level, d] of fx)
    add(samples(path.join(base, "SFX", name), "highpass=f=45,lowpass=f=13600"), t, level, d);
  const buf = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) {
    const a = music[i] * gain[i] + track[i];
    buf.writeInt16LE(Math.round(31700 * Math.tanh(a * 1.35) * Math.min(1, (n - i) / 6200)), i * 2);
  }
  fs.writeFileSync(dest, buf);
};
