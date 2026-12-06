// Builds index.html of the demo video from the beats below: the voice is the clock. Each screen beat plays a
// stretch of a recording (A = /demo, B = /story) sped up so it lasts as long as its line of narration.
// Usage: node build.mjs   (after sunum/record-clips.mjs and sunum/voice.mjs; voice files in assets/voice)
import fs from "node:fs";
import { execFileSync } from "node:child_process";

const narration = JSON.parse(fs.readFileSync("../narration.json", "utf8")).segments;
const say = Object.fromEntries(narration.map((s) => [s.id, s.text]));
const dur = (f) => Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], { encoding: "utf8" }));
const voiceLen = Object.fromEntries(narration.map((s) => [s.id, dur(`assets/voice/${s.id}.mp3`)]));

const LEAD = 0.25; // voice starts this long after its beat
// kind card: a full-frame title; kind screen: [from, to] seconds of a recording.
const BEATS = [
  { id: "intro", kind: "card", tail: 0.8 },
  { id: "send", kind: "screen", src: "A-demo.mp4", from: 0.3, to: 6.0, tail: 0.45 },
  { id: "checks", kind: "screen", src: "A-demo.mp4", from: 6.0, to: 18.3, tail: 0.4 },
  { id: "damla", kind: "screen", src: "A-demo.mp4", from: 18.3, to: 31.2, tail: 0.4, zoom: { at: 1.4, cx: 720, cy: 390, s: 1.32 } },
  { id: "agent", kind: "screen", src: "A-demo.mp4", from: 31.2, to: 37.0, tail: 0.4 },
  { id: "phone", kind: "screen", src: "A-demo.mp4", from: 37.0, to: 42.4, tail: 0.4, zoom: { at: 0.3, cx: 1365, cy: 470, s: 1.5 } },
  { id: "v2", kind: "screen", src: "A-demo.mp4", from: 42.4, to: 52.0, tail: 1.2 },
  { id: "bridge", kind: "card", tail: 0.8 },
  // the story line is split over two stretches: reading + rules (fast), then precedent + "Böyle düzeltilirse"
  { id: "story", kind: "screen", src: "B-story.mp4", from: 1.2, to: 19.6, share: 0.52, tail: 0.3 },
  { id: "story", kind: "screen", src: "B-story.mp4", from: 19.6, to: 28.4, share: 0.48, tail: 0.9, cont: true, zoom: { at: 0.2, cx: 1010, cy: 430, s: 1.28 } },
  { id: "outro", kind: "card", tail: 1.4 },
];

let t = 0;
const clips = [];
for (const b of BEATS) {
  const v = voiceLen[b.id] * (b.share ?? 1);
  const want = (b.cont ? 0 : LEAD) + v + b.tail;
  if (b.kind === "card") {
    clips.push({ ...b, start: t, len: want });
    t += want;
    continue;
  }
  const span = b.to - b.from;
  const rate = Math.min(2.6, Math.max(0.6, span / want));
  const len = span / rate;
  clips.push({ ...b, start: t, len, rate });
  t += len;
}
const TOTAL = +(t + 0.1).toFixed(2);
const voiceAt = {};
for (const c of clips) if (!c.cont && voiceAt[c.id] === undefined) voiceAt[c.id] = c.start + LEAD;
// no two lines may overlap: a screen stretch too short for its line would make the next one talk over it
const order = Object.entries(voiceAt).sort((a, b) => a[1] - b[1]);
for (let i = 1; i < order.length; i++) {
  const [prev, at] = order[i - 1];
  if (at + voiceLen[prev] + 0.2 > order[i][1]) throw new Error(`ses üst üste biniyor: ${prev} → ${order[i][0]}`);
}

const f2 = (n) => n.toFixed(2);
const screens = clips.filter((c) => c.kind === "screen");
const cards = clips.filter((c) => c.kind === "card");
const screenStart = screens[0].start;
const screenEnd = screens.at(-1).start + screens.at(-1).len;

