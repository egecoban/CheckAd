// Generates the demo campaign for /campaign (fictional brand Lumi Cosmetics, fictional @demo_* accounts).
// Usage: node scripts/make-campaign.mjs   → public/demo/campaign/*.png + manifest.json
// Then record Gemini's facts: node scripts/record-demo-facts.mjs http://localhost:3000 campaign/kampanya-01.png …
//
// What each story is for (the agent's behaviour on the board):
//   01 correct label, no claims                       → Yayına hazır
//   02 tiny "#işbirliği"                               → agent adds the label → Ajan düzeltti
//   03 tiny low-contrast "#reklam" under the UI       → agent adds the label → Ajan düzeltti
//   04 correct label + "tamamen yok oldu"             → Influencer'a geri (kesin sonuç)
//   05 "#işbirliği" + "tamamen geçti"                 → label added, the claim stays → Influencer'a geri
//   06 correct label + "dermatolojik olarak test edildi" → evidence file clears it → Yayına hazır
//   07 "Reklam değil, kendi paramla aldım"            → ad denial → Influencer'a geri
//   08 correct label + "tamamen yok oldu" + "%100 doğal" → Influencer'a geri
// Two-window demo (data/demo-campaign.json), the lead influencer @damlademirci:
//   damla-a.png     correct label, no claims                          → Yayına hazır
//   damla-b.png     no disclosure + "Egzamam bu kremle iyileşti!"     → treatment claim → Influencer'a geri
//   damla-b-v2.png  damla-b with the claim removed and the label added → Yayına hazır (v2)
// Together with reels-bad.mp4 (0:07 "tamamen yok oldu"), four items share the "kesin sonuç" claim, and four
// lack a disclosure: the campaign insights point at the brief.
import { mkdirSync, writeFileSync } from "node:fs";
import sharp from "sharp";

const W = 1080;
const H = 1920;
const FONT = `font-family="Helvetica, Arial, sans-serif"`;
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

const THEMES = {
  rose: { top: "#f7c6cf", bottom: "#f2a7b5", disc: "#fbd9df", ink: "#3b1f2b", accent: "#b0306a" },
  peach: { top: "#fde2c8", bottom: "#f6b98f", disc: "#fff0e2", ink: "#4a2a17", accent: "#c2551f" },
  lilac: { top: "#e3d9fb", bottom: "#c4b2f2", disc: "#efe9fe", ink: "#2b1d52", accent: "#6634dc" },
  mint: { top: "#d4f2e6", bottom: "#a6dfc8", disc: "#e8faf2", ink: "#173b2e", accent: "#1e7a5a" },
  sky: { top: "#d6e9fb", bottom: "#a9cdef", disc: "#eaf4fe", ink: "#16304a", accent: "#2563a8" },
  sand: { top: "#f4ead9", bottom: "#e2cda8", disc: "#fbf5ea", ink: "#3d2f17", accent: "#94602a" },
};

/** A fictional product: serum bottle, cream jar or tube. */
function product(shape, cy = 1000) {
  if (shape === "jar")
    return `<rect x="360" y="${cy - 80}" width="360" height="260" rx="40" fill="#ffffff" fill-opacity="0.95"/>
      <rect x="340" y="${cy - 150}" width="400" height="90" rx="24" fill="#d9c8ea"/>
      <text x="540" y="${cy + 70}" ${FONT} font-size="44" font-weight="700" fill="#7a5c99" text-anchor="middle">LUMI</text>`;
  if (shape === "tube")
    return `<path d="M450 ${cy - 260} h180 l30 520 h-240 z" fill="#ffffff" fill-opacity="0.95"/>
      <rect x="470" y="${cy + 260}" width="140" height="70" rx="12" fill="#d9c8ea"/>
      <text x="540" y="${cy}" ${FONT} font-size="40" font-weight="700" fill="#7a5c99" text-anchor="middle">LUMI</text>`;
  return `<rect x="440" y="${cy - 210}" width="200" height="460" rx="50" fill="#ffffff" fill-opacity="0.95"/>
    <rect x="485" y="${cy - 285}" width="110" height="90" rx="18" fill="#c9b6d9"/>
    <text x="540" y="${cy + 40}" ${FONT} font-size="38" font-weight="700" fill="#7a5c99" text-anchor="middle">LUMI</text>`;
}

const label = `<rect x="43" y="232" width="650" height="92" rx="46" fill="#000" fill-opacity="0.72"/>
  <text x="80" y="294" ${FONT} font-size="48" font-weight="700" fill="#ffffff">Reklam · Lumi Cosmetics</text>`;
const tinyTag = (text, color = "#fbe3e8") =>
  `<text x="1040" y="1735" ${FONT} font-size="30" fill="${color}" text-anchor="end">${esc(text)}</text>`;
const line = (y, text, { size = 60, bold = true, color } = {}, t) =>
  `<text x="540" y="${y}" ${FONT} font-size="${size}" ${bold ? 'font-weight="700"' : ""} fill="${color ?? t.ink}" text-anchor="middle">${esc(text)}</text>`;
