"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Download,
  ListChecks,
  LoaderCircle,
  Plus,
  RotateCcw,
  Tag,
  X,
} from "lucide-react";
import type { Annotation } from "@/components/AnnotatedImage";
import { PrecedentCard } from "@/components/PrecedentCard";
import { StoryPreview } from "@/components/StoryPreview";
import { RuleChecklist, ViolationList } from "@/components/ViolationList";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { precedentsFor } from "@/lib/precedents";
import { getRule } from "@/lib/rules/config";
import { evaluateStory, STORY_RULE_IDS, summarize } from "@/lib/rules/engine";
import demoFacts from "@/data/demo-facts.json";
import { disclosureLabelText, fixCaption, labelAsFact } from "@/lib/fix";
import { drawDisclosureLabel } from "@/lib/fix-canvas";
import { measureContrastByBox } from "@/lib/measure";
import { boxKey, type Zone } from "@/lib/pixel";
import { resizeImage } from "@/lib/resize";
import uiZones from "@/data/ui-zones.json";
import type {
  AnalyzeMeta,
  AnalyzeResponse,
  RuleStatus,
  StoryFacts,
  StoryText,
  Violation,
} from "@/lib/types";
import { cn } from "@/lib/utils";

type Prepared = Awaited<ReturnType<typeof resizeImage>>;

const DEMO_SAMPLE = "story-test.png";
const DEMO_FACTS = demoFacts as unknown as Record<
  string,
  StoryFacts | undefined
>;

/** A checked image and what was read from it; kept as "Önce" when a fix is applied. */
type Snapshot = {
  image: Prepared;
  facts: StoryFacts;
  contrastByBox: Record<string, number>;
  meta: AnalyzeMeta | null;
  demo: boolean;
  caption: string;
};

/**
 * Demo mode (spec §0): facts recorded from Gemini for the sample stories (data/demo-facts.json).
 * A fixed sample reuses its parent's facts plus the label CheckAd drew.
 */
function recordedFacts(
  source: string | null,
  label: StoryText | null,
): StoryFacts | null {
  if (!source) return null;
  if (source.startsWith("fixed:")) {
    const parent = DEMO_FACTS[source.slice("fixed:".length)];
    return parent && label
      ? { ...parent, texts: [label, ...parent.texts] }
      : null;
  }
  return DEMO_FACTS[source] ?? null;
}
const CAPTION_VISIBLE = getRule("INF_006").params.captionVisibleChars as number;
const STORY_ZONES = uiZones.instagram_story as Zone[];

function boxLabel(ruleId: string, status: RuleStatus) {
  const rule = getRule(ruleId);
  return (status !== "na" && rule.boxLabels?.[status]) || rule.short;
}

const TONE = {
  fail: "fail",
  warn: "warn",
  pass: "pass",
  na: "neutral",
} as const;

/**
 * One box per text item: several rules often point at the same disclosure. The worst status sets
 * the color; the labels of all rules at that status are joined (max two).
 */
function groupAnnotations(sorted: Violation[]): Annotation[] {
  const groups = new Map<string, Violation[]>();
  for (const v of sorted) {
    if (!v.box_2d || v.status === "na") continue;
    const key = boxKey(v.box_2d);
    groups.set(key, [...(groups.get(key) ?? []), v]);
  }
  return [...groups].map(([key, items]) => {
    const worst = items[0].status;
    const labels = [
      ...new Set(
        items
          .filter((v) => v.status === worst)
          .map((v) => boxLabel(v.ruleId, v.status)),
      ),
    ];
    return {
      id: key,
      box_2d: items[0].box_2d!,
      label: (worst === "pass" ? labels.slice(0, 1) : labels.slice(0, 2)).join(
        " · ",
      ),
      tone: TONE[worst],
    };
  });
}

const seconds = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 1 });