// One caption per line of narration; a line spread over two stretches is split at its sentence there.
const captions = [];
for (const s of narration) {
  if (voiceAt[s.id] === undefined || ["intro", "bridge", "outro"].includes(s.id)) continue;
  const parts = clips.filter((c) => c.id === s.id);
  const end = (c) => c.start + c.len;
  if (parts.length === 1) captions.push({ id: s.id, start: voiceAt[s.id], end: end(parts[0]), text: s.text });
  else {
    const cut = s.text.indexOf("Her bulgunun");
    captions.push({ id: s.id + "-1", start: voiceAt[s.id], end: end(parts[0]), text: s.text.slice(0, cut).trim() });
    captions.push({ id: s.id + "-2", start: parts[1].start, end: end(parts[1]), text: s.text.slice(cut).trim() });
  }
}

const CARD = {
  intro: `<img class="card-icon" src="assets/icon.png" alt="" />
        <h1 class="card-title">CheckAd</h1>
        <p class="card-sub">Influencer reklamları, yayına girmeden önce kontrol edilir.</p>`,
  bridge: `<p class="card-kicker">Arka planda</p>
        <h1 class="card-title card-title--q">Peki, nasıl çalışıyor?</h1>`,
  outro: `<img class="card-icon" src="assets/icon.png" alt="" />
        <h1 class="card-title">CheckAd</h1>
        <p class="card-sub">AI Agent gerçekleri çıkarır. Kararı yönetmeliğe dayanan kural motoru verir.</p>`,
};

