// Render just the store masthead. All personalized details and actions remain HTML in the email.
const { chromium } = require("playwright-core");
const { readFileSync } = require("node:fs");
const path = require("node:path");

function asset(name, type) {
  const file = path.resolve(__dirname, "../assets", name);
  return "data:" + type + ";base64," + readFileSync(file).toString("base64");
}

(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 201 }, deviceScaleFactor: 2.5 });
    await page.setContent(`<!doctype html><html lang="en"><meta charset="utf-8">
      <style>
        @font-face { font-family: Inter; src: url("${asset("inter.woff2","font/woff2")}"); font-weight:100 900 }
        * { box-sizing:border-box }
        body { height:100vh; overflow:hidden; margin:0; font-family:Inter; color:white; background:
          radial-gradient(ellipse 44% 105% at 88% 90%,#fa183f,#73051c 44%,transparent 87%),
          radial-gradient(ellipse 57% 160% at 77% 136%,#d11630 0%,#34070f 52%,transparent 81%),
          linear-gradient(115deg,#0e0e10,#050507 61%,#170508); }
        header { position:absolute; inset:0; display:flex; flex-direction:column; justify-content:center; padding-left:40px }
        .brand { display:flex; align-items:center; gap:9px; font-size:16px; font-weight:700; letter-spacing:-.65px; }
        .brand img { width:37px; filter:drop-shadow(0 2px 3px #000a) }
        h1 { margin:21px 0 9px -3px; font-size:63px; line-height:1; font-weight:680; letter-spacing:-4.3px }
        h1 span { background:linear-gradient(165deg,#ff99a6 0,#ff3350 50%,#e3042e 92%); background-clip:text; color:transparent }
        p { font-size:15px; color:#e1e1e6; letter-spacing:-.4px; margin:0; font-weight:480 }
        aside { position:absolute; left:357px; top:28px; width:255px; height:440px; padding:3px; border-radius:23px;
          transform-origin:45% 22%; transform:perspective(690px) rotateY(-16deg) rotateX(12deg) rotateZ(10deg);
          background:linear-gradient(135deg,#7e7e82 0%,#efecee 9%,#464346 25%,#1a1b1e 58%,#eee 68%,#17171a);
          box-shadow: 1px -1px .5px #eee9, 3px 1px 0 #3c3b3e, 5px 3px 0 #1c1d1e, 6px 4px 1px #b3a3a6, 14px 15px 18px #0006 }
        aside img { width:100%; display:block; border-radius:20px; border:2px solid #000 }
        aside:after { content:''; position:absolute; inset:2px; border-radius:20px; background:linear-gradient(120deg,#fff2,transparent 41%) }
      </style>
      <header>
        <div class="brand"><img src="${asset("velo.svg","image/svg+xml")}" alt="">Keshav With Velo</div>
        <h1>Velo <span>400X</span></h1>
        <p>For Adobe After Effects</p>
      </header>
      <aside><img src="${asset("tabs/quick.webp","image/webp")}" alt=""></aside></html>`);
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].map((image) => image.decode()));
    });
    await page.screenshot({
      type: "jpeg", quality: 94,
      path: path.resolve(__dirname, "../backend/src/services/400x-purchase-cover.jpg"),
    });
  } finally {
    await browser.close();
  }
})().catch((err) => { console.error(err); process.exitCode = 1; });
