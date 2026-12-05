# CheckAd

Influencer içeriklerini (story, Reels) yayına girmeden önce **Ticari Reklam ve Haksız Ticari Uygulamalar Yönetmeliği m. 23/A**'ya göre kontrol eden web uygulaması. YTU Startup House × Meta Student Hackathon (Aralık 2026) prototipi.

> Hukuki görüş değildir; yayın öncesi ön kontroldür. Demo verileri kurgusaldır.

## Mimari (kısa)

**Gemini yalnızca gerçekleri çıkarır** (yazılar, konumları, söylenen cümleler). **Kararı her zaman deterministik kod verir** (`lib/rules/*`). Kontrast ve boyut ölçümleri tarayıcıda canvas ile yapılır. Ayrıntı: [CLAUDE.md](CLAUDE.md), mevzuat: [docs/MEVZUAT.md](docs/MEVZUAT.md).

## Kurulum

```bash
npm install
cp .env.example .env.local   # GEMINI_API_KEY değerini doldurun
npm run dev                  # http://localhost:3000
```

- `/lab`: Gemini test sayfası (görsel yükle, okunan yazıları ve kutuları gör).
- `npm test`: birim testleri (Vitest).
- `node scripts/make-test-story.mjs`: `public/demo/story-test.png` deneme görselini üretir.
- `node scripts/probe-reels.mjs public/demo/reels-bad.mp4 [--save]`: Reels zaman damgası testi (dev sunucusu açıkken). Gemini'nin Facts JSON'unu beklenen demo değerleriyle karşılaştırır; `--save` demo modu için `data/demo-reels-facts.json`'a kaydeder.
