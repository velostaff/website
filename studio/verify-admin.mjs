// Disposable admin exercise. Run with --preview for a loopback-only demo.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { createPreview } from "../store.mjs";

const req = createRequire(path.resolve("backend/package.json"));
const express = req("express");
const demo = process.argv.includes("--preview");
const temp = fs.mkdtempSync(path.join(os.tmpdir(),"kwv-admin-"));
const output = path.join(os.tmpdir(),"kwv-admin-shots");
const random = () => randomBytes(32).toString("hex");
const initial = process.cwd();
process.chdir(temp);
for (const k of Object.keys(process.env)) {
  if (/^(KWV|SMTP|RESEND|RAZORPAY|STRIPE|SUPPORT|MONGODB|ADMIN_|GOOGLE|TELEGRAM|DISCORD|BREVO|EXTENSION|DOWNLOAD|LEGACY|WEBHOOK|MASTER_)/i.test(k))
    delete process.env[k];
}
Object.assign(process.env, {
  NODE_ENV:"test", DATABASE_PATH:path.join(temp,"admin.sqlite"),
  LICENSE_EXPIRY_DAYS:"0",
  JWT_SECRET:random(), LICENSE_HASH_SECRET:random(), KWV_SUPPORT_V3:"0",
});
await import("../backend/src/db/init.js");
const { db } = await import("../backend/src/db/connection.js");
const { generateLicenseKey, hashLicenseKey } = await import("../backend/src/utils/license.js");
const { rememberKey } = await import("../backend/src/services/adminKeys.js");
const { adminRoutes } = await import("../backend/src/routes/adminRoutes.js");
const { createTraffic, mountTraffic } = await import("../backend/src/services/traffic.js");
const { storeCors } = await import("../backend/src/middleware/storeCors.js");
const { config } = await import("../backend/src/config.js");

const names = ["Mira Shah","Arjun Nair","Divya Sen","Kabir Patel","Sana Ali","Vikram Mehta","Nina Roy","Aarav Kapoor","Aisha Jain","Rohan Singh","Anaya Das"];
const total = demo ? 65 : 5000;
const seed = db.transaction(() => {
  const user = db.prepare("INSERT INTO users(name,email,purchase_history,created_at) VALUES(?,?,?,?)");
  const license = db.prepare("INSERT INTO licenses(license_hash,license_hint,user_id,status,license_type,created_at) VALUES(?,?,?,?,?,?)");
  const event = db.prepare("INSERT INTO activation_attempts(email,license_hint,result,reason,created_at) VALUES(?,?,?,?,?)");
  const order = db.prepare("INSERT INTO purchases(user_id,product_id,payment_provider,payment_id,status,created_at) VALUES(?,'demo','test',?,'paid',?)");
  const delivery = db.prepare("INSERT INTO delivery_status VALUES('test',?,?)");
  for (let i=total-1; i>=0; i--) {
    const name = names[i%names.length];
    const email = name.toLowerCase().replace(" ",".")+(i<names.length ? "" : i)+"@example.test";
    const time = new Date(Date.now()-90000-i*3142000).toISOString();
    const paymentId = "demo_"+(21583-i);
    const history = [{paymentId,paymentProvider:"test",amount:9900,currency:"INR"}];
    const id = user.run(name,email,JSON.stringify(history),time).lastInsertRowid;
    order.run(id,paymentId,time);
    delivery.run(paymentId,i%9 === 7 ? "pending" : "sent");
    const key = generateLicenseKey();
    const status = ["inactive","active","active","inactive","active","blocked","active"][i%7];
    const record = license.run(hashLicenseKey(key),key.slice(-4),id,status, i%3===2?"lifetime":"standard",time);
    if (i%3!==2) assert.equal(rememberKey(record.lastInsertRowid,key,"purchase"),true);
    event.run(email,key.slice(-4),i%4?"success":"failed",i%4?"Activated":"Device limit reached",time);
  }
});
seed();

