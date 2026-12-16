// Optional closed captions for both store players.
const { lines, folder } = require("./voice.cjs"),
  fs = require("node:fs"),
  path = require("node:path");
const stamp = (x) => new Date(Math.round(x * 1000)).toISOString().slice(11, 23);
const cues = ["WEBVTT"];
for (const [i, [t, line]] of lines.entries()) {
  const file = path.join(folder, i + ".wav");
  const length = (fs.statSync(file).size - 44) / 96000;
  const until = Math.min(t + length, (lines[i + 1]?.[0] || 218) - 0.13);
  const copy = line
    .replaceAll("Velo four hundred X", "Velo 400X")
    .replace("M P three", "MP3")
    .replace("Keshav with Velo dot in", "keshavwithvelo.in");
  const phrases = copy.split(/(?<=[.!?]) (?=[A-Z])/);
  let cursor = t;
  for (const phrase of phrases) {
    const end = phrase === phrases.at(-1) ? until : cursor + ((until - t) * phrase.length) / copy.length;
    const words = phrase.split(" ");
    let text = phrase;
    if (phrase.length > 44) {
      let k = 1;
      for (let n = 1; n < words.length; n++)
        if (
          Math.abs(phrase.length / 2 - words.slice(0, n).join(" ").length) <
          Math.abs(phrase.length / 2 - words.slice(0, k).join(" ").length)
        )
          k = n;
      text = words.slice(0, k).join(" ") + "\n" + words.slice(k).join(" ");
    }
    cues.push(stamp(cursor) + " --> " + stamp(end) + "\n" + text);
    cursor = end;
  }
}
const vtt = cues.join("\n\n") + "\n";
fs.writeFileSync("studio/velo-en.vtt", vtt);
// Keep both players functional even when opening the preview offline.
const html = fs.readFileSync("index.html", "utf8");
const marker = /<script type="text\/vtt" id="filmCaptions">[\s\S]*?<\/script>/;
if (!marker.test(html)) throw Error("Missing film caption track");
fs.writeFileSync(
  "index.html",
  html.replace(marker, () => '<script type="text/vtt" id="filmCaptions">' + vtt + "</script>"),
);
console.log("English cues", cues.length - 1);
