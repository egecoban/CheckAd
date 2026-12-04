# CheckAd: Proje Spesifikasyonu

> Bu dosya Claude Code için proje hafızasıdır. Her oturumda bunu oku, kararlara sadık kal.
> Hackathon: YTU Startup House × Meta Student Hackathon (4–6 Aralık 2026). Teslim: Pazar 13:00, public GitHub repo.

## 0. BU BİR HACKATHON PROJESİDİR

Bu bir üretim (production) projesi değil, **48 saatlik bir hackathon prototipidir**. Tüm kararlar buna göre verilir:

- **Amaç:** Jüri önünde 5 dakikalık sunumda **canlı ve sorunsuz çalışan bir demo**. Kod ölçeklenebilirlik için değil, demo için yazılır.
- **Ekip:** 3 kişi. Süre: Cuma 19:00 – Pazar 13:00. Pazar 13:00'te public GitHub repo teslim edilir (+ 8–15 slaytlık deck + Muse Image mockup'ları).
- **Öncelik sırası:** önce uçtan uca çalışan akış, sonra görsel cila, en son kod güzelliği.
- **Basit tut:** Veritabanı, kimlik doğrulama, mikroservis, karmaşık state yönetimi, CI/CD, Docker gibi şeyler **kurulmaz**. Tek bir Next.js uygulaması yeterli.
- **Demo verisi kontrollüdür:** Demo dosyalarını ekip hazırlar; sistemin bu dosyalarda kusursuz çalışması, rastgele girdilerde mükemmel çalışmasından daha önemlidir.
- **Yedek plan:** Her sahne için Gemini çağrısı başarısız olursa önceden kaydedilmiş Facts JSON'u ile çalışabilen bir "demo modu" (`?demo=1`) olsun. Sahnede internet/API sorunu demoyu öldürmemeli.
- **Yeni fikir eklemeden önce** kilometre taşlarının (§13) bitmiş olması gerekir. Cumartesi 20:00'den sonra yeni özellik yok, sadece hata düzeltme ve cila.

## 1. Ürün

**CheckAd**, bir markanın ve ajansının kampanya içeriklerini (influencer story'leri, Reels videoları,
indirim görselleri, ürün görselleri) yayına girmeden önce Ticari Reklam ve Haksız Ticari Uygulamalar
Yönetmeliği'ne (1 Ağustos 2026 değişiklikleri) göre kontrol eden, ihlali görselin/videonun üstünde
işaretleyen, ilgili maddeyi ve gerçek bir Reklam Kurulu emsalini gösteren ve düzeltme öneren bir web uygulamasıdır.

**Müşteri:** Kampanya yapan **marka** ve onun **ajansı**. Pazaryerleri değil (kendi fiyat etiketleri için araçları var).
- **Marka** fiyat verisini bağlar (demoda: CSV yükler).
- **Ajans** kreatifleri yükler.
- Konumlandırma: *"Pazaryerleri kendi fiyat etiketlerini kontrol ediyor. Kimse reklamın kendisini kontrol etmiyor."*

## 2. Temel prensip (DEĞİŞMEZ)

**Gemini sadece gerçekleri çıkarır, kararı her zaman bizim deterministik kodumuz verir.**

- Gemini: görseldeki/videodaki yazılar + konumları, söylenen cümleler + zamanları, fiyat/indirim değerleri, ürün görselinde öne çıkan bileşenler + içerik oranları.
- Kod (`lib/rules/*`): kuralları değerlendirir, ihlal üretir.
- Piksel ölçümleri (kontrast, boyut, arayüz çakışması) tarayıcıda canvas ile yapılır, AI'a sorulmaz.
- Kural metinleri, madde numaraları, eşikler ve emsaller koda gömülmez, `data/*.json`'da durur.

## 3. Kapsam