const html = `<!doctype html>
<html lang="tr">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=1920, height=1080" />
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
    <style>
      :root {
        --ground-a: #f6f3fd;
        --ground-b: #e7defb;
        --ground-c: #cdbcf5;
        --brand: #6d28d9;
        --brand-deep: #2e1065;
        --ink: #1d1238;
        --font-display: "Inter", sans-serif;
      }
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { margin: 0; width: 1920px; height: 1080px; overflow: hidden; background: var(--ground-a); }
      #root { position: relative; width: 100%; height: 100%; font-family: var(--font-display); }
      #ground { position: absolute; inset: 0; z-index: 0; background: linear-gradient(135deg, var(--ground-a) 0%, var(--ground-b) 55%, var(--ground-c) 100%); }
      #frame { position: absolute; z-index: 1; left: 192px; top: 40px; width: 1536px; height: 864px; border-radius: 22px; overflow: hidden;
        background: #fff; box-shadow: 0 30px 80px rgb(46 16 101 / 0.28), 0 0 0 1px rgb(46 16 101 / 0.08); }
      #lens { position: absolute; inset: 0; transform-origin: 0 0; }
      #frame video { position: absolute; left: 0; top: 0; width: 1536px; height: 864px; object-fit: contain; }
      .cap { position: absolute; z-index: 2; left: 240px; right: 240px; top: 930px; height: 120px; display: flex; align-items: center; justify-content: center; }
      .cap p { color: var(--ink); font-size: 31px; line-height: 1.3; font-weight: 600; letter-spacing: -0.01em; text-align: center; text-wrap: balance; }
      .card { position: absolute; inset: 0; z-index: 20; }
      .card-bg { position: absolute; inset: 0; background: radial-gradient(120% 120% at 20% 10%, #8b5cf6 0%, var(--brand) 38%, var(--brand-deep) 100%); }
      .card-body { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 22px; color: #fff; text-align: center; }
      .card-icon { width: 132px; height: 132px; border-radius: 30px; box-shadow: 0 18px 50px rgb(0 0 0 / 0.3); }
      .card-title { font-size: 112px; font-weight: 900; letter-spacing: -0.045em; line-height: 1; }
      .card-title--q { font-size: 96px; }
      .card-kicker { font-size: 30px; font-weight: 700; letter-spacing: 0.18em; text-transform: uppercase; opacity: 0.75; }
      .card-sub { max-width: 1200px; font-size: 38px; font-weight: 600; line-height: 1.3; opacity: 0.92; }
      .card-credit { position: absolute; bottom: 64px; font-size: 28px; font-weight: 600; opacity: 0.6; }
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="${TOTAL}" data-width="1920" data-height="1080">
      <div id="ground"></div>
      <div id="frame">
        <div id="lens">
${screens
  .map(
    (c, i) => `        <video id="shot-${i + 1}" class="clip" src="assets/${c.src}" muted playsinline data-start="${f2(c.start)}" data-duration="${f2(c.len)}" data-media-start="${f2(c.from)}" data-playback-rate="${c.rate.toFixed(3)}" data-track-index="1"></video>`,
  )
  .join("\n")}
        </div>
      </div>
${captions
  .map((c) => `      <div id="cap-${c.id}" class="clip cap" data-start="${f2(c.start)}" data-duration="${f2(c.end - c.start - 0.05)}" data-track-index="2"><p>${c.text}</p></div>`)
  .join("\n")}
${cards
  .map(
    (c) => `      <div id="card-${c.id}" class="clip card" data-hold data-start="${f2(c.start)}" data-duration="${f2(c.len + (c.id === "outro" ? 0.1 : 0.35))}" data-track-index="3">
        <div class="card-bg"></div>
        <div class="card-body">
        ${CARD[c.id]}
        </div>
      </div>`,
  )
  .join("\n")}
${narration
  .filter((s) => voiceAt[s.id] !== undefined)
  .map((s) => `      <audio id="vo-${s.id}" class="clip" src="assets/voice/${s.id}.mp3" data-start="${f2(voiceAt[s.id])}" data-duration="${f2(voiceLen[s.id])}" data-volume="1" data-track-index="4"></audio>`)
  .join("\n")}
    </div>
    <script>
      const tl = gsap.timeline({ paused: true });
      const cards = ${JSON.stringify(cards.map((c) => ({ id: c.id, start: +f2(c.start), len: +f2(c.len) })))};
      for (const c of cards) {
        const sel = "#card-" + c.id;
        // arrive: the words land on a long tail; leave: the whole card lifts away into the screen behind it
        tl.fromTo(sel + " .card-body > *", { opacity: 0, y: 26, filter: "blur(8px)" },
          { opacity: 1, y: 0, filter: "blur(0px)", duration: 0.55, ease: "expo.out", stagger: 0.09 }, c.start + 0.12);
        if (c.id !== "outro") {
          tl.fromTo(sel + " .card-bg", { opacity: 1 }, { opacity: 0, duration: 0.35, ease: "power3.in" }, c.start + c.len);
          tl.fromTo(sel + " .card-body", { opacity: 1, scale: 1 }, { opacity: 0, scale: 1.04, duration: 0.3, ease: "power3.in" }, c.start + c.len);
        }
      }
      // the app window settles in as the first card leaves
      tl.fromTo("#frame", { scale: 0.94, y: 18 }, { scale: 1, y: 0, duration: 0.9, ease: "expo.out" }, ${f2(screenStart)});
      tl.to("#frame", { scale: 0.97, duration: 0.6, ease: "power2.inOut" }, ${f2(screenEnd - 0.6)});
      // punch-ins on what the narration names; the lens eases back before the stretch ends
      const zooms = ${JSON.stringify(screens.filter((c) => c.zoom).map((c) => {
        const { cx, cy, s: k, at } = c.zoom;
        const x = Math.min(0, Math.max(1536 - 1536 * k, 768 - k * cx));
        const y = Math.min(0, Math.max(864 - 864 * k, 432 - k * cy));
        return { in: +f2(c.start + at), out: +f2(c.start + c.len - 0.85), x: Math.round(x), y: Math.round(y), k };
      }))};
      for (const z of zooms) {
        tl.fromTo("#lens", { x: 0, y: 0, scale: 1 }, { x: z.x, y: z.y, scale: z.k, duration: 0.9, ease: "power2.inOut", immediateRender: false }, z.in);
        tl.to("#lens", { x: 0, y: 0, scale: 1, duration: 0.8, ease: "power2.inOut" }, z.out);
      }
      for (const el of document.querySelectorAll(".cap")) {
        const s = Number(el.dataset.start);
        tl.fromTo(el.querySelector("p"), { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.35, ease: "power4.out" }, s);
      }
      window.__timelines["main"] = tl;
      tl.seek(0);
    </script>
  </body>
</html>
`;
fs.writeFileSync("index.html", html);
console.log(`index.html: ${TOTAL} sn`);
console.table(clips.map((c) => ({ id: c.id, start: f2(c.start), len: f2(c.len), rate: c.rate?.toFixed(2) ?? "" })));
