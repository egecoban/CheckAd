// Generates placeholder stories (1080×1920) for testing until the team's real demo images exist.
// Usage: node scripts/make-test-story.mjs
//   story-test.png         tiny low-contrast "#işbirliği" in the reply bar; no "Reklam", no brand → INF_001/002 fail
//   story-test-reklam.png  same spot but "#reklam": has a disclosure, yet it is unreadable and under the UI → INF_004/005 fail
//   story-test-fixed.png   "Reklam · Lumi Cosmetics" label in the safe area (spec §9) → all green
// The top 11% and bottom 12% are Instagram UI zones (data/ui-zones.json), so content starts lower.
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

const variants = {
  "story-test.png": base(smallTag("#işbirliği")),
  "story-test-reklam.png": base(smallTag("#reklam")),
  "story-test-fixed.png": base(fixLabel + smallTag("#işbirliği")),
};

mkdirSync("public/demo", { recursive: true });
for (const [name, svg] of Object.entries(variants)) {
  await sharp(Buffer.from(svg)).png().toFile(`public/demo/${name}`);
  console.log(`public/demo/${name} yazıldı`);
}