> **KARAR (5 Aralık 2026):** Demo yalnızca **influencer** tarafını kapsar. İndirim (DSC_*) ve ürün/ambalaj (PKG_*) sahneleri
> **vizyona taşındı, kodlanmaz.** Aşağıdaki §5–§13'te banner/product/discount/csv/PriceChart geçen her şey vizyon referansıdır.

### MVP'de VAR (iki sahne)

1. **Influencer story'si** (+ opsiyonel gönderi caption'ı). **Kahraman sahne.**
   Yükle → Analiz → Rapor (kırmızı kutular + ihlaller + emsal) → Düzelt (canvas ile etiket bindir) → Tekrar analiz → Yeşil
2. **Reels videosu** (15–30 sn)
   Yükle → Analiz → Video oynatıcı + zaman çizelgesi (ibare ne zaman görünüyor, riskli cümleler saniyesiyle) → işarete tıklayınca video o saniyeye atlar
3. **PDF uyum raporu:** `window.print()` + print CSS. Sonuçlar + zaman damgası.

### MVP'de YOK (dokunma; bazıları sadece vizyon slaydında)

Giriş/hesap, veritabanı, Instagram/TikTok/Meta API, otomatik fiyat beslemesi okuma, ödeme ekranı/karanlık tasarım kontrolü,
"Kurul kararı taslağı" üretimi, şüpheli yorum taraması, influencer uyum sicili, regülasyon radarı, arşiv ekranı.

### Vizyon (kodlanmayacak, sadece deck)

1. Influencer uyum sicili ("Influencer'ın Tramer kaydı")
2. Meta ve Google reklam yöneticilerine yayın öncesi entegrasyon
3. Regülasyon radarı (Kurul bültenlerinden aylık risk trendi)
4. **E-ticaret paketi:** indirim reklamlarında 10 gün kuralı (m. 14/3), kanal kuralı (m. 14/5), hayalet/sürekli indirim;
   marka fiyat beslemesinin günlük otomatik okunmasıyla fiyat günlüğü. Para cezalarının en yüksek olduğu alan (RK 373: 1.083.706 TL).
5. **Ambalaj paketi:** görselde öne çıkarılan bileşen ile içerik oranı karşılaştırması (13 Ağustos 2026 emsali).
6. **Yapay zekâ paketi:** YZ ile üretilmiş içerik ve gerçekçi dijital karakterlerin belirtilmesi (m. 18/8),
   gerçek kişinin YZ dijital kopyasıyla tavsiye yasağı (m. 27/12).
7. Diğer kural paketleri: sağlık/takviye gıda iddiaları, çevresel beyanlar (m. 17), karanlık tasarım, AB AI Act m.50

## 4. Teknoloji kararları

| Konu | Karar |
|---|---|
| Framework | Next.js (App Router) + TypeScript (strict) |
| UI | Tailwind CSS + shadcn/ui; grafik için shadcn chart (Recharts) |
| AI | Gemini API, `@google/genai` SDK, `responseMimeType: "application/json"` + `responseSchema` |
| Model | `.env` → `GEMINI_MODEL`. Varsayılan: en güncel **Flash**. Kutu/zaman hassasiyeti yetmezse Pro. Kod model adına bağımlı olmamalı. |
| Video | Kısa videolar (≤ 30 sn, küçük boyut) inline gönderilir; boyut sınırını aşarsa Gemini Files API kullanılır. |
| Durum | Sadece istemci tarafında (React state). Veritabanı yok. |
| Görsel işleme | Tarayıcıda `<canvas>` |
| Test | Vitest. `lib/rules/*`, `lib/pixel.ts`, `lib/csv.ts` için birim testleri. |
| Dil | Arayüz Türkçe. Kod/değişken/dosya adları İngilizce. |

`.env.local` (repoya girmez; `.env.example` girer):
```
GEMINI_API_KEY=
GEMINI_MODEL=
```

## 5. Dosya yapısı

