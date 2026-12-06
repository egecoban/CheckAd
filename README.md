# CheckAd

Influencer içeriklerini (story, Reels) yayına girmeden önce **Ticari Reklam ve Haksız Ticari Uygulamalar Yönetmeliği m. 23/A**'ya göre kontrol eden web uygulaması. YTU Startup House × Meta Student Hackathon (Aralık 2026) prototipi.

> Hukuki görüş değildir; yayın öncesi ön kontroldür. Demo verileri kurgusaldır.

## Mimari (kısa)

**AI Agent yalnızca gerçekleri çıkarır** (yazılar, konumları, söylenen cümleler). **Kararı her zaman deterministik kod verir** (`lib/rules/*`). Kontrast ve boyut ölçümleri tarayıcıda canvas ile yapılır. Ayrıntı: [CLAUDE.md](CLAUDE.md), mevzuat: [docs/MEVZUAT.md](docs/MEVZUAT.md).

**Riskli ifadeler (hibrit kontrol):** AI Agent "iki haftada tamamen yok oldu", "dermatoloğum önerdi" gibi cümleleri kapalı bir kategori listesine göre etiketler ([data/claim-categories.json](data/claim-categories.json)). Durumu, madde numarasını ve mesajı `data/rules.json`'daki CLM_* kuralları verir; model hiçbir zaman madde ya da hüküm yazmaz. Mesajlar karar vermez, hukuki inceleme önerir; bu kategoriler için emsal gösterilmez. Karar: [docs/HIBRIT-IDDIA-KONTROLU.md](docs/HIBRIT-IDDIA-KONTROLU.md).

Eşikler (kontrast, yazı boyutu, "ilk 3 saniye" gibi) yönetmelikte sayısal değildir; CheckAd yorumudur ve `data/rules.json`'da ayarlanabilir. Madde numaraları RG 1 Temmuz 2026 (sayı 33297) metninden teyit edilecek (`_verify` notları).

## Kurulum

```bash
npm install
cp .env.example .env.local   # AI_AGENT_API_KEY ve AI_AGENT_MODEL değerlerini doldurun (model kimlikleri kodda yok)
npm run dev                  # http://localhost:3000
```

- `/lab`: AI Agent test sayfası (görsel yükle, okunan yazıları ve kutuları gör).
- `npm test`: birim testleri (Vitest).
- `node scripts/make-test-story.mjs [dosya] [--boxes]`: `public/demo/story-test*.png` deneme görsellerini üretir (`story-test-iddia.png`: riskli ifade örneği). `--boxes` yazıların glif kutularını yazdırır (AI Agent kotası yokken demo kaydı için).
- `node scripts/record-demo-facts.mjs http://localhost:3000 [dosya]`: örnek story'lerin AI Agent çıktısını demo modu için `data/demo-facts.json`'a kaydeder (dev sunucusu açıkken).
- `/story?demo=1`, `/reels?demo=1`: AI Agent'a gitmeden kayıtlı sonuçlarla demo.
- `node scripts/probe-reels.mjs public/demo/reels-bad.mp4 [--save]`: Reels zaman damgası testi (dev sunucusu açıkken). AI Agent'ın Facts JSON'unu beklenen demo değerleriyle karşılaştırır; `--save` demo modu için `data/demo-reels-facts.json`'a kaydeder.