const app = express();
app.use(storeCors(config));
const closeTraffic = mountTraffic(app, config);
// Demo charts are independent of the real local tracker and never seed the VPS.
const history = new (req("better-sqlite3"))(":memory:");
app.locals.sampleTraffic = createTraffic(history);
const add = history.prepare("INSERT INTO traffic_totals VALUES('day',?,?,?,?)");
history.transaction(() => {
  const start = Date.now() + 330*60000 - 1826*86400000;
  const countries = ["IN","US","GB","CA","DE","AU","BR","FR","JP"];
  // Distribute the last two sample days over IST hours. Daily totals stay
  // consistent across ranges, with no traffic seeded in the future.
  const now = new Date(start+1826*86400000);
  const lastMinute = now.getUTCHours() * 60 + now.getUTCMinutes();
  const addMinute = history.prepare("INSERT INTO traffic_totals VALUES('minute',?,?,?,?)");
  history.prepare("INSERT INTO traffic_coverage VALUES('hour',?)").run(new Date(start).toISOString().slice(0,16));
  function seedHours(day, country, visits, views, end) {
    const weights = Array.from({length:end+1}, (_, m) =>
      .25 + .8 * Math.sin((m/60-3)*Math.PI/24)**2 + .45 * Math.cos(m/94)**2 + .2*Math.sin(m/19));
    const total = weights.reduce((sum,n)=>sum+n,0);
    let cumulative = 0, count = 0, extra = 0;
    weights.forEach((weight,m)=>{
      cumulative += weight;
      const next = Math.round(visits * cumulative / total);
      const more = Math.round((views-visits) * cumulative / total);
      if (next !== count || more !== extra) {
        const time = new Date(m*60000).toISOString().slice(11,16);
        addMinute.run(day+"T"+time,country,next-count,next-count+more-extra);
      }
      count = next;
      extra = more;
    });
  }
  for (let i=0; i<=1826; i++) {
    const day = new Date(start+i*86400000).toISOString().slice(0,10);
    const traffic = (110 + i*.51) * (1 + .19*Math.sin(i/31) + .08*Math.cos(i/12) + .15*Math.sin(i*2.1));
    countries.forEach((country,j)=>{
      const visits = Math.round(traffic * [46,19,11,7,6,4,3,2,2][j]/100 * (1+.14*Math.cos(i/53+j)));
      const views = Math.round(visits*(1.9+.47*Math.sin(i/24+j)));
      add.run(day,country,visits,views);
      if (i>=1825) seedHours(day,country,visits,views,i===1826 ? lastMinute : 1439);
    });
  }
  history.exec("INSERT INTO traffic_totals SELECT 'hour',substr(period,1,13),country,SUM(visits),SUM(views) FROM traffic_totals WHERE unit='minute' GROUP BY substr(period,1,13),country");
  history.exec("INSERT INTO traffic_totals SELECT 'month',substr(period,1,7),country,SUM(visits),SUM(views) FROM traffic_totals WHERE unit='day' GROUP BY substr(period,1,7),country");
})();
app.use(express.json());
if (demo) app.use((req,res,next) => {
  if (req.method !== "GET" && !/^\/api\/admin\/(?:dev-login|local-setup|login|records\/[a-z]+|manual-license|licenses\/\d+\/reveal)$/.test(req.path))
    return res.status(403).json({error:"This demo only saves test licenses."});
  next();
});
app.use("/api/admin",adminRoutes);
const listen = (server,port=0) => new Promise((ok,fail) => {
  const instance=server.listen(port,"127.0.0.1",()=>ok(instance));
  instance.once("error",fail);
});
const api = await listen(app);
const web = await listen(createPreview(api.address().port),demo ? Number(process.env.STORE_PORT || 8084) : 0);
const url = "http://localhost:"+web.address().port+"/admin/";
function shutdown(){
  api.close(); web.close();
  closeTraffic(); app.locals.sampleTraffic.close();
  db.close();
  process.chdir(initial);
  fs.rmSync(temp,{recursive:true,force:true});
}
if (demo) {
  console.log("Temporary demo •",url);
  process.once("SIGINT",shutdown);
  process.once("SIGTERM",shutdown);
} else {
  fs.mkdirSync(output,{recursive:true});
  const { chromium } = req("playwright-core");
  const browser = await chromium.launch({channel:"chrome",headless:true});
  const ctx = await browser.newContext({viewport:{width:1440,height:920}});
  await ctx.route("**/*",route=>route.request().url().startsWith("http://localhost:") ? route.continue():route.abort());
  const p = await ctx.newPage();
  p.setDefaultTimeout(6000);
  const errors = [];
  p.on("pageerror",e=>errors.push(e.message));
  p.on("dialog",d=>d.accept());
  await p.addInitScript(()=>Object.defineProperty(navigator,"clipboard",{value:{writeText:async text=>{window.demoClip=text}}}));
  const shot = name=>p.screenshot({path:path.join(output,name+".png"),animations:"disabled"});
  const section = name=>p.click(`nav [data-route="${name}"]`);
  const rows = () => p.waitForSelector('.results:not([aria-busy=true]) tbody tr');
  const fits = async () => assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  const password = random();
  try {
    for (const alias of ["/admin.html","/admin.php"]) {
      await p.goto(new URL(alias,url).href);
      await p.waitForSelector("#local:visible");
      assert.equal(await p.locator("#licenseDialog").count(),1);
    }
    await p.goto(url);
    await p.click("#local");
    await section("Licenses");
    await rows();
    const firstEye = p.locator('tbody tr:first-child [data-row=view] .keyEye');
    await firstEye.waitFor();
    assert.equal(await p.locator("tbody tr:nth-child(3) [data-row=view]").count(), 0);
    const firstKey = db.prepare("SELECT * FROM licenses ORDER BY id DESC LIMIT 1").get();
    await shot("preview-eye");
    await firstEye.click();
    await p.waitForSelector('#licenseDialog [name=repeat]');
    assert.equal(await p.locator("#licenseDialog output").count(),0);
    await p.fill('#licenseDialog [name=email]',"owner@example.test");
    await p.fill('#licenseDialog [name=password]',password);
    await p.fill('#licenseDialog [name=repeat]',password);
    await p.click("#licenseDialog .primary");
    await p.waitForSelector("#licenseDialog output");
    const firstReveal = await p.textContent("#licenseDialog output");
    assert.equal(hashLicenseKey(firstReveal), firstKey.license_hash);
    assert.deepEqual(db.prepare("SELECT * FROM licenses WHERE id=?").get(firstKey.id),firstKey);
    await p.click("#licenseDialog .primary");
    assert.equal(await p.evaluate(()=>window.demoClip), firstReveal);
    await p.click(".done");
    assert.ok(!(await p.content()).includes(firstReveal));
    await p.click("#signout");
    await p.fill('#login [name=email]',"owner@example.test");
    await p.fill('#login [name=password]',password);
    await p.click("#submitLogin");
    await p.waitForSelector(".stats");
    await p.waitForSelector('#liveTraffic[data-status=ready]');
    assert.equal(await p.textContent("#liveTraffic b"), "0");
    await shot("overview");
    await section("Traffic");
    await p.waitForSelector(".trafficBlank a");
    await shot("traffic-empty");
    await section("Overview");
    await p.waitForSelector(".stats");
    await p.waitForSelector('#liveTraffic[data-status=ready]');
    const shop = await ctx.newPage();
    const arrived = performance.now();
    const pulse = shop.waitForResponse(r=>r.url().endsWith("/api/traffic"),{timeout:6000});
    await shop.goto(new URL("/contact.html",url).href);
    assert.equal((await pulse).status(),204);
    const secondTab = await ctx.newPage();
    const repeat = secondTab.waitForResponse(r=>r.url().endsWith("/api/traffic"),{timeout:6000});
    await secondTab.goto(new URL("/privacy.html",url).href);
    assert.equal((await repeat).status(),204);
    await p.bringToFront();
    await p.waitForFunction(()=>document.querySelector("#liveTraffic b").textContent==="1",null,{timeout:5000});
    const delay = Math.round(performance.now()-arrived);
    console.log("Local visit to live update (ms)", delay);
    assert.ok(delay < 5000);
    await p.click("#liveTraffic button");
    await p.waitForSelector('.sampleToggle:text("Show sample history")');
    await p.waitForSelector(".recentList > div:nth-child(2)");
    assert.match(await p.innerText(".recentList"), /Privacy/);
    assert.match(await p.innerText(".recentList"), /Contact/);
    assert.deepEqual(await p.locator(".recentList b").allTextContents(), ["Visitor 1","Visitor 1"]);
    const tick = await p.textContent(".trafficFeed summary time");
    await p.waitForFunction(last => document.querySelector(".trafficFeed summary time").textContent !== last, tick, { timeout: 5500 });
    await p.click('[data-period="24h"]');
    await p.waitForSelector(".hourlyBreakdown");
    assert.equal(await p.textContent(".trafficMetrics > div:first-child b"), "1");
    assert.equal(await p.textContent(".trafficMetrics > div:nth-child(2) b"), "2");
    await shot("traffic-local");
    await p.click(".sampleToggle");
    await p.waitForSelector('.sampleToggle:text("Show local data")');
    assert.match(await p.textContent(".sampleToggle"),/Sample history/);
    const hours = await p.locator(".hourRow").count();
    assert.ok(hours===24 || hours===25);
    assert.equal(await p.locator(".peakHour").count(),1);
    await shot("traffic-24h");
    await p.locator(".hourlyBreakdown").scrollIntoViewIfNeeded();
    await shot("hourly-table");
    for (const width of [1024,768,390,320]) {
      await p.setViewportSize({width,height:900});
      await fits();
      if (width===390) await shot("hourly-mobile");
    }
    await p.setViewportSize({width:1440,height:920});
    await p.evaluate(()=>window.scrollTo(0,0));
    await p.click('[data-period="5y"]');
    await p.waitForSelector('.plot input[max="59"]');
    await shot("traffic");
    await p.click('[data-metric=views]');
    await p.locator(".plot input").focus();
    await p.keyboard.press("Home");
    assert.match(await p.textContent(".pointCursor span"),/visits/);
    for (const [period,max] of [["7d","6"],["30d","29"],["12m","11"],["5y","59"]]) {
      await p.click('[data-period="'+period+'"]');
      await p.waitForSelector('.plot input[max="'+max+'"]');
    }
    for(const width of [1024,768,390,320]) {
      await p.setViewportSize({width,height:900});
      await fits();
      if(width===390) await shot("traffic-mobile");
    }
    await p.setViewportSize({width:1440,height:920});
    await p.click(".sampleToggle");
    await p.waitForSelector('.sampleToggle:text("Show sample history")');
    assert.equal(await p.textContent(".trafficMetrics > div:first-child b"), "1");
    assert.equal(await p.textContent(".trafficMetrics > div:nth-child(2) b"), "2");
    await secondTab.close();
    await shop.close();
    await section("Overview");
    await p.waitForSelector(".stats");
    await p.click('.shortcuts [data-route="Licenses/manual-license"]');
    await p.waitForSelector('#licenseDialog [name=name]');
    const validity = p.locator('#licenseDialog [name=expiryDays]');
    assert.equal(await validity.isDisabled(),true);
    assert.equal(await validity.getAttribute("placeholder"),"No expiry");
    await p.selectOption('#licenseDialog [name=licenseType]',"trial");
    assert.equal(await validity.isEnabled(),true);
    assert.equal(await validity.evaluate(el => el.required),true);
    await validity.fill("7");
    for (const type of ["lifetime","standard"]) {
      await p.selectOption('#licenseDialog [name=licenseType]',type);
      assert.equal(await validity.isDisabled(),true);
      assert.equal(await validity.inputValue(),"");
    }
    await p.keyboard.press("Escape");
    await section("Overview");
    await p.waitForSelector(".stats");
    for(const page of ["Licenses","Customers","Activity"]) {
      const start=performance.now();
      await section(page);
      await rows();
      console.log(page, "local click to first page (ms)",Math.round(performance.now()-start));
      assert.equal(await p.locator("tbody tr").count(),20);
      await shot(page);
      await p.click('[aria-label="Next page"]');
      await p.waitForSelector('.pagination span:text("21–40")');
      await p.fill("[name=filter]","mira.shah@example.test");
      await p.waitForSelector('.pagination span:text("1–1 of 1")');
      await fits();
    }
    await section("Customers");
    await rows();
    await p.locator('[data-row=licenses]').first().click();
    await rows();
    assert.equal(await p.locator("tbody tr").count(),1);
    await p.click("#issue");
    await shot("create");
    await p.fill('#licenseDialog [name=name]',"Test Editor");
    await p.fill('#licenseDialog [name=email]',"new-editor@example.test");
    await p.click("#licenseDialog .primary");
    await p.waitForSelector("#licenseDialog output");
    await shot("created");
    const key = await p.textContent("#licenseDialog output");
    assert.match(await p.locator("#licenseDialog").innerText(),/No expiry/);
    assert.equal(db.prepare("SELECT expiry_date FROM licenses WHERE license_hash=?").get(hashLicenseKey(key)).expiry_date,null);
    assert.equal(await p.evaluate(()=>window.demoClip),key);
    await p.click(".done");
    await p.reload();
    await rows();
    assert.ok(!(await p.content()).includes(key));
    assert.ok((await p.locator("tbody tr").first().innerText()).includes("new-editor@example.test"));
    assert.match(await p.locator("tbody tr").first().innerText(),/No expiry/);
    await p.locator('[data-row=view]').first().click();
    await p.fill("#licenseDialog [name=password]",random());
    await p.click("#licenseDialog .primary");
    await p.waitForSelector('#licenseDialog [role=alert]:not(:empty)');
    assert.equal(await p.locator("#licenseDialog output").count(),0);
    assert.ok(!(await p.content()).includes(key));
    await p.fill("#licenseDialog [name=password]",password);
    await p.click("#licenseDialog .primary");
    await p.waitForSelector("#licenseDialog output");
    assert.equal(await p.textContent("#licenseDialog output"),key);
    await p.evaluate(()=>navigator.clipboard.writeText=async()=>{throw Error("denied")});
    await p.click("#licenseDialog .primary");
    assert.equal(await p.evaluate(()=>window.getSelection().toString()),key);
    await p.keyboard.press("Escape");
    await p.waitForSelector("#licenseDialog",{state:"hidden"});
    assert.ok(!(await p.content()).includes(key));
    await p.locator(".more").first().click();
    await p.waitForSelector(".operation");
    await shot("manage");
    await p.keyboard.press("Escape");
    await p.selectOption("#states","blocked");
    await rows();
    assert.equal(await p.locator('tbody .badge[data-state="blocked"]').count(),20);
    assert.equal(await p.locator("tbody [data-row=view]").count(),0);
    await p.selectOption("#states","");
    await rows();
    for (const width of [1280,1024,768,390,320]) {
      await p.setViewportSize({width,height:840});
      await fits();
      if (width===390 || width===1024) await shot("width"+width);
    }
    for (const name of ["Replacements","Customers","Activity","Releases","Pricing","Coupons","Reviews","Updates","Settings","Overview"]) {
      await section(name);
      await p.waitForSelector("#workspace :is(article, form, .empty)");
      if (["Customers","Activity"].includes(name)) await rows();
      await fits();
      assert.equal(await p.locator('#workspace .empty h2:text("Couldn’t load")').count(),0,name);
    }
    await p.click("#signout");
    await p.waitForSelector("#login");
    assert.deepEqual(errors,[]);
    console.log("Desktop + mobile, navigation, pagination, search, copy and recovery passed.");
  } catch(err) {
    console.error("Browser errors",errors);
    await shot("fail");
    throw err;
  } finally {
    await browser.close();
    shutdown();
  }
}