```
/app
  layout.tsx
  page.tsx                  → Sahne seçimi (4 kart) → ilgili akış
  /story/page.tsx
  /reels/page.tsx
  /discount/page.tsx
  /product/page.tsx
  /report/page.tsx          → Yazdırılabilir uyum raporu
  /api/analyze/route.ts     → POST: dosya + assetType → Gemini → Facts JSON
/components
  UploadPanel.tsx
  AnnotatedImage.tsx        → Görsel + SVG overlay (kutular, arayüz bölgeleri)
  VideoTimeline.tsx         → Video oynatıcı + işaretli zaman çizelgesi
  PriceChart.tsx            → 90 günlük fiyat grafiği + üzeri çizili/satış fiyatı çizgileri
  ViolationList.tsx
  PrecedentCard.tsx
  FixPanel.tsx
/lib
  gemini.ts                 → istemci, prompt'lar, responseSchema'lar (assetType başına)
  types.ts
  turkish.ts                → toLocaleLowerCase('tr-TR') normalizasyonu
  rules/engine.ts
  rules/influencer.ts       → INF_001–INF_006
  rules/video.ts            → VID_001–VID_003
  rules/discount.ts         → DSC_001–DSC_004
  rules/product.ts          → PKG_001
  pixel.ts
  csv.ts
  fix.ts
/data
  rules.json
  precedents.json
  ui-zones.json
  claim-categories.json     → Reels iddia kategorileri ve risk seviyeleri
/public/demo                → demo dosyaları (bkz. §11)
/tests
```

## 6. Veri sözleşmeleri

### 6.1 `/api/analyze`

`multipart/form-data`: `assetType` (`"story" | "reels"`; `"banner" | "product"` vizyon) + `file`.
Görseller istemcide en uzun kenar 1600px'e küçültülür. Caption, marka adı, CSV, tarih **Gemini'ye gitmez**; istemcide kural motoruna verilir.

Koordinatlar Gemini standardı: `box_2d = [ymin, xmin, ymax, xmax]`, 0–1000 normalize.

### 6.2 Facts (Gemini çıktıları)

**story**
```json
{
  "texts": [{ "content": "#işbirliği", "box_2d": [880, 610, 905, 720], "kind": "hashtag" }],
  "brands_visible": ["Lumi Cosmetics"]
}
```
`kind`: `"hashtag" | "mention" | "disclosure" | "other"`. Prompt: TÜM okunabilir yazıları sıkı kutularla döndür, yorum yapma.

**reels**
```json
{
  "duration_s": 24.0,
  "onscreen_texts": [
    { "content": "#işbirliği", "start_s": 18.0, "end_s": 21.5, "box_2d": [900, 600, 930, 760] }
  ],
  "spoken_disclosure": { "present": false, "start_s": null, "quote": null },
  "claims": [
    { "t": 7.2, "quote": "iki haftada kırışıklıklarım tamamen yok oldu", "category": "absolute_result" },
    { "t": 14.0, "quote": "dermatoloğum önerdi", "category": "professional_endorsement" }
  ]
}
```
`category` sadece `data/claim-categories.json`'daki değerlerden biri olabilir (enum olarak şemaya verilir).

**banner**
```json
{
  "claimed_discount_percent": 75,
  "strikethrough_price": 1999,
  "sale_price": 499,
  "currency": "TRY",
  "boxes": {
    "claimed_discount_percent": [100, 80, 220, 600],
    "strikethrough_price": [600, 100, 680, 450],
    "sale_price": [700, 100, 820, 500]
  }
}
```