export default function StoryPage() {
  const [image, setImage] = useState<Prepared | null>(null);
  const [brandName, setBrandName] = useState("Lumi Cosmetics");
  const [handle, setHandle] = useState("lumicosmetics");
  const [caption, setCaption] = useState("");
  const [facts, setFacts] = useState<StoryFacts | null>(null);
  const [meta, setMeta] = useState<AnalyzeMeta | null>(null);
  const [contrastByBox, setContrastByBox] = useState<
    Record<string, number> | undefined
  >();
  const [demo, setDemo] = useState(false);
  /** Sample name ("story-test.png"), "fixed:<sample>", or null for the user's own upload. */
  const [source, setSource] = useState<string | null>(null);
  const [labelFact, setLabelFact] = useState<StoryText | null>(null);
  const [before, setBefore] = useState<Snapshot | null>(null);
  const [showBefore, setShowBefore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [fixing, setFixing] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  /** True while a new upload is being resized; blocks checks so old results never land on it. */
  const [preparing, setPreparing] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);

  // Blob URLs of the current and "before" images are released when leaving the page.
  const liveUrls = useRef<string[]>([]);
  useEffect(() => {
    liveUrls.current = [image?.url, before?.image.url].filter(
      (u): u is string => !!u,
    );
  }, [image, before]);
  useEffect(
    () => () => liveUrls.current.forEach((u) => URL.revokeObjectURL(u)),
    [],
  );

  function clearChecks() {
    if (before) URL.revokeObjectURL(before.image.url);
    setBefore(null);
    setShowBefore(false);
    setFacts(null);
    setMeta(null);
    setContrastByBox(undefined);
    setDemo(false);
    setLabelFact(null);
    setActiveId(null);
  }

  async function loadFile(
    file: File | undefined,
    sample: string | null = null,
  ) {
    if (!file) return;
    setError(null);
    setPreparing(true);
    try {
      const prepared = await resizeImage(file);
      if (image) URL.revokeObjectURL(image.url);
      clearChecks();
      setImage(prepared);
      setSource(sample);
    } catch {
      setError("Görsel açılamadı. PNG, JPEG veya WebP bir dosya deneyin.");
    } finally {
      setPreparing(false);
    }
  }

  async function loadDemo() {
    setDemoLoading(true);
    try {
      const res = await fetch(`/demo/${DEMO_SAMPLE}`);
      if (!res.ok) throw new Error(String(res.status));
      const blob = await res.blob();
      await loadFile(
        new File([blob], "ornek-story.png", { type: blob.type }),
        DEMO_SAMPLE,
      );
    } catch {
      setError(
        "Örnek görsel yüklenemedi. Sayfayı yenileyip tekrar deneyin ya da kendi görselinizi seçin.",
      );
    } finally {
      setDemoLoading(false);
    }
  }

  function reset() {
    if (image) URL.revokeObjectURL(image.url);
    clearChecks();
    setImage(null);
    setSource(null);
    setError(null);
  }

  /**
   * Reads the image with Gemini. If that fails (network, quota) or /story?demo=1 is open, falls back
   * to the facts recorded for the sample stories, and says so on screen.
   */
  async function analyzeImage(
    img: Prepared,
    src: string | null,
    label: StoryText | null,
  ) {
    setLoading(true);
    setError(null);
    setFacts(null);
    setActiveId(null);
    try {
      const forceDemo = new URLSearchParams(window.location.search).has("demo");
      let read: {
        facts: StoryFacts;
        meta: AnalyzeMeta | null;
        demo: boolean;
      } | null = null;
      let apiError: string | null = null;

      if (!forceDemo) {
        try {
          const body = new FormData();
          body.set("assetType", "story");
          body.set("file", img.file);
          const res = await fetch("/api/analyze", { method: "POST", body });
          const data = (await res.json()) as AnalyzeResponse;
          if (data.ok)
            read = { facts: data.facts, meta: data.meta, demo: false };
          else apiError = data.error;
        } catch {
          apiError =
            "Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin.";
        }
      }

      if (!read) {
        const recorded = recordedFacts(src, label);
        if (recorded) {
          if (forceDemo) await new Promise((r) => setTimeout(r, 1200));
          read = { facts: recorded, meta: null, demo: true };
        }
      }
      if (!read) {
        setError(
          apiError ??
            "Demo modunda yalnızca örnek story'ler kontrol edilebilir.",
        );
        return;
      }

      // Pixel contrast is measured here, in the browser, never asked of the model (spec §8).
      let measured: Record<string, number> = {};
      try {
        measured = await measureContrastByBox(
          img.url,
          read.facts.texts.map((t) => t.box_2d),
        );
      } catch {
        // INF_004 then reports that contrast could not be measured.
      }
      setContrastByBox(measured);
      setFacts(read.facts);
      setMeta(read.meta);
      setDemo(read.demo);
    } finally {
      setLoading(false);
    }
  }

  const analyze = () => image && analyzeImage(image, source, labelFact);

  /** Spec §9: draw the disclosure label, fix the caption, and really re-check the new image. */
  async function applyFix() {
    if (!image || !facts) return;
    const text = disclosureLabelText(brandName, handle);
    if (!text) {
      setError(
        "Etiket için reklam verenin adını ya da Instagram hesabını girin.",
      );
      return;
    }
    setFixing(true);
    setError(null);
    try {
      const drawn = await drawDisclosureLabel(
        image.url,
        text,
        "story-duzeltilmis.png",
      );
      const label = labelAsFact(drawn.layout, drawn.width, drawn.height, text);
      const fixedImage: Prepared = {
        file: drawn.file,
        url: drawn.url,
        width: drawn.width,
        height: drawn.height,
      };
      const fixedSource = source ? `fixed:${source}` : null;
      setBefore({
        image,
        facts,
        contrastByBox: contrastByBox ?? {},
        meta,
        demo,
        caption,
      });
      // Functional update: keeps anything typed while the label was being drawn.
      setCaption((c) => (c.trim() ? fixCaption(c, brandName, handle) : c));
      setShowBefore(false);
      setImage(fixedImage);
      setSource(fixedSource);
      setLabelFact(label);
      setFixing(false);
      await analyzeImage(fixedImage, fixedSource, label);
    } catch {
      setError("Düzeltilmiş görsel oluşturulamadı. Tekrar deneyin.");
    } finally {
      setFixing(false);
    }
  }

  // Rules run in the browser: editing brand, handle or caption re-evaluates instantly, no new Gemini call.
  const viewing = showBefore && before ? before : null;
  const shown = viewing ?? { image, facts, contrastByBox, meta, demo, caption };
  const violations = useMemo(
    () =>
      shown.facts
        ? evaluateStory({
            facts: shown.facts,
            brandName,
            handle,
            caption: shown.caption,
            contrastByBox: shown.contrastByBox,
          })
        : null,
    [shown.facts, brandName, handle, shown.caption, shown.contrastByBox],
  );
  const summary = violations ? summarize(violations) : null;
  const beforeSummary = useMemo(
    () =>
      before
        ? summarize(
            evaluateStory({
              facts: before.facts,
              brandName,
              handle,
              caption: before.caption,
              contrastByBox: before.contrastByBox,
            }),
          )
        : null,
    [before, brandName, handle],
  );
  const busy = loading || fixing || demoLoading || preparing;
  const isFixed = source?.startsWith("fixed:") || before !== null;
  const canFix = !viewing && !isFixed && !!summary && !summary.ok && !busy;
  const labelText = disclosureLabelText(brandName, handle);

  const annotations = summary ? groupAnnotations(summary.sorted) : [];
  const hovered = summary?.sorted.find((v) => v.ruleId === activeId);
  const activeBox =
    hovered?.box_2d && hovered.status !== "na" ? boxKey(hovered.box_2d) : null;
  const collision = summary?.sorted.find(
    (v) => v.ruleId === "INF_005" && v.status === "fail",
  );
  const collisionZone =
    STORY_ZONES.find((z) => z.name === collision?.measured?.zone) ?? null;

  const precedents = summary
    ? precedentsFor(summary.sorted.flatMap((v) => v.precedentIds))
    : [];
  const captionLength = [...caption].length;

  return (
    <main className="flex flex-col">
      <header className="flex items-end justify-between gap-6 px-8 pt-8 pb-6">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-[28px] leading-tight font-bold tracking-[-0.02em] text-ink">
            Story kontrolü
          </h1>
          <p className="max-w-[62ch] text-ink-soft">
            Story görselini ekleyin ve reklam verenin bilgilerini girin.
            Paylaşım, Ticari Reklam Yönetmeliği m. 23/A açısından kontrol
            edilir.
          </p>
        </div>
        {(image || facts) && (
          <Button variant="outline" onClick={reset} disabled={busy}>
            <Plus data-icon="inline-start" aria-hidden />
            Yeni kontrol
          </Button>
        )}
      </header>

      <div
        className={cn(
          "grid items-start gap-6 px-8 pb-12",
          "grid-cols-[auto_minmax(0,1fr)] [grid-template-areas:'preview_form''preview_results']",
          "min-[1400px]:grid-cols-[300px_auto_minmax(0,1fr)] min-[1400px]:[grid-template-areas:'form_preview_results']",
        )}
      >
        {/* Brief */}
        <section
          aria-labelledby="brief-title"
          className="flex flex-col gap-5 rounded-2xl bg-card p-6 shadow-card [grid-area:form]"
        >
          <h2 id="brief-title" className="text-[17px] font-bold text-ink">
            Paylaşım bilgileri
          </h2>

          <div className="grid gap-5 max-[1399px]:grid-cols-2">
            <div className="flex flex-col gap-2">
              <Label htmlFor="brand">Reklam veren</Label>
              <Input
                id="brand"
                value={brandName}
                onChange={(e) => setBrandName(e.target.value)}
                autoComplete="off"
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="handle">Instagram hesabı</Label>
              <div className="relative">
                <span
                  className="pointer-events-none absolute inset-y-0 left-3 grid place-items-center text-ink-soft"
                  aria-hidden
                >
                  @
                </span>
                <Input
                  id="handle"
                  value={handle}
                  onChange={(e) => setHandle(e.target.value.replace(/^@+/, ""))}
                  className="pl-7"
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between">
              <Label htmlFor="caption">Açıklama (caption)</Label>
              <span className="text-[13px] text-ink-soft">İsteğe bağlı</span>
            </div>
            <Textarea
              id="caption"
              rows={3}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Story bir gönderiyle de paylaşılacaksa açıklama metni"
              aria-describedby="caption-help"
            />
            <p
              id="caption-help"
              className="flex justify-between gap-3 text-[13px] text-ink-soft"
            >
              <span>
                Instagram ilk {CAPTION_VISIBLE} karakteri ve 2 satırı gösterir.
              </span>
              <span
                className={cn(
                  "shrink-0 tabular-nums",
                  captionLength > CAPTION_VISIBLE && "font-semibold text-warn",
                )}
              >
                {captionLength}/{CAPTION_VISIBLE}
              </span>
            </p>
          </div>

          <div className="flex flex-col gap-2.5 border-t border-blue-100 pt-5">
            <Button
              size="lg"
              onClick={analyze}
              disabled={!image || busy || !!viewing}
              className="w-full"
            >
              {loading ? (
                <>
                  <LoaderCircle
                    data-icon="inline-start"
                    className="animate-spin"
                    aria-hidden
                  />
                  Kontrol ediliyor…
                </>
              ) : facts ? (
                <>
                  <RotateCcw data-icon="inline-start" aria-hidden />
                  Görseli yeniden oku
                </>
              ) : (
                "Kontrol et"
              )}
            </Button>
            <p className="text-center text-[13px] text-ink-soft">
              {!image
                ? "Önce story görselini ekleyin."
                : facts
                  ? "Bilgileri değiştirdiğinizde sonuç anında güncellenir."
                  : "Görseldeki yazılar okunur, kurallar uygulanır."}
            </p>
          </div>
        </section>

        {/* Preview */}
        <section
          aria-label="Story önizlemesi"
          className="flex flex-col items-center gap-4 [grid-area:preview]"
        >
          {before && beforeSummary && (
            <BeforeAfter
              showBefore={showBefore}
              onChange={setShowBefore}
              disabled={busy}
              beforeLabel={verdict(beforeSummary).short}
              afterLabel={
                summary && !viewing
                  ? verdict(summary).short
                  : loading
                    ? "Okunuyor…"
                    : ""
              }
            />
          )}
          <StoryPreview
            src={shown.image?.url ?? null}
            annotations={annotations}
            activeId={activeBox}
            collisionZone={collisionZone}
            scanning={loading || fixing}
            disabled={busy}
            onFile={(f) => loadFile(f)}
            onDemo={loadDemo}
          />
        </section>

        {/* Results */}
        <section
          aria-labelledby="results-title"
          className="flex min-w-0 flex-col gap-4 [grid-area:results]"
        >
          <div className="overflow-hidden rounded-2xl bg-card shadow-card">
            <ResultsHeader
              loading={loading || fixing}
              fixing={fixing}
              error={error}
              summary={summary}
              meta={shown.meta}
              demo={shown.demo}
              viewingBefore={!!viewing}
              onRetry={image && facts === null ? analyze : undefined}
              fix={
                canFix && labelText
                  ? {
                      label: labelText,
                      captionToo: caption.trim() !== "",
                      onFix: applyFix,
                    }
                  : undefined
              }
              download={
                isFixed && !viewing && summary?.ok && image
                  ? { url: image.url, name: "story-duzeltilmis.png" }
                  : undefined
              }
            />
            {summary ? (
              <ViolationList
                violations={summary.sorted}
                activeId={activeId}
                onHover={setActiveId}
              />
            ) : (
              <RuleChecklist ruleIds={STORY_RULE_IDS} running={loading} />
            )}
            <p className="border-t border-blue-100 bg-blue-50/50 px-5 py-3 text-[13px] text-ink-soft">
              Yayın öncesi ön kontroldür, hukuki görüş değildir.
            </p>
          </div>

          {precedents.map((p) => (
            <PrecedentCard key={p.id} precedent={p} />
          ))}
        </section>
      </div>
    </main>
  );
}

