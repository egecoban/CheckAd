# Karar: Riskli ifade kontrolü (hibrit yaklaşım)

**Tarih:** 5 Aralık 2026 · **Durum:** Uygulandı (5 Aralık 2026), aşağıdaki "Uygulama" bölümündeki düzeltmelerle

## Sorun

CheckAd bugün yalnızca m. 23/A'nın şekil kurallarına (INF_001–006: ibare, reklam veren adı, sıra, okunabilirlik, arayüz çakışması, caption) bakıyor. AI Agent görseldeki **bütün** yazıları okuyor, ama "İki haftada kırışıklıklarım tamamen yok oldu", "Kolay parayı katladım", "Kimse bilmezken hemen girin" gibi cümleleri değerlendiren bir kural yok. Bu ifadeler aldatıcı reklam (6502 m. 61, Yön. m. 7), akademik/uzman unvanı (m. 7/5-g), tedavi iddiası (m. 8/3 ve kozmetik mevzuatı) ve yasa dışı şans oyunu (m. 27/3) kapsamına girebiliyor.

## Seçenekler

1. **AI Agent serbest yorumlasın** ("bu görseli mevzuata göre değerlendir"). Reddedildi: madde numarası, ceza ya da emsal uydurabilir; aynı görselde farklı karar verebilir; test edilemez; "AI Agent yalnızca gerçekleri çıkarır, kararı kod verir" ilkesini bozar.
2. **Hibrit (seçilen).** AI Agent her yazıyı okur ve riskli ifadeleri **kapalı bir kategori listesine** göre sınıflandırır (alıntı + kutu + kategori). Durumu (ihlal/riskli), madde numarasını, mesajı ve emsali **bizim kodumuz** `data/rules.json`'dan verir. Model hiçbir zaman madde numarası ya da hukuki hüküm yazmaz.

## Karar

- Kategoriler ve sonuçları:

| Kategori (enum) | Kural id | Sonuç | Dayanak (ekranda görünen) | Örnek |
|---|---|---|---|---|
| `illegal_gambling` | CLM_GAMBLING | fail | Yön. m. 27/3 ⚠️ | slot/casino görseli, "gizli kazanç sitesi" |
| `health_treatment` | CLM_TREATMENT | fail | Yön. m. 7, m. 8/3 | "akneyi tedavi eder" |
| `guaranteed_earnings` | CLM_EARNINGS | warn | 6502 m. 61, Yön. m. 7 | "kolay parayı katladım" |
| `false_urgency` | CLM_URGENCY | warn | Yön. m. 7 | "kimse bilmezken hemen girin" |
| `absolute_result` | CLM_RESULT | warn | Yön. m. 7 | "iki haftada tamamen yok oldu" |
| `professional_endorsement` | CLM_EXPERT | warn | Yön. m. 7/5-g | "dermatoloğum önerdi" |
| `absolute_natural` | CLM_NATURAL | warn | Yön. m. 7 | "%100 doğal", "kimyasal içermez" |
| `unverified_test` | CLM_TEST | warn | Yön. m. 7 | "klinik olarak kanıtlanmış" |
| `other_risk` | CLM_OTHER | warn | "Hukuki inceleme önerilir" (madde yok) | listeye uymayan riskli iddia |

- Hiç riskli ifade yoksa tek satır: **CLM_000 "Riskli ifadeler" → pass** ("Görselde riskli ifade bulunmadı.").
- Mesajlar hüküm vermez: "… iddiası. Kanıtlanamıyorsa aldatıcı reklam sayılabilir; hukuki inceleme önerilir."
- İlk sürümde **yalnızca görsel** taranır. Caption AI Agent'a gitmediği için (spec §6.1) caption taraması sonraki adım.
- Etiket düzeltmesi iddiaları silmez; iddia varsa düzeltme sonrası sonuç "Yayından önce gözden geçirin" kalır. Bu beklenen davranış.
- ⚠️ m. 27/3'ün metni doğrulanmadı. Sunumdan önce RG 1 Temmuz 2026 (sayı 33297) metninden teyit edilmeli; teyit edilemezse dayanak "Yön. m. 7" olarak gösterilir.
- Emsal: Bu kategoriler için doğrulanmış Reklam Kurulu kararı yok; `precedentIds` boş kalır, **emsal uydurulmaz**.
- Demo için gerçek kişi/paylaşım görseli kullanılmaz; kurgusal örnek üretilir.

Jüriye tek cümle: *"Yapay zekâ okur ve sınıflandırır; hangi maddenin ihlal edildiğine yazılı kural karar verir. Bu yüzden her uyarının dayanağını gösterebiliyoruz."*

