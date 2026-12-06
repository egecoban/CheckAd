// Timestamp test for Reels (spec §13 M5): sends a video to /api/analyze (same prompt and schema as the
// app), prints AI Agent's Facts JSON and compares it with the expected demo values (spec §11).
// Needs the dev server: npm run dev, then
//   node scripts/probe-reels.mjs [public/demo/reels-bad.mp4] [--base http://localhost:3000] [--save]
// --save stores the facts in data/demo-reels-facts.json (used by demo mode, /reels?demo=1).
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, extname } from "node:path";

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
};
const path = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--base") ?? "public/demo/reels-bad.mp4";
const base = option("--base", "http://localhost:3000");

if (!existsSync(path)) {
  console.error(`Video bulunamadı: ${path}`);
  process.exit(1);
}

const MIME = { ".mp4": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm" };
const bytes = readFileSync(path);
const body = new FormData();
body.set("assetType", "reels");
body.set("file", new Blob([bytes], { type: MIME[extname(path).toLowerCase()] ?? "video/mp4" }), basename(path));

console.log(`${path} (${(bytes.length / 1024 / 1024).toFixed(1)} MB) → ${base}/api/analyze`);
const res = await fetch(`${base}/api/analyze`, { method: "POST", body });
const data = await res.json();
if (!data.ok) {
  console.error(`HATA (${res.status}): ${data.error}`);
  process.exit(1);
}
const { facts, meta } = data;
console.log(`model ${meta.model}, ${(meta.ms / 1000).toFixed(1)} sn\n`);
console.log(JSON.stringify(facts, null, 2));

// --- Comparison with the demo script (spec §11) ---------------------------------
const fold = (s) => s.normalize("NFC").toLocaleLowerCase("tr-TR").replace(/ı/g, "i");
const rows = [];
const check = (what, expected, got, ok) => rows.push({ what, expected, got, ok: ok ? "✓" : "✗" });

// The late tag is "#reklam" (recommended) or "#işbirliği" (spec §11 as written).
const tag = facts.onscreen_texts.find((t) => /reklam|birli[gğ]i/.test(fold(t.content)));
const tagName = tag?.content ?? "#reklam / #işbirliği";
check(`${tagName} görünür (sn)`, "≈18 (±1)", tag ? `${tag.start_s}–${tag.end_s}` : "yok", tag && Math.abs(tag.start_s - 18) <= 1);
check(
  `${tagName} sağ altta`,
  "xmin>500, ymin>700",
  tag ? JSON.stringify(tag.box_2d) : "yok",
  tag && tag.box_2d[1] > 500 && tag.box_2d[0] > 700,
);
for (const [needle, t, category] of [
  ["kirisiklik", 7, "absolute_result"],
  ["dermatolog", 14, "professional_endorsement"],
]) {
  const claim = facts.claims.find((c) => fold(c.quote).includes(needle));
  check(`"${needle}…" (sn)`, `≈${t} (±1)`, claim ? claim.t : "yok", claim && Math.abs(claim.t - t) <= 1);
  check(`"${needle}…" kategori`, category, claim?.category ?? "yok", claim?.category === category);
}
check("Sesli ibare", "yok", facts.spoken_disclosure.present ? `var (${facts.spoken_disclosure.quote})` : "yok", !facts.spoken_disclosure.present);
console.log();
console.table(rows);

if (flag("--save")) {
  const FILE = "data/demo-reels-facts.json";
  const out = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : {};
  out._note =
    "Örnek Reels videoları için AI Agent'ın gerçek çıktısı (node scripts/probe-reels.mjs <video> --save ile kaydedildi). Yalnızca demo modunda kullanılır.";
  out[basename(path)] = facts;
  writeFileSync(FILE, JSON.stringify(out, null, 2) + "\n");
  console.log(`${FILE} yazıldı (${basename(path)})`);
}
