// Records the two screen clips of the demo video (no captions: voice and titles are added in the
// HyperFrames edit). Frames come from the CDP screencast at DPR 2.4, ffmpeg makes 1080p MP4s.
//   A · /demo     influencer sends → board sorts → agent fixes → revision → v2 approved
//   B · /story    yeniyest.jpeg → AI Agent reads → rules decide → findings + precedent → "Böyle düzeltilirse"
// Each clip also writes <clip>.marks.json: seconds from the clip start of each beat, for timing the voice.
// Usage (dev server running): node sunum/record-clips.mjs [A|B]   (needs playwright-core and Google Chrome)
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const BASE = process.env.BASE ?? "http://localhost:3000";
const OUT = path.resolve(process.env.OUT ?? "sunum/clips");
const W = 1600, H = 900, DPR = 2.4, OUT_W = 1920, OUT_H = 1080;
const only = process.argv[2];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--hide-scrollbars"] });

/** Cursor + click ripple, top frame only. */
const overlay = () => {
  if (window.top !== window) return;
  const install = () => {
    const css = document.createElement("style");
    css.textContent = `
      #rec-cursor { position: fixed; left: 0; top: 0; width: 30px; height: 30px; z-index: 2147483600; pointer-events: none;
        transform: translate(1700px, 1000px); filter: drop-shadow(0 3px 6px rgb(0 0 0 / .35)); }
      .rec-ripple { position: fixed; z-index: 2147483500; width: 56px; height: 56px; margin: -28px 0 0 -28px; border-radius: 999px;
        border: 3px solid #7c3aed; background: rgb(124 58 237 / .18); pointer-events: none;
        animation: rec-ripple .6s cubic-bezier(.2,1,.3,1) forwards; }
      @keyframes rec-ripple { from { transform: scale(.3); opacity: 1 } to { transform: scale(1.25); opacity: 0 } }`;
    document.head.append(css);
    const cursor = document.createElement("div");
    cursor.id = "rec-cursor";
    cursor.innerHTML = `<svg viewBox="0 0 24 24" width="30" height="30"><path d="M4 2.5 L4 19.5 L8.6 15.4 L11.6 22 L14.6 20.7 L11.7 14.2 L18 14.2 Z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
    document.body.append(cursor);
    let pos = { x: 1700, y: 1000 };
    window.__rec = {
      move(x, y, ms) {
        return new Promise((done) => {
          const from = { ...pos }, t0 = performance.now();
          const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
          const arc = Math.min(80, Math.hypot(x - from.x, y - from.y) * 0.12);
          const step = (now) => {
            const k = Math.min(1, (now - t0) / ms), e = ease(k);
            const cx = from.x + (x - from.x) * e, cy = from.y + (y - from.y) * e - Math.sin(Math.PI * e) * arc;
            cursor.style.transform = `translate(${cx - 4}px, ${cy - 2}px)`;
            if (k < 1) requestAnimationFrame(step); else { pos = { x, y }; done(); }
          };
          requestAnimationFrame(step);
        });
      },
      click() {
        const r = document.createElement("div");
        r.className = "rec-ripple"; r.style.left = pos.x + "px"; r.style.top = pos.y + "px";
        document.body.append(r); setTimeout(() => r.remove(), 700);
        cursor.animate([{ scale: 1 }, { scale: 0.82 }, { scale: 1 }], { duration: 260 });
      },
    };
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", install); else install();
};

async function setup() {
  const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR, locale: "tr-TR", timezoneId: "Europe/Istanbul" });
  await context.addInitScript(overlay);
  const page = await context.newPage();
  page.on("pageerror", (e) => console.error("[pageerror]", e.message));
  const rec = (fn, ...args) => page.evaluate(([fn, args]) => window.__rec[fn](...args), [fn, args]);
  const point = async (locator, ms = 900) => {
    await locator.scrollIntoViewIfNeeded().catch(() => {});
    const b = await locator.boundingBox();
    if (!b) throw new Error("no box");
    await rec("move", b.x + b.width / 2, b.y + b.height / 2, ms);
  };
  const press = async (locator, ms = 900) => {
    await point(locator, ms);
    await sleep(180);
    await rec("click");
    await locator.click();
  };
  return { context, page, rec, point, press };
}

/** Starts the screencast; returns stop() which encodes the MP4 and writes the marks. */
async function film(context, page, name) {
  const dir = path.join(OUT, `${name}-frames`);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const cdp = await context.newCDPSession(page);
  const frames = [];
  cdp.on("Page.screencastFrame", async ({ data, metadata, sessionId }) => {
    const file = path.join(dir, `f${String(frames.length).padStart(5, "0")}.jpg`);
    frames.push({ file, t: metadata.timestamp });
    fs.writeFile(file, Buffer.from(data, "base64"), () => {});
    cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
  });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: Math.round(W * DPR), maxHeight: Math.round(H * DPR), everyNthFrame: 1 });
  const t0 = Date.now() / 1000;
  const marks = {};
  return {
    mark(id) { marks[id] = +(Date.now() / 1000 - t0).toFixed(2); console.log(`  ${name} ${id} @ ${marks[id]}s`); },
    async stop() {
      await cdp.send("Page.stopScreencast");
      const tEnd = Date.now() / 1000;
      await sleep(600);
      // The first frame stands in for the time before it, so marks (wall clock) line up with the video.
      const first = { ...frames[0], t: t0 };
      const all = [first, ...frames];
      const list = all.map((f, i) => `file '${f.file}'\nduration ${Math.max(0.001, (i + 1 < all.length ? all[i + 1].t : tEnd) - f.t).toFixed(4)}`);
      list.push(`file '${all.at(-1).file}'`);
      fs.writeFileSync(path.join(dir, "list.txt"), list.join("\n"));
      execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", path.join(dir, "list.txt"),
        "-vf", `scale=${OUT_W}:${OUT_H}:flags=lanczos,fps=30,format=yuv420p`, "-c:v", "libx264", "-preset", "slow", "-crf", "17",
        "-movflags", "+faststart", path.join(OUT, `${name}.mp4`)], { stdio: "inherit" });
      marks.end = +(tEnd - t0).toFixed(2);
      fs.writeFileSync(path.join(OUT, `${name}.marks.json`), JSON.stringify(marks, null, 2));
      console.log(`${name}.mp4 ${marks.end}s, ${frames.length} kare`);
    },
  };
}

// ---------- A · two-window campaign demo ----------
async function clipA() {
  const { context, page, rec, point, press } = await setup();
  await context.addInitScript(() => {
    const add = (css) => { const st = document.createElement("style"); st.textContent = css; (document.head || document.documentElement).append(st); };
    const run = () => {
      if (location.pathname.startsWith("/campaigns/")) add("aside{display:none!important}");
      if (location.pathname === "/demo") add('iframe[title^="Influencer"]{width:420px!important}');
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", run); else run();
  });
  await page.goto(`${BASE}/demo`, { waitUntil: "networkidle" });
  const board = page.frameLocator('iframe[title^="Ajans"]');
  const phone = page.frameLocator('iframe[title^="Influencer"]');
  const boardFrame = () => page.frames().find((f) => f.url().includes("/campaigns/"));
  await board.getByText("Yayına hazır").first().waitFor();
  await phone.getByText("Gönderilerim").waitFor();
  // Clean start: reset in both windows, then reload so nothing from setup is on screen.
  await boardFrame().evaluate(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "R", shiftKey: true })));
  await sleep(2500);
  await page.reload({ waitUntil: "networkidle" });
  await board.getByText("Yayına hazır").first().waitFor();
  await phone.getByRole("button", { name: /2 story gönder/ }).waitFor();
  await sleep(1500);

  const counts = async () => {
    const text = await boardFrame().evaluate(() => document.body.innerText);
    const get = (label) => Number((text.match(new RegExp(label + "\\s*(\\d+)")) ?? [])[1] ?? NaN);
    return { review: get("İnceleniyor"), fixed: get("Ajan düzeltti"), back: get("Influencer'a geri"), ready: get("Yayına hazır") };
  };
  const waitFor = async (pred, timeout = 40000) => {
    const t0 = Date.now();
    for (;;) {
      const c = await counts();
      if (pred(c)) return c;
      if (Date.now() - t0 > timeout) throw new Error("timeout " + JSON.stringify(c));
      await sleep(250);
    }
  };

  const f = await film(context, page, "A-demo");
  f.mark("start");
  await sleep(2500);
  // 1 · influencer sends
  await point(phone.getByRole("button", { name: /2 story gönder/ }), 1300);
  f.mark("send");
  await press(phone.getByRole("button", { name: /2 story gönder/ }), 300);
  await sleep(1500);
  // 2 · checks run on the board
  f.mark("checks");
  await point(board.locator("article[data-flip]").first(), 1100);
  await waitFor((c) => c.review === 0 && c.fixed + c.back + c.ready >= 9);
  f.mark("sorted");
  await sleep(1500);
  // 3 · the hero: damla-b, treatment claim
  const damlaB = board.getByRole("button", { name: /damla-b\.png ayrıntıları/ });
  f.mark("damla-open");
  await press(damlaB, 1200);
  const dialog = board.getByRole("dialog");
  await dialog.waitFor();
  await sleep(1200);
  await point(dialog.getByText("Tedavi iddiası").first(), 900).catch(() => {});
  await sleep(2200);
  f.mark("revise");
  await point(dialog.getByText("Influencer’a gidecek mesaj").or(dialog.getByText("Influencer'a gidecek mesaj")).first(), 900).catch(() => {});
  await sleep(2600);
  await press(dialog.getByRole("button", { name: /^Gönder$/ }), 900);
  await sleep(1400);
  await boardFrame().evaluate(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));
  await sleep(900);
  // 4 · the agent-fixed one is approved with one click
  f.mark("agent-fixed");
  await point(board.locator("article[data-flip]", { hasText: "@nisaakgun" }), 1100);
  await sleep(1800);
  await press(board.locator("article[data-flip]", { hasText: "@nisaakgun" }).getByRole("button", { name: "Onayla" }), 900);
  await sleep(1500);
  // 5 · influencer sees the request and sends v2
  f.mark("phone");
  const reviseBtn = phone.getByRole("button", { name: /Revize yolla/ });
  await reviseBtn.waitFor();
  await point(phone.locator("article", { hasText: "Revize yolla" }).locator("p").first(), 1100);
  await sleep(2800);
  await press(reviseBtn, 1000);
  f.mark("v2-sent");
  await sleep(800);
  await waitFor((c) => c.review === 0 && c.back === 3 && c.ready >= 5);
  f.mark("v2-ready");
  await point(board.locator("article[data-flip]", { hasText: "damla-b" }).last(), 1000).catch(() => {});
  await sleep(1200);
  await point(phone.getByText(/Onaylandı/).first(), 1000).catch(() => {});
  await sleep(2600);
  f.mark("done");
  await f.stop();
  await context.close();
}

// ---------- B · how it works: the story check ----------
async function clipB() {
  const { context, page, point, press } = await setup();
  await page.goto(`${BASE}/story`, { waitUntil: "networkidle" });
  await page.locator('input[type=file]').setInputFiles("public/demo/yeniyest.jpeg");
  await page.getByRole("button", { name: "Kontrol et" }).waitFor();
  await sleep(800);
  const f = await film(context, page, "B-story");
  f.mark("start");
  await sleep(1800);
  f.mark("check");
  await press(page.getByRole("button", { name: "Kontrol et" }), 1200);
  await sleep(400);
  f.mark("reading");
  await point(page.getByText("AI Agent · gerçek").first(), 900).catch(() => {});
  await page.getByText(/Yayına hazır değil/).first().waitFor({ timeout: 40000 });
  f.mark("result");
  await sleep(1200);
  await point(page.getByText(/Yayına hazır değil/).first(), 900);
  await sleep(1800);
  // walk the findings
  f.mark("findings");
  await page.mouse.wheel(0, 380);
  await sleep(900);
  const rows = page.locator("li", { hasText: /tedavi|uzman|inkâr|Reklam/i });
  for (let i = 0; i < Math.min(3, await rows.count()); i++) {
    await point(rows.nth(i), 800).catch(() => {});
    await sleep(1300);
  }
  f.mark("precedent");
  const prec = page.getByText(/Reklam Kurulu/).first();
  await point(prec, 900).catch(() => {});
  await sleep(2200);
  f.mark("fixtab");
  await page.mouse.wheel(0, -2000);
  await sleep(700);
  await press(page.getByRole("tab", { name: /Böyle düzeltilirse/ }), 1100);
  await sleep(3500);
  f.mark("done");
  await f.stop();
  await context.close();
}

if (!only || only === "A") await clipA();
if (!only || only === "B") await clipB();
await browser.close();