/** Verdict wording shared by the results header and the before/after switch. */
function verdict(summary: ReturnType<typeof summarize>) {
  const { count } = summary;
  const tone = count.fail ? "fail" : count.warn ? "warn" : "pass";
  const title = count.fail
    ? "Yayına hazır değil"
    : count.warn
      ? "Yayından önce gözden geçirin"
      : "Yayına hazır";
  const short = count.fail
    ? `${count.fail} ihlal`
    : count.warn
      ? `${count.warn} riskli`
      : "Yayına hazır";
  return { tone, title, short } as const;
}

function BeforeAfter({
  showBefore,
  onChange,
  disabled,
  beforeLabel,
  afterLabel,
}: {
  showBefore: boolean;
  onChange: (before: boolean) => void;
  disabled: boolean;
  beforeLabel: string;
  afterLabel: string;
}) {
  const item = (active: boolean) =>
    cn(
      "flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-semibold transition-colors disabled:cursor-default",
      active ? "bg-card text-ink shadow-card" : "text-ink-soft hover:text-ink",
    );
  return (
    <div
      className="flex rounded-full bg-blue-100 p-1"
      role="group"
      aria-label="Düzeltme öncesi ve sonrası"
    >
      <button
        type="button"
        className={item(showBefore)}
        aria-pressed={showBefore}
        disabled={disabled}
        onClick={() => onChange(true)}
      >
        Önce
        <span className="font-normal text-ink-soft">{beforeLabel}</span>
      </button>
      <button
        type="button"
        className={item(!showBefore)}
        aria-pressed={!showBefore}
        disabled={disabled}
        onClick={() => onChange(false)}
      >
        Sonra
        {afterLabel && (
          <span className="font-normal text-ink-soft">{afterLabel}</span>
        )}
      </button>
    </div>
  );
}

