// Generates placeholder stories (1080×1920) for testing until the team's real demo images exist.
// Usage: node scripts/make-test-story.mjs
//   story-test.png         tiny low-contrast "#işbirliği" in the reply bar; no "Reklam", no brand → INF_001/002 fail
//   story-test-reklam.png  same spot but "#reklam": has a disclosure, yet it is unreadable and under the UI → INF_004/005 fail
//   story-test-fixed.png   "Reklam · Lumi Cosmetics" label in the safe area (spec §9) → all green
//   story-test-iddia.png   correct "Reklam · Lumi Cosmetics" label, but three risky claims → only CLM_* rows
// The top 11% and bottom 12% are Instagram UI zones (data/ui-zones.json), so content starts lower.
// Only some files: node scripts/make-test-story.mjs story-test-iddia.png
// Glyph boxes for data/demo-facts.json (when AI Agent has no quota): add --boxes
import { mkdirSync } from "node:fs";
import sharp from "sharp";

const W = 1080;
const H = 1920;

const base = (extra) => `
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#f7c6cf"/>
      <stop offset="1" stop-color="#f2a7b5"/>
    </linearGradient>
    <linearGradient id="bottle" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.95"/>
      <stop offset="1" stop-color="#e8e1f0" stop-opacity="0.95"/>
    </linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <circle cx="540" cy="960" r="360" fill="#fbd9df"/>
  <rect x="420" y="700" width="240" height="560" rx="60" fill="url(#bottle)"/>
  <rect x="470" y="620" width="140" height="100" rx="20" fill="#c9b6d9"/>
  <text x="540" y="420" font-family="Helvetica, Arial, sans-serif" font-size="76" font-weight="700"
        fill="#3b1f2b" text-anchor="middle">Yeni serum favorim</text>
  <text x="540" y="500" font-family="Helvetica, Arial, sans-serif" font-size="48"
        fill="#3b1f2b" text-anchor="middle">2 haftadır kullanıyorum, bayıldım!</text>
  ${extra}
</svg>`;

const smallTag = (text) => `
  <text x="1040" y="1735" font-family="Helvetica, Arial, sans-serif" font-size="30"
        fill="#fbe3e8" text-anchor="end">${text}</text>`;

// Fix label (spec §9): white on a semi-opaque black pill, at x=4%, y≈13%, height ≥3%.
const fixLabel = `
  <rect x="43" y="232" width="650" height="92" rx="46" fill="#000" fill-opacity="0.72"/>
  <text x="80" y="294" font-family="Helvetica, Arial, sans-serif" font-size="48" font-weight="700"
        fill="#ffffff">Reklam · Lumi Cosmetics</text>`;

// Risky-claims sample (fictional brand, no real person): each text element is kept apart so --boxes
// can measure it. The first claim spans two lines; AI Agent should box the whole sentence. Texts sit far
// enough apart that the chips drawn above each box do not cover the text before it.
const FONT = `font-family="Helvetica, Arial, sans-serif"`;
const claimTexts = {
  label: `<text x="80" y="294" ${FONT} font-size="48" font-weight="700" fill="#ffffff">Reklam · Lumi Cosmetics</text>`,
  result1: `<text x="540" y="520" ${FONT} font-size="60" font-weight="700" fill="#3b1f2b" text-anchor="middle">İki haftada kırışıklıklarım</text>`,
  result2: `<text x="540" y="598" ${FONT} font-size="60" font-weight="700" fill="#3b1f2b" text-anchor="middle">tamamen yok oldu!</text>`,
  expert: `<text x="540" y="1380" ${FONT} font-size="54" fill="#3b1f2b" text-anchor="middle">Dermatoloğum önerdi</text>`,
  natural: `<text x="540" y="1596" ${FONT} font-size="60" font-weight="700" fill="#b0306a" text-anchor="middle">%100 doğal</text>`,
};
const claimStory = `
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#f7c6cf"/>
      <stop offset="1" stop-color="#f2a7b5"/>
    </linearGradient>
    <linearGradient id="bottle" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.95"/>
      <stop offset="1" stop-color="#e8e1f0" stop-opacity="0.95"/>
    </linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <rect x="43" y="232" width="650" height="92" rx="46" fill="#000" fill-opacity="0.72"/>
  <circle cx="540" cy="1010" r="300" fill="#fbd9df"/>
  <rect x="440" y="790" width="200" height="460" rx="50" fill="url(#bottle)"/>
  <rect x="485" y="715" width="110" height="90" rx="18" fill="#c9b6d9"/>
  <rect x="345" y="1520" width="390" height="106" rx="53" fill="#ffffff"/>
  ${Object.values(claimTexts).join("\n  ")}
</svg>`;

const variants = {
  "story-test.png": base(smallTag("#işbirliği")),
  "story-test-reklam.png": base(smallTag("#reklam")),
  "story-test-fixed.png": base(fixLabel + smallTag("#işbirliği")),
  "story-test-iddia.png": claimStory,
};

const args = process.argv.slice(2);
const only = args.filter((a) => !a.startsWith("--"));
mkdirSync("public/demo", { recursive: true });
for (const [name, svg] of Object.entries(variants)) {
  if (only.length && !only.includes(name)) continue;
  await sharp(Buffer.from(svg)).png().toFile(`public/demo/${name}`);
  console.log(`public/demo/${name} yazıldı`);
}

/** Tight box of the drawn pixels of some SVG elements, as AI Agent's [ymin, xmin, ymax, xmax] (0–1000). */
async function glyphBox(elements) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${elements.join("")}</svg>`;
  const { data, info } = await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let [top, left, bottom, right] = [H, W, -1, -1];
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      if (data[(y * info.width + x) * 4 + 3] < 64) continue;
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      left = Math.min(left, x);
      right = Math.max(right, x);
    }
  }
  const n = (v, size) => Math.round((v / size) * 1000);
  return [n(top, H), n(left, W), n(bottom + 1, H), n(right + 1, W)];
}

if (args.includes("--boxes")) {
  const { label, result1, result2, expert, natural } = claimTexts;
  const boxes = {
    label: await glyphBox([label]),
    result1: await glyphBox([result1]),
    result2: await glyphBox([result2]),
    "result (sentence)": await glyphBox([result1, result2]),
    expert: await glyphBox([expert]),
    natural: await glyphBox([natural]),
  };
  for (const [k, b] of Object.entries(boxes)) console.log(`story-test-iddia.png ${k}: [${b.join(", ")}]`);
}