## Uygulama (5 Aralık 2026)

Yukarıdaki tablo şu düzeltmelerle uygulandı (geçerli olan bu bölümdür):

- **Kategori adı `gambling`** (`illegal_gambling` değil). AI Agent'a yalnızca gözlem olarak tarif edilir ("promotes betting, casino, slots or jackpots"); yasallık ifadesi geçmez.
- **CLM_GAMBLING `warn`** (tabloda `fail`). Mesaj: "Bahis/şans oyunu içeriği tespit edildi: {alıntılar}. Lisanslı bir operatöre ait değilse reklamı yasaktır; hukuki inceleme önerilir." Yalnızca `gambling_ui` varsa: "Görselde şans oyunu/bahis arayüzü var. …"
- **`other_risk` / CLM_OTHER yok.** AI Agent yalnızca listedeki 9 kategoriyi döndürür.
- **CLM_DENIAL `fail` (eklendi 5 Aralık 2026):** "reklam falan değil" gibi reklamı inkâr eden ifade. Hem kod (olumsuzlanmış "reklam/tanıtım" satırları: görsel, caption, Reels ekran yazısı) hem AI Agent (`ad_denial`: başka sözcüklerle ya da sesli inkâr) besler; aynı yeri gösterenler birleşir. Satır Instagram arayüzünün altında kalıyorsa mesaj bunu da söyler.
- **Tek kategori kaynağı:** `data/claim-categories.json` (id + AI Agent'a gösterilen İngilizce tanım). Şemadaki enum ve prompt listesi buradan üretilir; `lib/types.ts`'te ayrı bir liste yok.
- **Durum tek yerde:** fail/warn yalnızca `data/rules.json` → `params.status`. `claim-categories.json`'da `risk` alanı yok.
- **Ortak kural seti:** CLM_* kuralları story ve Reels için ortak. Reels'te VID_003 aynı kuralları kutu yerine saniyeyle çalıştırır; `rules.json`'daki eski VID_003 kaydı kaldırıldı.
- **Bütün dayanaklarda** `"_verify": "RG 33297 metninden teyit edilecek"` notu var (yalnızca m. 27/3'te değil).
- Dayanaklar tablodaki gibi (CLM_EARNINGS: "6502 m. 61, Yön. m. 7"). CLM_000 özet satırı: "6502 m. 61, Yön. m. 7, m. 7/5-g, m. 8/3, m. 27/3".
- Mesajlarda alıntılar tırnak içinde listelenir, ardından ek gelmez: "“İki haftada kırışıklıklarım tamamen yok oldu!” kesin sonuç iddiası içeriyor. Kanıtlanamıyorsa aldatıcı reklam sayılabilir; hukuki inceleme önerilir."
- Demo: `public/demo/story-test-iddia.png` (kurgusal Lumi Cosmetics serumu); kayıtlı AI Agent çıktısı `data/demo-facts.json`'da. Canlı AI Agent üç iddiayı doğru kategoride, iki satırlık cümleyi tek kutuda döndürdü; mevcut `story-test.png` için `claims: []` döndü.

Aşağıdaki devir prompt'u tarihsel kayıttır; yukarıdaki düzeltmelerden önce yazıldı.

---

# Devir prompt'u (başka bir AI asistanına verilecek)

Aşağıdaki metni olduğu gibi kopyalayın.

````text
Sen CheckAd projesinde çalışan bir yazılım geliştiricisisin. Repo: /Users/ege/Projects/CheckAd (public GitHub: egecoban/CheckAd). Önce CLAUDE.md, docs/MEVZUAT.md ve docs/HIBRIT-IDDIA-KONTROLU.md dosyalarını oku. Bu bir 48 saatlik hackathon prototipi: en basit çalışan çözüm, demo her şeyin önünde.

## Proje özeti
- Next.js 16 (App Router) + React 19 + TypeScript strict + Tailwind v4 + shadcn/ui, Vitest. Arayüz Türkçe, kod/değişken adları İngilizce.
- Kullanıcı bir Instagram story görseli yükler. `/api/analyze` görseli AI Agent'a gönderir (`lib/ai-agent.ts`, `@google/genai`, `responseSchema` ile JSON). AI Agent yalnızca GERÇEKLERİ çıkarır (yazılar, kutular). Karar her zaman tarayıcıda çalışan deterministik kural motorundadır (`lib/rules/*`). Kural metinleri, eşikler, madde numaraları `data/rules.json`'dadır, koda gömülmez.
- Koordinatlar AI Agent standardı: `box_2d = [ymin, xmin, ymax, xmax]`, 0–1000.
- Demo modu: `/story?demo=1` ya da API hatasında `data/demo-facts.json`'daki kayıtlı AI Agent çıktısı kullanılır.

## Görev: hibrit "riskli ifade" kontrolü (story görseli)
docs/HIBRIT-IDDIA-KONTROLU.md'deki karar tablosunu uygula.

1. **lib/types.ts**: `StoryFacts`'e ekle:
   - `claims: { quote: string; box_2d: Box2D; category: ClaimCategory }[]`
   - `visual_flags: VisualFlag[]` (şimdilik yalnızca `"gambling_ui"`)
   - `CLAIM_CATEGORIES` sabit dizisi (as const): illegal_gambling, health_treatment, guaranteed_earnings, false_urgency, absolute_result, professional_endorsement, absolute_natural, unverified_test, other_risk.

2. **lib/ai-agent.ts**:
   - `STORY_PROMPT`'a aşağıdaki bölümü ekle. Mevcut OCR kurallarını değiştirme.
   - `storySchema`'ya `claims` (category için enum) ve `visual_flags` (enum) ekle.
   - `parseStoryFacts`: alanlar yoksa ya da hatalıysa boş dizi döndür (eski demo kayıtları bozulmasın). Bilinmeyen kategoriyi at. `normalizeBox` kullan. Boş quote'u at.
   Prompt eki (İngilizce kalsın):
   ```
   Also list risky advertising claims in "claims". For each sentence in the image (it may span several lines) that makes one of the claims below, add one item:
   - "quote": the sentence exactly as written
   - "box_2d": a tight box around the whole sentence, same format as above
   - "category": one of
     - "illegal_gambling": promotes betting, casino, slots, jackpots or a secret "earning site"
     - "guaranteed_earnings": promises easy, certain or fast money ("parayı katladım", "garantili kazanç")
     - "false_urgency": pressure to act immediately or secrecy ("hemen girin", "kimse bilmezken", "son saatler")
     - "health_treatment": claims to treat, cure or prevent a disease or medical condition
     - "absolute_result": certain, complete or very fast results ("tamamen yok oldu", "2 günde")
     - "professional_endorsement": a doctor, dermatologist, expert, academic title or clinic recommends it
     - "absolute_natural": absolute purity or safety ("%100 doğal", "kimyasal içermez", "tamamen zararsız")
     - "unverified_test": claims of tests or proof ("klinik olarak kanıtlanmış", "dermatolojik test edildi")
     - "other_risk": any other claim that could mislead consumers; use sparingly
   One sentence may appear once per category it matches. Do not judge legality and do not cite any law. Report only what is written. Empty array if none.
   "visual_flags": include "gambling_ui" if slot machines, casino games, jackpots or betting screens are shown. Empty array otherwise.
   ```

3. **data/rules.json**:
   - Karar tablosundaki her kategori için bir kural ekle: CLM_GAMBLING, CLM_TREATMENT, CLM_EARNINGS, CLM_URGENCY, CLM_RESULT, CLM_EXPERT, CLM_NATURAL, CLM_TEST, CLM_OTHER. Bir de özet kuralı CLM_000 ekle.
   - Hepsinde `package: "claims"` olsun. Mevcut kurallarla aynı alanları doldur: title, short, summary, boxLabels, article, interpretation, precedentIds, params, messages.
   - `params.category` ve `params.status` (fail|warn) değerleri tablodan gelsin.
   - `precedentIds: []` olsun. Emsal UYDURMA.
   - `article` değerleri tablodaki gibi. CLM_GAMBLING için "Yön. m. 27/3" yaz ve `"_verify": "m. 27/3 metni RG 33297'den teyit edilecek"` notunu ekle.
   - Mesaj şablonu örneği: `"“{quotes}” ifadesi kesin sonuç iddiası içeriyor. Kanıtlanamıyorsa aldatıcı reklam sayılabilir; hukuki inceleme önerilir."` Mesajlar asla "suçtur", "yasaktır" gibi hüküm vermez.
   - CLM_000 pass mesajı: "Görselde riskli ifade bulunmadı."
   - Türkçe ek kuralı: sayılardan ve tırnaklardan sonra ek gelmeyecek şekilde yaz (bkz. mevcut INF_004 mesajları).

4. **lib/rules/claims.ts** (yeni, saf fonksiyon):
   - Girdi: facts.claims ve visual_flags. Çıktı: `RuleOutcome[]` (lib/rules/influencer.ts'deki tipler).
   - Her kategori için en fazla bir sonuç üret. Aynı kategorideki alıntıları birleştir: en fazla 3 alıntı, kalanı "ve N ifade daha". `box_2d` ilk alıntının kutusu olsun.
   - `visual_flags` içinde `gambling_ui` varsa ve claims'te illegal_gambling yoksa, kutusuz bir CLM_GAMBLING sonucu üret. Mesaj: "Görselde şans oyunu/bahis arayüzü var."
   - Hiç sonuç yoksa CLM_000 pass üret.
   - `lib/rules/engine.ts`: `evaluateStory` bu sonuçları INF sonuçlarının ardına eklesin. `STORY_RULE_IDS`'e yalnızca "CLM_000" eklensin; sonuç gelmeden önceki kontrol listesinde "Riskli ifadeler" olarak görünür.
   - ruleId'ler benzersiz kalmalı. Arayüz `key={v.ruleId}` kullanıyor: ViolationList, report sayfası, hover. Bu yüzden kategori başına tek Violation şart.

5. **Arayüz**: Büyük değişiklik gerekmemeli.
   - Yeni satırlar ViolationList'te, kutular görselde (`lib/story-view.ts` groupAnnotations) ve raporda (`app/report/page.tsx`) otomatik görünmeli. Kontrol et.
   - "Etiketi ekle" düzeltmesi (`applyFix`) iddiaları silmez. İddia varken düzeltme sonrası "Yayından önce gözden geçirin" kalması beklenen davranış.
   - Düzeltme butonu yalnızca INF ihlallerinde anlamlı. `canFix` koşulunu, yalnızca CLM sonuçları kaldığında butonu göstermeyecek şekilde ayarla.

6. **Demo verisi**:
   - `scripts/make-test-story.mjs`'e kurgusal bir örnek ekle: `public/demo/story-test-iddia.png`, Lumi Cosmetics serumu. Görseldeki yazılar: "İki haftada kırışıklıklarım tamamen yok oldu!", "Dermatoloğum önerdi", "%100 doğal". Üstte doğru bir "Reklam · Lumi Cosmetics" ibaresi olsun ki yalnızca iddialar görünsün.
   - Gerçek kişi ya da gerçek paylaşım görseli kullanma.
   - `data/demo-facts.json`'a bu örnek için kayıt ekle. AI Agent kotası varsa `node scripts/record-demo-facts.mjs http://localhost:3000 story-test-iddia.png` çalıştır. Kota yoksa (429) kutuları üretim scriptindeki koordinatlardan elle türet ve `_derived` altına not düş (mevcut story-test-reklam.png örneği gibi).
   - Mevcut kayıtlara `claims: []`, `visual_flags: []` ekle ya da parser'ın eksik alanı tolere ettiğinden emin ol.

7. **Testler** (Vitest, tests/claims.test.ts + AI Agent parser testi):
   - Her kategori doğru kurala ve duruma gider.
   - Aynı kategorideki alıntılar birleşir, 3'ten fazlası "ve N ifade daha" olur.
   - gambling_ui tek başına CLM_GAMBLING üretir.
   - Hiç iddia yoksa CLM_000 pass olur.
   - Parser bilinmeyen kategoriyi atar, eksik alanda boş dizi döner.
   - Mevcut 91 testin tamamı geçmeye devam etmeli.

## Kabul kriterleri
- `npx tsc --noEmit -p .`, `npx eslint app components lib tests`, `npx vitest run` temiz.
- `/story?demo=1` → "Örnek story ile dene" → Kontrol et: eski akış aynı kalmalı. Sonuç "Yayına hazır değil · 2 ihlal" + CLM_000 "Riskli ifade bulunmadı" olmalı. Etiketi ekle → "Yayına hazır".
- Yeni iddia örneğinde ilgili cümlelerin üstünde sarı kutular ve "riskli" satırları görünmeli. Hiçbir satırda uydurma madde numarası ya da emsal olmamalı.
- Uyum raporu (`/report`) yeni satırları göstermeli ve PDF'te taşma olmamalı.

## Kurallar
- AI Agent'a karar verdirme. Madde numarası, ceza ya da emsal yalnızca data/*.json'dan gelir.
- API anahtarı yalnızca sunucuda (.env.local). Anahtarı asla sohbete yazma, asla commit etme.
- Commit ve push yalnızca kullanıcı isterse.
- Kapsam dışı özellik ekleme (caption taraması, Reels, otomatik ifade düzeltme bu işin parçası değil).
- Kod stilini koru: saf fonksiyonlar lib/rules/'da, metinler data/rules.json'da, yorumlar İngilizce ve kısa.
- Bitince ne değiştiğini, neyin doğrulandığını ve neyin doğrulanamadığını (ör. kota yüzünden canlı AI Agent testi) kısaca raporla.
````
