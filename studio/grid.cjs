const fs = require("node:fs"),
  path = require("node:path"),
  { execFileSync } = require("node:child_process");
require("./legacy-panel.cjs")(2, async ({ page, wait, tab, out }) => {
  await wait(400);

  await tab("carousel");
  const animations = await page.evaluate(() => {
    const grid = document.getElementById("kwvCarouselProPanel");
    window.moves = grid.getAnimations({ subtree: true });
    for (const a of moves) {
      a.pause();
      a.currentTime = 0;
    }
    return moves.length;
  });
  console.log("carousel moving parts", animations);
  if (!animations) throw Error("missing carousel");
  fs.mkdirSync(path.join(out, "grid"), { recursive: true });
  for (let index = 0; index < 90; index++) {
    await page.evaluate((i) => {
      for (const a of moves) a.currentTime = (i / 90) * a.effect.getTiming().duration;
    }, index);
    await page.screenshot({
      clip: { x: 13, y: 160, width: 391, height: 315 },
      path: path.join(out, "grid", String(index).padStart(3, "0") + ".png"),
    });
  }

  execFileSync(process.env.FFMPEG || "ffmpeg", [
    "-loglevel",
    "error",
    "-framerate",
    "30",
    "-y",
    "-i",
    path.join(out, "grid", "%03d.png"),
    "-pix_fmt",
    "yuv420p",
    "-c:v",
    "libx264",
    "-crf",
    "16",
    "-movflags",
    "+faststart",
    "-an",
    "assets/tabs/carousel.mp4",
  ]);
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
