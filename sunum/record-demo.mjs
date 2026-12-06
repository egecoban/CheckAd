// Records the /demo page (agency board + influencer phone) as a narrated walkthrough.
// Frames come from the CDP screencast (rendered at DPR 2), then ffmpeg makes a 1080p MP4.
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const BASE = process.env.BASE ?? "http://localhost:3100";
const OUT = process.env.OUT ?? path.resolve("out");
const FRAMES = path.join(OUT, "frames");
const W = 1600, H = 900, BAR = 70, DPR = 2.4, OUT_W = 1920, OUT_H = 1080;

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(FRAMES, { recursive: true });

const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--hide-scrollbars"] });
const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR, locale: "tr-TR", timezoneId: "Europe/Istanbul" });
const page = await context.newPage();
page.on("pageerror", (e) => console.error("[pageerror]", e.message));
page.on("console", (m) => m.type() === "error" && console.error("[console]", m.text()));

// ---------- overlay (top frame only): caption bar + cursor ----------
await page.addInitScript(({ BAR }) => {
  if (window.top !== window) return;
  const install = () => {
    const css = document.createElement("style");
    css.textContent = `
      main.h-dvh { height: calc(100dvh - ${BAR}px) !important; }
      iframe[title^="Influencer"] { width: 420px !important; }
      #rec-bar { position: fixed; left: 0; right: 0; bottom: 0; height: ${BAR}px; z-index: 2147483000;
        display: flex; align-items: center; gap: 18px; padding: 0 26px; background: #ebe6f5;
        font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; }
      #rec-step { display: grid; place-items: center; min-width: 38px; height: 38px; padding: 0 14px; border-radius: 999px;
        background: #6d28d9; color: #fff; font-weight: 800; font-size: 17px; transition: transform .4s cubic-bezier(.2,1,.3,1); }
      #rec-text { color: #1d1238; font-weight: 700; font-size: 23px; letter-spacing: -0.01em;
        transition: opacity .35s ease, transform .35s ease; }
      #rec-sub { margin-left: auto; color: #5b4f78; font-size: 15px; font-weight: 600; transition: opacity .35s ease; }
      #rec-cursor { position: fixed; left: 0; top: 0; width: 30px; height: 30px; z-index: 2147483600; pointer-events: none;
        transform: translate(800px, 1000px); filter: drop-shadow(0 3px 6px rgb(0 0 0 / .35)); }
      .rec-ripple { position: fixed; z-index: 2147483500; width: 56px; height: 56px; margin: -28px 0 0 -28px; border-radius: 999px;
        border: 3px solid #7c3aed; background: rgb(124 58 237 / .18); pointer-events: none;
        animation: rec-ripple .6s cubic-bezier(.2,1,.3,1) forwards; }
      @keyframes rec-ripple { from { transform: scale(.3); opacity: 1 } to { transform: scale(1.25); opacity: 0 } }
      #rec-title { position: fixed; inset: 0; z-index: 2147483400; display: grid; place-items: center; background: rgb(29 18 56 / .86);
        color: #fff; font-family: ui-sans-serif, system-ui, -apple-system, sans-serif; text-align: center; transition: opacity .6s ease; pointer-events: none; }
      #rec-title h1 { font-size: 56px; font-weight: 800; letter-spacing: -0.03em; margin: 0 0 14px; }
      #rec-title p { font-size: 24px; font-weight: 500; opacity: .85; margin: 0; }
    `;
    document.head.append(css);
    const bar = document.createElement("div");
    bar.id = "rec-bar";
    bar.innerHTML = `<span id="rec-step">•</span><span id="rec-text"></span><span id="rec-sub">CheckAd · kampanya akışı</span>`;
    const cursor = document.createElement("div");
    cursor.id = "rec-cursor";
    cursor.innerHTML = `<svg viewBox="0 0 24 24" width="30" height="30"><path d="M4 2.5 L4 19.5 L8.6 15.4 L11.6 22 L14.6 20.7 L11.7 14.2 L18 14.2 Z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
    document.body.append(bar, cursor);
    let pos = { x: 800, y: 1000 };
    window.__rec = {
      caption(step, text) {
        const s = document.getElementById("rec-step"), t = document.getElementById("rec-text");
        t.style.opacity = "0"; t.style.transform = "translateY(8px)";
        setTimeout(() => {
          s.textContent = step; t.textContent = text;
          s.style.transform = "scale(1.15)"; setTimeout(() => (s.style.transform = "none"), 250);
          t.style.opacity = "1"; t.style.transform = "none";
        }, 320);
      },
      move(x, y, ms) {
        return new Promise((done) => {
          const from = { ...pos }, t0 = performance.now();
          const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
          // a slight arc, like a hand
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
      title(h, p) {
        let el = document.getElementById("rec-title");
        if (!el) { el = document.createElement("div"); el.id = "rec-title"; document.body.append(el); }
        el.innerHTML = `<div><h1>${h}</h1><p>${p}</p></div>`; el.style.opacity = "1";
      },
      hideTitle() { const el = document.getElementById("rec-title"); if (el) el.style.opacity = "0"; },
    };
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", install); else install();
}, { BAR });

await context.addInitScript(() => {
  if (!location.pathname.startsWith("/campaigns/")) return;
  const add = () => { const st = document.createElement("style"); st.textContent = "aside { display: none !important; }"; document.head.append(st); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", add); else add();
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rec = (fn, ...args) => page.evaluate(([fn, args]) => window.__rec[fn](...args), [fn, args]);

await page.goto(`${BASE}/demo`, { waitUntil: "networkidle" });
const board = page.frameLocator('iframe[title^="Ajans"]');
const phone = page.frameLocator('iframe[title^="Influencer"]');
const boardFrame = () => page.frames().find((f) => f.url().includes("/campaigns/"));
await board.getByText("Yayına hazır").first().waitFor();
await phone.getByText("Gönderilerim").waitFor();

// Clean start: reset the demo in both windows, then reload so nothing from setup is on screen.
await boardFrame().evaluate(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "R", shiftKey: true })));
await sleep(2500);
await page.reload({ waitUntil: "networkidle" });
await board.getByText("Yayına hazır").first().waitFor();
await phone.getByRole("button", { name: /2 story gönder/ }).waitFor();
await sleep(1500);

async function counts() {
  const text = await boardFrame().evaluate(() => document.body.innerText);
  const get = (label) => Number((text.match(new RegExp(label + "\\s*(\\d+)")) ?? [])[1] ?? NaN);
  return { review: get("İnceleniyor"), fixed: get("Ajan düzeltti"), back: get("Influencer'a geri"), ready: get("Yayına hazır") };
}
async function waitFor(pred, timeout = 40000) {
  const t0 = Date.now();
  for (;;) {
    const c = await counts();
    if (pred(c)) return c;
    if (Date.now() - t0 > timeout) throw new Error("timeout " + JSON.stringify(c));
    await sleep(250);
  }
}
async function point(locator, ms = 900) {
  await locator.scrollIntoViewIfNeeded();
  const b = await locator.boundingBox();
  if (!b) throw new Error("no box");
  await rec("move", b.x + b.width / 2, b.y + b.height / 2, ms);
}
async function press(locator, ms = 900) {
  await point(locator, ms);
  await sleep(180);
  await rec("click");
  await locator.click();
}

// ---------- recording ----------
const cdp = await context.newCDPSession(page);
const frames = [];
cdp.on("Page.screencastFrame", async ({ data, metadata, sessionId }) => {
  const file = path.join(FRAMES, `f${String(frames.length).padStart(5, "0")}.jpg`);
  frames.push({ file, t: metadata.timestamp });
  fs.writeFile(file, Buffer.from(data, "base64"), () => {});
  cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
});
await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: Math.round(W * DPR), maxHeight: Math.round(H * DPR), everyNthFrame: 1 });
const tStart = Date.now() / 1000;

// 0 · title
await rec("title", "CheckAd", "Influencer içeriği yayına girmeden önce: gönder → kontrol → revize → onay");
await rec("caption", "•", "Solda ajansın kampanya panosu, sağda influencer'ın telefonu");
await sleep(3000);
await rec("hideTitle");
await sleep(1600);

// 1 · influencer sends
await rec("caption", "1", "Influencer içeriklerini kampanyaya gönderir");
await sleep(900);
await press(phone.getByRole("button", { name: /2 story gönder/ }), 1300);
await sleep(2600);

// 2 · checks run
await rec("caption", "2", "CheckAd her içeriği Reklam Yönetmeliği m. 23/A'ya göre kontrol eder");
const firstCard = board.locator("article[data-flip]").first();
await point(firstCard, 1100);
await waitFor((c) => c.review === 0 && c.fixed + c.back + c.ready >= 9);
await sleep(1500);

// 3 · the agent fixes what it can
await rec("caption", "3", "Yalnızca etiketi eksik olanı ajan kendisi düzeltir ve yeniden okur");
const fixedCard = board.getByRole("button", { name: /@nisaakgun .*ayrıntıları/ });
await press(fixedCard, 1200);
await board.getByRole("dialog").or(board.locator('[aria-modal="true"]')).first().waitFor().catch(() => {});
await sleep(3800);
await boardFrame().evaluate(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));
await sleep(900);
await press(board.locator("article[data-flip]", { hasText: "@nisaakgun" }).getByRole("button", { name: "Onayla" }), 1000);
await sleep(2200);

// 4 · revision request
await rec("caption", "4", "Tedavi iddiası gibi riskleri ajan değiştirmez: ajans revize ister");
const damlaB = board.locator("article[data-flip]", { hasText: "damla-b.png" });
await press(damlaB.getByRole("button", { name: /Revize mesajı gönder/ }), 1300);
await sleep(3600);
await press(board.getByRole("button", { name: /^Gönder$/ }), 1100);
await sleep(1600);
await boardFrame().evaluate(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));
await sleep(1400);

// 5 · influencer sees it
await rec("caption", "5", "Influencer revize mesajını ve işaretli görseli telefonunda görür");
const reviseBtn = phone.getByRole("button", { name: /Revize yolla/ });
await reviseBtn.waitFor();
await point(phone.locator("article", { hasText: "Revize yolla" }).locator("p").first(), 1200);
await sleep(3400);
await press(reviseBtn, 1100);
await sleep(1200);

// 6 · v2 comes back and passes
await rec("caption", "6", "Yeni versiyon aynı kartta tekrar kontrol edilir: yayına hazır");
await point(board.locator("article[data-flip]", { hasText: "damla-b-v2.png" }).or(board.locator("article[data-flip]", { hasText: "v2" })).first(), 1300).catch(() => {});
await waitFor((c) => c.review === 0 && c.back === 2);
await sleep(1200);
await point(board.locator("article[data-flip]", { hasText: "damla-b" }).last(), 900).catch(() => {});
await sleep(3000);

// end
await rec("title", "Yayından önce, tek akışta", "Kontrol · ajan düzeltmesi · revize · onay — CheckAd");
await sleep(3500);

await cdp.send("Page.stopScreencast");
const tEnd = Date.now() / 1000;
await sleep(500);
await browser.close();

// ---------- encode ----------
const lastHold = tEnd - frames.at(-1).t;
const list = frames.map((f, i) => {
  const d = i + 1 < frames.length ? frames[i + 1].t - f.t : lastHold > 0 && lastHold < 10 ? lastHold : 1;
  return `file '${f.file}'\nduration ${Math.max(0.001, d).toFixed(4)}`;
});
console.log(`recording wall ${(tEnd - tStart).toFixed(1)}s`);
list.push(`file '${frames.at(-1).file}'`);
fs.writeFileSync(path.join(OUT, "list.txt"), list.join("\n"));
const span = frames.at(-1).t - frames[0].t;
console.log(`frames ${frames.length}, span ${span.toFixed(1)}s, avg fps ${(frames.length / span).toFixed(1)}`);
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", path.join(OUT, "list.txt"),
  "-vf", `scale=${OUT_W}:${OUT_H}:flags=lanczos,fps=30,format=yuv420p`, "-c:v", "libx264", "-preset", "slow", "-crf", "17",
  "-movflags", "+faststart", path.join(OUT, "checkad-demo.mp4")], { stdio: "inherit" });
console.log("done", path.join(OUT, "checkad-demo.mp4"));