function ResultsHeader({
  loading,
  fixing,
  error,
  summary,
  meta,
  demo,
  viewingBefore,
  onRetry,
  fix,
  download,
}: {
  loading: boolean;
  fixing: boolean;
  error: string | null;
  summary: ReturnType<typeof summarize> | null;
  meta: AnalyzeMeta | null;
  demo: boolean;
  viewingBefore: boolean;
  onRetry?: () => void;
  fix?: { label: string; captionToo: boolean; onFix: () => void };
  download?: { url: string; name: string };
}) {
  if (loading) {
    return (
      <Header
        title={fixing ? "Etiket ekleniyor…" : "Görsel okunuyor…"}
        tone="neutral"
        icon={<LoaderCircle className="animate-spin" strokeWidth={2.6} />}
      >
        {fixing
          ? "Görselin üstüne ibare etiketi çiziliyor."
          : "Yazılar ve konumları çıkarılıyor; ardından her madde kontrol edilecek."}
      </Header>
    );
  }
  if (error) {
    return (
      <Header
        title="Kontrol tamamlanamadı"
        tone="fail"
        icon={<X strokeWidth={2.8} />}
      >
        <span className="flex flex-col items-start gap-3">
          <span>{error}</span>
          {onRetry && (
            <Button variant="outline" size="sm" onClick={onRetry}>
              <RotateCcw data-icon="inline-start" aria-hidden />
              Tekrar dene
            </Button>
          )}
        </span>
      </Header>
    );
  }
  if (!summary) {
    return (
      <Header
        title="Kontrol listesi"
        tone="neutral"
        icon={<ListChecks strokeWidth={2.4} />}
      >
        Görsel kontrol edildiğinde her madde için sonuç burada görünür.
      </Header>
    );
  }

  const { count } = summary;
  const v = verdict(summary);
  const parts = [
    count.fail && `${count.fail} ihlal`,
    count.warn && `${count.warn} riskli nokta`,
    count.pass && `${count.pass} uygun`,
  ].filter(Boolean);

  return (
    <Header
      title={
        viewingBefore
          ? `Düzeltmeden önce: ${v.title.toLocaleLowerCase("tr-TR")}`
          : v.title
      }
      tone={v.tone}
      icon={
        v.tone === "fail" ? (
          <X strokeWidth={2.8} />
        ) : v.tone === "warn" ? (
          <AlertTriangle strokeWidth={2.6} />
        ) : (
          <Check strokeWidth={2.8} />
        )
      }
      actions={
        fix ? (
          <div className="flex flex-col items-start gap-2 pt-1">
            <Button onClick={fix.onFix}>
              <Tag data-icon="inline-start" aria-hidden />
              Etiketi ekle ve yeniden kontrol et
            </Button>
            <p className="text-[13px] text-ink-soft">
              Görselin üstüne “{fix.label}” etiketi eklenir
              {fix.captionToo && ", açıklamanın başına ibare yazılır"}; ardından
              görsel yeniden okunur.
            </p>
          </div>
        ) : download ? (
          <a
            href={download.url}
            download={download.name}
            className={cn(buttonVariants({ variant: "outline" }), "mt-1")}
          >
            <Download data-icon="inline-start" aria-hidden />
            Düzeltilmiş görseli indir
          </a>
        ) : undefined
      }
    >
      {parts.join(" · ")}
      {meta && (
        <> · görsel {seconds.format(meta.ms / 1000)} sn&apos;de okundu</>
      )}
      {demo && (
        <span className="ml-2 inline-flex rounded-full bg-blue-100 px-2 py-0.5 text-xs font-bold text-blue-900">
          Demo modu · kayıtlı sonuç
        </span>
      )}
    </Header>
  );
}

