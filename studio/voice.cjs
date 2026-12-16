// Local narration, one take per cue. Cached takes also allow human pickups.
const path = require("node:path"),
  fs = require("node:fs"),
  os = require("node:os");
const folder = process.env.VELO_TAKES || path.join(os.tmpdir(), "kwv-store-test", "narration");
const lines = [
  [0.85, "Meet Velo four hundred X, for After Effects."],
  [5.1, "Select a layer. Click the bottom left point to move its anchor."],
  [10, "Split at the playhead, then sequence your layers end to end."],
  [13.65, "Add an adjustment layer above them."],
  [16.3, "Or create a camera, a null, and text."],
  [19.45, "Watch the speed graph change as you try each curve. Then click Apply."],
  [25.18, "For captions, select your audio, and switch to Auto."],
  [28.98, "Choose a language, then a full sentence or a short phrase."],
  [33.44, "Set the word count, font size, and position."],
  [38.06, "Try Luxury Stack in Caption Styler, with a word by word fade."],
  [42.77, "With your key connected, generate the captions."],
  [45.64, "Review the text, then add it to your composition."],
  [49.1, "Here is your auto generated caption."],
  [52.58, "Browse effects, shakes and colours in the preset library."],
  [57.32, "Hover over a text preset to see it move."],
  [61.45, "Open Liquid Glass. Choose from ten shapes."],
  [66.1, "Here's the star."],
  [67.88, "Set the width and height, then try a rectangle."],
  [72.55, "For a counter, choose what goes before and after the number."],
  [77.63, "Set the depth, save it, then click to extrude."],
  [82.32, "Select your layers and open Carousel Pro. Each tile shows a different layout."],
  [88.16, "Try a wave wall, a helix, or a stack that snaps into place."],
  [96.23, "Choose an audio layer, set the sensitivity, and generate beat markers."],
  [101.28, "Set a noise threshold to find silent gaps."],
  [105.16, "Use Audio Cleaner to reduce background noise."],
  [109.1, "Or extract an M P three from a video."],
  [112.35, "Let's open the actual overlays library. Expand a folder to see what's inside."],
  [118.3, "Here you'll find light leaks, particles, and fire."],
  [123.6, "There are green screen clips, hearts, and ink, too."],
  [129.3, "Next, the animated icons. Each set has its own folder."],
  [
    136.45,
    "For stills, browse the image folders. Start with emoji, or build a title from magazine letters.",
  ],
  [145.22, "Keep scrolling for flowers, clouds, and frames."],
  [151.15, "Double click an overlay to bring it into your project."],
  [156.21, "Switch to sound effects. Open a folder, and click a sound to listen."],
  [162.22, "You'll hear the difference between a soft button press,"],
  [166.06, "a short impact,"],
  [168.64, "and a paper rustle."],
  [172.15, "Use a transition to carry the cut,"],
  [175.38, "or choose a whoosh to follow a fast move."],
  [181.24, "Save your active composition for later."],
  [185.14, "Add an After Effects project, or a whole folder."],
  [189.18, "Choose a gradient. As you switch swatches, watch the colours change."],
  [196.34, "Paste a direct link to a video you own. Click Download."],
  [201.51, "Your clip is ready to import."],
  [204.44, "Background removal works on still photos only."],
  [209.14, "Use Enhancer for photos or video."],
  [213.54, "Explore Velo four hundred X, at Keshav with Velo dot in."],
];
module.exports = { folder, lines };
if (require.main === module)
  (async () => {
    const { KokoroTTS } = require("kokoro-js");
    const tts = await KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", {
      dtype: "q8",
      device: "cpu",
    });
    fs.mkdirSync(folder, { recursive: true });
    for (const [i, [time, line]] of lines.entries()) {
      const file = path.join(folder, i + ".wav");
      if (
        !fs.existsSync(file) ||
        !fs.existsSync(file + ".txt") ||
        fs.readFileSync(file + ".txt", "utf8") !== line
      ) {
        const speech = await tts.generate(line, { voice: "af_heart", speed: 1.04 });
        await speech.save(file);
        fs.writeFileSync(file + ".txt", line);
      }
      const sec = fs.statSync(file).size / 96000;
      const room = (lines[i + 1]?.[0] || 218) - time;
      if (sec > room + 0.1) console.log(i, sec.toFixed(2), room.toFixed(2));
    }
    console.log("Narrated", lines.length);
  })().catch((e) => {
    console.error(e.message.slice(0, 230));
    process.exitCode = 1;
  });