const pill = (y, text, t, size = 56) => {
  const w = Math.round(text.length * size * 0.56 + 90);
  return `<rect x="${540 - w / 2}" y="${y - size - 10}" width="${w}" height="${size + 44}" rx="${(size + 44) / 2}" fill="#ffffff"/>
  ${line(y, text, { size, color: t.accent }, t)}`;
};

function story(theme, shape, parts) {
  const t = THEMES[theme];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="${t.top}"/><stop offset="1" stop-color="${t.bottom}"/>
  </linearGradient></defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <circle cx="540" cy="1000" r="330" fill="${t.disc}"/>
  ${product(shape)}
  ${parts(t).join("\n  ")}
</svg>`;
}

const STORIES = [
  {
    file: "kampanya-01.png", influencer: "@oyaungan",
    svg: story("lilac", "bottle", (t) => [label, line(470, "Sabah rutinim", {}, t), line(545, "Lumi C serumu ile başlıyor", { size: 46, bold: false }, t)]),
  },
  {
    file: "kampanya-02.png", influencer: "@nisaakgun",
    svg: story("peach", "jar", (t) => [line(420, "Yeni favori kremim", {}, t), line(495, "Dokusu çok hafif, bayıldım", { size: 46, bold: false }, t), tinyTag("#işbirliği", "#fff4ea")]),
  },
  {
    file: "kampanya-03.png", influencer: "@aysegulkaraoglan",
    svg: story("mint", "tube", (t) => [line(420, "Akşam bakımım", {}, t), line(495, "Bu jel kremi her gece sürüyorum", { size: 46, bold: false }, t), tinyTag("#reklam", "#effcf6")]),
  },
  {
    file: "kampanya-04.png", influencer: "@ozanyalcin",
    svg: story("sky", "bottle", (t) => [label, line(500, "2 haftada lekelerim", {}, t), line(578, "tamamen yok oldu!", {}, t)]),
  },
  {
    file: "kampanya-05.png", influencer: "@egemenilerigelen",
    svg: story("sand", "jar", (t) => [line(440, "1 haftada sivilcelerim", {}, t), line(518, "tamamen geçti!", {}, t), tinyTag("#işbirliği", "#fbf5ea")]),
  },
  {
    file: "kampanya-06.png", influencer: "@nevaakburak",
    svg: story("rose", "tube", (t) => [label, line(500, "Hassas ciltler için", {}, t), pill(1520, "Dermatolojik olarak test edildi", t, 46)]),
  },
  {
    file: "kampanya-07.png", influencer: "@egemenilerigelen",
    svg: story("peach", "bottle", (t) => [line(440, "Reklam değil,", {}, t), line(518, "kendi paramla aldım!", {}, t), line(1500, "Herkese tavsiye ederim", { size: 46, bold: false }, t)]),
  },
  {
    file: "kampanya-08.png", influencer: "@damlademirci",
    svg: story("lilac", "jar", (t) => [label, line(500, "3 günde kırışıklıklarım", {}, t), line(578, "tamamen yok oldu!", {}, t), pill(1540, "%100 doğal", t)]),
  },
];

const damlaB = (withClaim) =>
  story("rose", "jar", (t) => [
    ...(withClaim ? [line(440, "Egzamam bu kremle", {}, t), line(518, "iyileşti!", {}, t)] : [label]),
    line(1500, "Her akşam sürüyorum", { size: 46, bold: false }, t),
    tinyTag("#işbirliği", "#fbd9df"),
  ]);
const DAMLA = [
  {
    file: "damla-a.png",
    svg: story("sky", "tube", (t) => [label, line(470, "Yaz rutinim", {}, t), line(545, "Lumi güneş kremi hep çantamda", { size: 46, bold: false }, t)]),
  },
  { file: "damla-b.png", svg: damlaB(true) },
  { file: "damla-b-v2.png", svg: damlaB(false) },
];

const OUT = "public/demo/campaign";
mkdirSync(OUT, { recursive: true });
for (const s of [...STORIES, ...DAMLA]) {
  await sharp(Buffer.from(s.svg)).png().toFile(`${OUT}/${s.file}`);
  console.log(`${OUT}/${s.file} yazıldı`);
}

const manifest = {
  _note: "Kurgusal demo kampanyası (scripts/make-campaign.mjs). Marka ve hesaplar gerçek değildir.",
  name: "Lumi Yaz Kampanyası",
  brandName: "Lumi Cosmetics",
  handle: "lumicosmetics",
  items: [
    ...STORIES.map((s) => ({ file: `campaign/${s.file}`, influencer: s.influencer, kind: "story" })),
    { file: "reels-bad.mp4", influencer: "@azragenc", kind: "reels" },
  ],
};
writeFileSync(`${OUT}/manifest.json`, JSON.stringify(manifest, null, 2) + "\n");
console.log(`${OUT}/manifest.json yazıldı`);