const headerTone = {
  neutral: { wrap: "", dot: "bg-blue-100 text-blue-700" },
  fail: { wrap: "bg-fail-surface", dot: "bg-fail-mark text-white" },
  warn: { wrap: "bg-warn-surface", dot: "bg-warn-mark text-ink" },
  pass: { wrap: "bg-pass-surface", dot: "bg-pass-mark text-white" },
};

function Header({
  title,
  tone,
  icon,
  children,
  actions,
}: {
  title: string;
  tone: keyof typeof headerTone;
  icon?: React.ReactNode;
  children: React.ReactNode;
  actions?: React.ReactNode;
}) {
  const t = headerTone[tone];
  return (
    <div
      className={cn(
        "flex items-start gap-3.5 border-b border-blue-100 px-5 py-5",
        t.wrap,
      )}
    >
      {icon && (
        <span
          className={cn(
            "grid size-10 shrink-0 place-items-center rounded-full [&_svg]:size-5",
            t.dot,
          )}
          aria-hidden
        >
          {icon}
        </span>
      )}
      <div className="flex min-w-0 flex-col gap-1">
        {/* Only the verdict is announced; the list below changes on every keystroke. */}
        <div
          aria-live="polite"
          aria-atomic="true"
          className="flex flex-col gap-1"
        >
          <h2
            id="results-title"
            className="text-[19px] leading-tight font-bold tracking-[-0.01em] text-ink"
          >
            {title}
          </h2>
          <div className="text-ink-soft">{children}</div>
        </div>
        {actions}
      </div>
    </div>
  );
}
