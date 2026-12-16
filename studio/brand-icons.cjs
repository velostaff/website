// Compile the store's existing vector mark for browser and home-screen icons.
const fs = require("node:fs");
const path = require("node:path");
const sharp = require("sharp");

const root = path.resolve(__dirname, "..");
const mark = fs.readFileSync(path.join(root, "assets/velo.svg"), "utf8").match(/<path d="([^"]+)"/)[1];
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="768" height="768">
  <defs><linearGradient id="bg" x2=".8" y2="1"><stop stop-color="#27272c"/><stop offset="1" stop-color="#101014"/></linearGradient></defs>
  <rect width="64" height="64" fill="url(#bg)"/>
  <path fill="white" transform="translate(6 16)" d="${mark}"/>
</svg>`;

async function generate() {
  const sizes = [16, 32, 48, 96, 180, 192];
  const png = new Map();
  for (const size of sizes) {
    const bytes = await sharp(Buffer.from(svg)).resize(size, size).png().toBuffer();
    png.set(size, bytes);
    if (size >= 48) {
      const name = size === 180 ? "apple-touch-icon.png" : `favicon-${size}x${size}.png`;
      fs.writeFileSync(path.join(root, name), bytes);
    }
  }

  // Each ICO directory entry points to an independent PNG for that pixel density.
  const icons = [16, 32, 48, 96];
  const header = Buffer.alloc(6 + 16 * icons.length);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(icons.length, 4);
  let offset = header.length;
  icons.forEach((size, i) => {
    const entry = 6 + 16 * i;
    header[entry] = header[entry + 1] = size;
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(png.get(size).length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += png.get(size).length;
  });
  fs.writeFileSync(path.join(root, "favicon.ico"), Buffer.concat([header, ...icons.map(size => png.get(size))]));
}

generate().catch(err => { console.error(err); process.exitCode = 1; });
