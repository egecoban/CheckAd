// Records real AI Agent facts for the sample stories into data/demo-facts.json, so the app can run the
// demo without network/API (fallback, or forced with /story?demo=1).
// Needs the dev server running: npm run dev, then node scripts/record-demo-facts.mjs [baseUrl]
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const base = process.argv[2] ?? "http://localhost:3000";
const samples = process.argv.slice(3).length ? process.argv.slice(3) : ["story-test.png", "story-test-reklam.png", "story-test-fixed.png", "story-test-iddia.png"];
const FILE = "data/demo-facts.json";
// Keeps earlier recordings, so a quota error halfway does not lose them.
const out = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : {};
out._note =
  "Örnek story'ler için AI Agent'ın gerçek çıktısı (node scripts/record-demo-facts.mjs ile kaydedildi). Yalnızca demo modunda kullanılır.";
let failed = 0;

for (const name of samples) {
  const body = new FormData();
  body.set("assetType", "story");
  body.set("file", new Blob([readFileSync(`public/demo/${name}`)], { type: "image/png" }), name);
  const res = await fetch(`${base}/api/analyze`, { method: "POST", body });
  const data = await res.json();
  if (!data.ok) {
    failed++;
    console.error(`${name}: ATLANDI (${data.error.slice(0, 120)}…)`);
    continue;
  }
  out[name] = data.facts;
  delete out._derived?.[name];
  console.log(`${name}: ${data.facts.texts.length} yazı, ${data.meta.ms} ms`);
}

writeFileSync(FILE, JSON.stringify(out, null, 2) + "\n");
console.log(`${FILE} yazıldı${failed ? `, ${failed} görsel atlandı` : ""}`);