**product**
```json
{
  "emphasized_elements": [
    { "name": "çilek", "visual_share": 0.45, "box_2d": [100, 50, 700, 950] }
  ],
  "ingredients": [
    { "name": "elma", "percent": 60 },
    { "name": "çilek", "percent": 3 }
  ],
  "ingredients_source": "image"
}
```
`visual_share`: öğenin görseldeki görsel ağırlığının 0–1 tahmini (Gemini'nin ölçümü, karar değil). İçerik listesi görselde okunamıyorsa kullanıcı metin olarak girer (`ingredients_source: "user"`).

### 6.3 Violation

```ts
type Violation = {
  ruleId: string;
  status: "fail" | "warn" | "pass" | "na";  // na = uygulanamaz (ör. caption yok), gri gösterilir
  title: string;
  message: string;                       // Türkçe, data/rules.json şablonlarından
  article: string;
  interpretation: boolean;               // eşik CheckAd yorumu mu?
  box_2d?: [number, number, number, number];
  time_s?: number;                       // video ihlalleri için
  measured?: Record<string, number | string>;
  precedentIds: string[];
};
```

### 6.4 `data/rules.json` (özet; tam metinler dosyada)

| id | Paket | Başlık | Dayanak | Eşikler |
|---|---|---|---|---|
| INF_001 | influencer | "Reklam" veya "Tanıtım" ibaresi | Yön. m. 23/A-3 | |
| INF_002 | influencer | Reklam verenin adı veya yönetmelikteki 3 kalıptan biri | Yön. m. 23/A-3 | çıplak `@handle` → `warn` |
| INF_003 | influencer | İbare diğer etiketlerden önce | Yön. m. 23/A-4(c) | |
| INF_004 | influencer | Arka fondan ayırt edilebilir, okunabilir büyüklükte | Yön. m. 23/A-4(a) | `minContrast: 4.5`, `minHeightRatio: 0.015` (yazı kutusu yüksekliği; Gemini sıkı kutu döndürür) |
| INF_005 | influencer | Platform arayüzüyle çakışmama | Yön. m. 23/A-4(ç) | `maxOverlapRatio: 0.2` |
| INF_006 | influencer | Caption'da ibare "...devamı" kesiminden önce | Yön. m. 23/A-4(b) (kaydırmadan görülebilme) | `captionVisibleChars: 125` |
| VID_001 | video | İbare videonun başında görünür | Yön. m. 23/A (ilk anda görülebilir olma) | `maxStartSec: 3`, `minVisibleSec: 3` |
| VID_002 | video | Sesli ibare | Yön. m. 23/A-5 (yalnızca sesli paylaşımlarda zorunlu) | videoda `warn` |
| VID_003 | video | Riskli iddialar | Yön. aldatıcı reklam hükümleri; akademik unvan hükmü | kategoriye göre `warn`/`fail` |
| DSC_001 | discount | Üzeri çizili fiyat = son 10 günün en düşük fiyatı | Yön. indirimli satış (1 Ağu 2026) | `lookbackDays: 10`, `priceTolerance: 1` |
| DSC_002 | discount | İndirim oranı tutarlılığı | aynı | `percentTolerance: 1` |
| DSC_003 | discount | Hayalet fiyat: üzeri çizili fiyat hiç uygulanmamış | aynı | `historyDays: 90`, `minDaysAtPrice: 1` |
| DSC_004 | discount | Sürekli indirim: "indirimli" fiyat aslında olağan fiyat | aynı | `historyDays: 90`, `normalPriceShare: 0.6`, `priceTolerancePct: 2` |
| PKG_001 | product | Görselde öne çıkan bileşen içerikte düşük oranda | Yön. aldatıcı reklam/ambalaj | `minVisualShare: 0.3`, `maxPercent: 10` |

Notlar (rules.json'a da yazılacak):
- INF_004, INF_006 ve VID_001 eşikleri yönetmelikte sayısal değildir; **CheckAd yorumudur, ayarlanabilir.** (INF_006'daki 125 karakter Instagram'ın caption kesme davranışının yaklaşık değeridir.)
- INF_002 kalıpları `rules.json`'da `acceptedPatterns` olarak durur (yönetmelik m. 23/A-3):
  `"@{handle} tarafından sağlandı"`, `"ürünleri bana gönderdiği için @{handle}"` + `"teşekkürler"`, `"@{handle} teşekkürler"`.
- VID_003 iddiaların hukuka aykırı olduğuna karar vermez; "hukuki inceleme önerilir" uyarısı üretir.
- ⚠️ Madde numaraları ve metinler resmi metinden (RG 1 Temmuz 2026, sayı 33297) teyit edilecek.

### 6.5 `data/claim-categories.json`

```json
[
  { "id": "health_treatment", "label": "Hastalık tedavi/önleme iddiası", "risk": "fail" },
  { "id": "absolute_result", "label": "Kesin ve hızlı sonuç iddiası", "risk": "warn" },
  { "id": "professional_endorsement", "label": "Doktor/uzman/akademik unvan atfı", "risk": "warn" },
  { "id": "absolute_natural", "label": "\"%100 doğal\", \"tamamen zararsız\" gibi mutlak ifadeler", "risk": "warn" },
  { "id": "unverified_test", "label": "\"Klinik olarak kanıtlanmış\" gibi ispat gerektiren iddialar", "risk": "warn" },
  { "id": "other", "label": "Diğer", "risk": "pass" }
]
```

### 6.6 `data/precedents.json` (doğrulanmış başlangıç seti)

```json
[
  {
    "id": "RK374_INFLUENCER",
    "ruleIds": ["INF_001", "INF_002", "INF_003", "VID_001"],
    "meeting": "374", "date": "2026-10-08",
    "summary": "Reklam Kurulu resen incelediği 32 sosyal medya hesabındaki paylaşımlarda reklam/tanıtım ibaresi yükümlülüğüne ve diğer şartlara uyulmadığını tespit etti. Örnekler arasında \"#işbirliği\" ve \"reklam\" ifadeleri olmasına rağmen reklam verenin adının belirtilmediği paylaşımlar da var.",
    "sanction": "Durdurma",
    "sources": [
      "https://ticaret.gov.tr/data/5d1c9edd13b87615344cd4c8/374.%20RK%20Bas%C4%B1n%20B%C3%BClteni.pdf",
      "https://www.hukukihaber.net/influencer-reklamlarinda-yeni-donem-reklam-ibaresi-tek-basina-yeterli-mi"
    ]
  },
  {
    "id": "RK373_FAKE_DISCOUNT",
    "ruleIds": ["DSC_001", "DSC_002", "DSC_003"],
    "meeting": "373", "date": "2026-09-10",
    "summary": "Bir internet alışveriş platformunda gerçeği yansıtmayan \"%80 indirim\" ve \"son 14 günün en düşük fiyatı\" ifadeleri içeren reklamlar.",
    "sanction": "1.083.706 TL idari para cezası + durdurma",
    "sources": ["https://www.cnbce.com/haberler/tuketiciyi-yaniltan-indirim-reklamina-1-milyon-83-bin-tl-ceza-h40756"]
  },
  {
    "id": "RK374_DISCOUNT_75",
    "ruleIds": ["DSC_001", "DSC_002"],
    "meeting": "374", "date": "2026-10-08",
    "summary": "%75 gibi gerçeği yansıtmayan indirim vaatleri; üzeri çizili fiyatta son on günün en düşük fiyatının esas alınmaması.",
    "sanction": "Durdurma (kuyumculukta 9 firma)",
    "sources": ["https://ticaret.gov.tr/haberler/ticaret-bakanligi-aldatici-reklamlara-karsi-denetimlerini-kararlilikla-surduruyor"]
  },
  {
    "id": "RK375_ALWAYS_DISCOUNT",
    "ruleIds": ["DSC_004"],
    "meeting": "375", "date": "2026-11-12",
    "summary": "Mağazadaki tüm ürünlerde her gün yüksek oranlı indirim yapıldığını ilan eden ancak bu vaadi gerçeğe uygun şekilde yerine getirmeyen reklamlar.",
    "sanction": "5 milyon TL idari para cezası + durdurma",
    "sources": ["https://www.alomaliye.com/?p=194405"]
  },
  {
    "id": "RK372_PACKAGING",
    "ruleIds": ["PKG_001"],
    "meeting": "372", "date": "2026-08-13",
    "summary": "Üründe çok daha düşük oranlarda bulunan bileşenlerin ambalaj görselleri ve tasarımla belirgin şekilde öne çıkarılmasına karşın, en yüksek oranda bulunan yer fıstığının görsel sunumda geri planda kalması.",
    "sanction": "İdari para cezası",
    "sources": ["https://bigpara.hurriyet.com.tr/haberler/ekonomi-haberleri/reklam-kurulundan-87-dosya-hakkinda-32-7-milyon-tl-ceza_ID102234316/"]
  }
]
```

### 6.7 `data/ui-zones.json`

Yaklaşık değerlerdir; gerçek ekran görüntüleriyle kalibre edilecek.
```json
{
  "instagram_story": [
    { "name": "Üst profil ve ilerleme çubuğu", "x": 0.0, "y": 0.0, "w": 1.0, "h": 0.11 },
    { "name": "Alt yanıt alanı ve butonlar", "x": 0.0, "y": 0.88, "w": 1.0, "h": 0.12 }
  ],
  "instagram_reels": [
    { "name": "Sağ ikon sütunu", "x": 0.85, "y": 0.45, "w": 0.15, "h": 0.45 },
    { "name": "Alt açıklama ve profil alanı", "x": 0.0, "y": 0.78, "w": 0.85, "h": 0.22 }
  ]
}
```

## 7. Kural mantığı

Tüm metin karşılaştırmaları `toLocaleLowerCase('tr-TR')` ile.

**Disclosure:** `reklam` veya `tanıtım` kelimesini (başında `#` olsa da) içeren metin. `#işbirliği`, `#ad`, `#sponsored`, `#sp` disclosure **sayılmaz**.
**Story'de caption yoktur**; story kontrolleri görsel içi yazılar üzerinden yapılır. Caption opsiyoneldir, doluysa INF_001–003 ona da uygulanır.

- **INF_001:** Görsel yazılarında (ve varsa caption'da) disclosure yok → `fail`.
- **INF_002:** (görsel yazıları + varsa caption, normalize edilmiş)
  - Marka adı geçiyor **veya** `acceptedPatterns`'tan biri `@handle` ile eşleşiyor → `pass`.
  - Yalnızca çıplak `@handle` var → `warn` ("Yönetmelik marka adını veya '@marka tarafından sağlandı.' gibi bir açıklamayı istiyor").
  - Hiçbiri yok → `fail`.
- **INF_003:** Caption'da disclosure ilk `#`/`@` etiketinden sonra → `fail`; görselde okuma sırasında sonra → `warn`.
- **INF_004:** Disclosure kutusunda `contrast < minContrast` veya `heightRatio < minHeightRatio` → `fail`.
- **INF_005:** Disclosure kutusunun `maxOverlapRatio`'dan fazlası arayüz bölgesinde → `fail`.
- **INF_006:** Yalnızca caption doluysa çalışır. Caption'daki ilk disclosure kelimesinin **bittiği** karakter indeksi `> captionVisibleChars` → `fail` ("'Reklam' ibaresi '...devamı' kesiminden sonra kalıyor; kullanıcı görmeden geçebilir"). Caption'da disclosure hiç yoksa INF_006 çalışmaz (INF_001 zaten `fail`).
- **VID_001:** İlk disclosure `start_s > maxStartSec` ise veya ekranda kalma süresi `< minVisibleSec` ise → `fail`. Ekrandaki disclosure kutusu için INF_004/INF_005 de çalıştırılır (`instagram_reels` bölgeleri; kontrast ölçümü `start_s` anındaki video karesinden).
- **VID_002:** `spoken_disclosure.present = false` → `warn` ("Yalnızca sesli paylaşımlarda zorunludur; videoda da önerilir").
- **VID_003:** Her `claim` için kategori riskine göre `warn`/`fail`, `time_s = t`.
- **DSC_001:** `refPrice = min(price)` aralık `[start - 10g, start - 1g]`. `|strikethrough - refPrice| > priceTolerance` → `fail`.
- **DSC_002:** `realPct = round((refPrice - sale) / refPrice * 100)`. `|claimed - realPct| > percentTolerance` → `fail`.
- **DSC_003:** Son 90 günde fiyatın `strikethrough_price`'a (±1 TL) eşit olduğu gün sayısı `< minDaysAtPrice` → `fail` ("Üzeri çizili fiyat son 90 günde hiç uygulanmamış").
- **DSC_004:** Son 90 günde fiyatın `sale_price`'ın en fazla %`priceTolerancePct` üstünde olduğu günlerin oranı `≥ normalPriceShare` → `warn` ("Bu 'indirimli' fiyat aslında ürünün olağan fiyatı").
- **PKG_001:** `visual_share ≥ minVisualShare` olan bir öğenin `percent ≤ maxPercent` ise ve içerikte daha yüksek oranlı başka bir bileşen varsa → `fail`. Mesaj: "Görselde {öğe} baskın, içerikte %{oran}; en yüksek oranlı bileşen {diğer} %{oran}."

## 8. Piksel modülü (`lib/pixel.ts`)

1. `box_2d` → piksel dikdörtgen. 2. `getImageData`, her piksel için WCAG relative luminance.
3. En koyu %15 ve en açık %15 kümelerinin ortalama renkleri → yazı/arka plan.
4. `contrast = (L_light + 0.05) / (L_dark + 0.05)`. 5. `heightRatio = (ymax - ymin) / 1000`.
6. `overlapRatio = kesişim alanı / kutu alanı`.
Videoda: `<video>` elementini ilgili saniyeye sarıp karesi canvas'a çizilir, aynı ölçüm uygulanır.

## 9. Düzeltme (`lib/fix.ts`)

- **Story:** Canvas'ta güvenli konuma (varsayılan x=4%, y=13%) "Reklam · {Marka Adı}" etiketi (ör. "Reklam · Lumi Cosmetics"; çıplak `@handle` INF_002'de `warn` verdiği için kullanılmaz): beyaz yazı, yarı opak siyah yuvarlak arka plan (kontrast ≥ 7:1), yükseklik ≥ %3. Yeni PNG **gerçekten tekrar `/api/analyze`'a gönderilir**, yeşil olmalı.
- **Caption:** Başa "Reklam · @{marka} tarafından sağlandı." eklenir, diğer etiketler sonra gelir.
- **Reels:** Video düzenlenmez. Her ihlal için öneri: "İlk 3 saniyede 'Reklam · @marka' etiketi ekleyin", "0:07'deki cümleyi kesin/yeniden çekin".
- **Banner:** Görsel değişmez. Öneri kartı: `refPrice`, `realPct`, önerilen başlık metni.
- **Ürün görseli:** Öneri metni (ör. "Ana bileşeni görselde eşit ağırlıkta gösterin veya oranları ön yüzde belirtin").

## 10. Ekran akışı

1. **Başlangıç:** 4 kart: Story / Reels / İndirim görseli / Ürün görseli.
2. **Yükleme:** Sahneye göre: görsel/video, marka adı, @handle, opsiyonel caption; indirimde kampanya başlangıç tarihi + fiyat CSV'si ("Marka fiyat verisi"); üründe opsiyonel içerik listesi metni.
3. **Analiz:** yükleniyor durumu.
4. **Rapor:** sol: `AnnotatedImage` / `VideoTimeline` / `PriceChart`; sağ: `ViolationList` + `PrecedentCard`.
5. **Düzelt:** sahneye göre (§9).
6. **Rapor indir:** `/report`.

## 11. Demo verisi

Kurgusal marka **Lumi Cosmetics**, kurgusal hesap **@demo_icerik**. Gerçek marka/kişi kullanılmaz.

- `story-bad.png` (1080×1920): sağ altta yanıt alanında küçük, düşük kontrastlı "#işbirliği". "Reklam/Tanıtım" yok, marka adı yok.
- `reels-bad.mp4` (≤ 30 sn, ekip çeker): "#işbirliği" ancak 18. saniyede ve sağ alt köşede; 0:07'de "iki haftada kırışıklıklarım tamamen yok oldu", 0:14'te "dermatoloğum önerdi". Sesli ibare yok.
- `banner-bad.png`: "%75 İNDİRİM", üzeri çizili "1.999 TL", "499 TL".
- `prices.csv` (`date,price`, `YYYY-MM-DD`): kampanya başlangıcı `2026-11-20`, 90+ gün. Fiyat 899–999 arasında dalgalanır, **1.999 hiç uygulanmaz**, `2026-11-10`–`2026-11-19` en düşük **899**.
  Beklenen: DSC_001 fail ("899 olmalı"), DSC_002 fail ("%75 değil %44"), DSC_003 fail ("1.999 TL 90 günde hiç uygulanmadı").
- `product-bad.png`: büyük çilek görselli reçel etiketi; içerik listesinde "elma %60, çilek %3". Beklenen: PKG_001 fail.

## 12. İş bölümü (ekip netleştirecek)

- **Kişi 1:** `lib/gemini.ts` + `/api/analyze` (4 assetType, prompt + şema), `lib/pixel.ts`.
- **Kişi 2:** Tüm ekranlar, `AnnotatedImage`, `VideoTimeline`, `PriceChart`, `fix.ts` (canvas), `/report`.
- **Kişi 3:** `lib/rules/*` + `lib/csv.ts` + testler, `data/*.json`, demo dosyaları, mevzuat doğrulama; deck ve Muse Image mockup'ları.
  (Kişi 3 kod yazmıyorsa kural motoru Kişi 1'e, `pixel.ts` Kişi 2'ye geçer.)

## 13. Kilometre taşları

(5 Aralık 2026'da influencer kapsamına göre güncellendi; eski M3 indirim ve M7 ürün kaldırıldı.)

- **M0:** Kurulum, `.env.example`, `/api/analyze` bir görseli Gemini'ye gönderip ham JSON döndürüyor. **İlk test: demo story'deki küçük etiketin kutusu doğru mu?**
- **M1:** Story: INF_001–003 + ihlal listesi.
- **M2:** `AnnotatedImage` + precedents.
- **M3:** `pixel.ts` → INF_004–005 + arayüz bölgeleri overlay.
- **M4:** Story düzeltme + tekrar analiz → yeşil (demo modunda yedekli).
- **M5:** Reels: video Facts + VID_001–003 + `VideoTimeline`. **Önce zaman damgası hassasiyetini test et.**
- **M6:** `/report`, UI cilası, README.

## 14. Kurallar (Claude Code için)

- **Bu bir hackathon prototipi:** en basit çalışan çözümü seç, aşırı mühendislik yapma, demoyu her şeyin önünde tut.
- Kapsam dışı özellik ekleme. Emin değilsen sor.
- Kural metinleri, eşikler, emsaller, kategoriler `data/` altındaki JSON'lardan okunur.
- Gemini'ye karar verdirme; sadece Facts çıkarsın. Şemalarda enum kullan.
- `lib/rules/*`, `lib/pixel.ts`, `lib/csv.ts` saf fonksiyonlar ve testli.
- API anahtarı sadece sunucuda.
- Arayüz metinleri Türkçe.
- README: ne yaptığı, kurulum, mimari (Gemini gerçekleri çıkarır / kod karar verir), mevzuat ve emsal kaynakları, eşiklerin CheckAd yorumu olduğu, demo verilerinin kurgusal olduğu.

## 15. Mevzuat hafızası

Mevzuat, madde numaraları ve doğrulanmış emsaller: `docs/MEVZUAT.md`. Kural dayanağı yazarken önce oraya bak; ⚠️ işaretli bilgileri sunumda kullanma.
