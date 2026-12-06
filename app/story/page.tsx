"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Check,
  Download,
  FileText,
  ListChecks,
  LoaderCircle,
  Plus,
  RotateCcw,
  Tag,
  X,
} from "lucide-react";
import { AnalysisSteps, STORY_STEPS, useAnalysisSteps } from "@/components/AnalysisSteps";
import { PrecedentCard, SanctionNote } from "@/components/PrecedentCard";
import { StoryPreview } from "@/components/StoryPreview";
import { RuleChecklist, ViolationList } from "@/components/ViolationList";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { failPrecedents, precedentsFor, type Precedent } from "@/lib/precedents";
import { getRule } from "@/lib/rules/config";
import { reportId, type ReportCheck } from "@/lib/report";
import { imageToDataUrl, saveReport } from "@/lib/report-store";
import { groupAnnotations, verdict, violationBoxes } from "@/lib/story-view";
import { evaluateStory, STORY_RULE_IDS, summarize } from "@/lib/rules/engine";
import demoFacts from "@/data/demo-facts.json";
import { disclosureLabelText, fixCaption, labelAsFact, textObstacles } from "@/lib/fix";
import { drawDisclosureLabel } from "@/lib/fix-canvas";
import { claimFixes, templateBrand, type ClaimFix } from "@/lib/story-fix";
import { measureContrastByBox } from "@/lib/measure";
import { boxKey, type Zone } from "@/lib/pixel";
import { resizeImage } from "@/lib/resize";
import uiZones from "@/data/ui-zones.json";
import type {
  AnalyzeMeta,
  AnalyzeResponse,
  StoryFacts,
  StoryText,
  Violation,
} from "@/lib/types";
import { cn } from "@/lib/utils";

type Prepared = Awaited<ReturnType<typeof resizeImage>>;

/** A stalled AI Agent call must not leave the spinner running; past this the recorded sample facts are used. */
const ANALYZE_TIMEOUT_MS = 30_000;
const DEMO_SAMPLE = "story-test.png";
/** Recordings made before risky claims existed have no claims/visual_flags. */
type RecordedStoryFacts = Omit<StoryFacts, "claims" | "visual_flags"> &
  Partial<Pick<StoryFacts, "claims" | "visual_flags">>;
const DEMO_FACTS = demoFacts as unknown as Record<
  string,
  RecordedStoryFacts | undefined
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

/** A recorded sample's facts, with empty claim lists for older recordings. */
function recordedSample(name: string): StoryFacts | null {
  const rec = DEMO_FACTS[name];
  if (!rec?.texts) return null;
  return {
    ...rec,
    claims: rec.claims ?? [],
    visual_flags: rec.visual_flags ?? [],
  };
}

/**
 * Demo mode (spec §0): facts recorded from AI Agent for the sample stories (data/demo-facts.json).
 * A fixed sample reuses its parent's facts plus the label CheckAd drew.
 */
function recordedFacts(
  source: string | null,
  label: StoryText | null,
): StoryFacts | null {
  if (!source) return null;
  if (source.startsWith("fixed:")) {
    const parent = recordedSample(source.slice("fixed:".length));
    return parent && label
      ? { ...parent, texts: [label, ...parent.texts] }
      : null;
  }
  return recordedSample(source);
}

/** Problems the "add label" fix can solve (INF_*); risky claims (CLM_*) need an edit by a person. */
function labelFixable(v: Violation) {
  return (
    (v.status === "fail" || v.status === "warn") &&
    getRule(v.ruleId).package === "influencer"
  );
}
const CAPTION_VISIBLE = getRule("INF_006").params.captionVisibleChars as number;
const STORY_ZONES = uiZones.instagram_story as Zone[];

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
  const steps = useAnalysisSteps(STORY_STEPS);
  const [fixing, setFixing] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  /** True while a new upload is being resized; blocks checks so old results never land on it. */
  const [preparing, setPreparing] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  /** Right-hand tab: the findings, or how the story looks with CheckAd's suggestions ("Böyle düzeltilirse"). */
  const [suggestView, setSuggestView] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const router = useRouter();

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
    setSuggestView(false);
    setReportError(null);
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
      // A sample picked from public/demo by hand also gets its recorded facts in demo mode.
      setSource(sample ?? (recordedSample(file.name) ? file.name : null));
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
   * Reads the image with AI Agent. If that fails (network, quota) or /story?demo=1 is open, falls back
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
    const forceDemo = new URLSearchParams(window.location.search).has("demo");
    steps.start(forceDemo ? 500 : 3500);
    try {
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
          const res = await fetch("/api/analyze", {
            method: "POST",
            body,
            signal: AbortSignal.timeout(ANALYZE_TIMEOUT_MS),
          });
          const data = (await res.json()) as AnalyzeResponse;
          if (data.ok)
            read = { facts: data.facts, meta: data.meta, demo: false };
          else apiError = data.error;
        } catch (err) {
          apiError =
            err instanceof DOMException && err.name === "TimeoutError"
              ? `Görsel ${ANALYZE_TIMEOUT_MS / 1000} saniyede okunamadı. Biraz sonra tekrar deneyin.`
              : "Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin.";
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

      // Facts are in; from here on CheckAd's own code decides.
      await steps.advanceTo(steps.total - 1);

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
      await steps.advanceTo(steps.total);
      setContrastByBox(measured);
      setFacts(read.facts);
      setMeta(read.meta);
      setDemo(read.demo);
    } finally {
      steps.stop();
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
        [
          ...textObstacles(facts.texts),
          ...(facts.subjects ?? []),
        ],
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

  /** Freezes the current result (and the "before" one) into a report and opens /report. */
  async function openReport(
    after: Violation[],
    beforeViolations: Violation[] | null,
  ) {
    if (!image) return;
    setReporting(true);
    setReportError(null);
    try {
      const check = async (
        img: Prepared,
        violations: Violation[],
        text: string,
        m: AnalyzeMeta | null,
        read: StoryFacts | null,
      ): Promise<ReportCheck> => ({
        image: await imageToDataUrl(img.url),
        violations,
        texts: read?.texts.map((t) => t.box_2d) ?? [],
        caption: text,
        reading: m
          ? { kind: "live", model: m.model, ms: m.ms }
          : { kind: "demo" },
      });
      const now = new Date();
      const saved = saveReport({
        version: 1,
        id: reportId(now),
        createdAt: now.toISOString(),
        brandName: brandName.trim(),
        handle: handle.trim(),
        after: await check(image, after, caption, meta, facts),
        before:
          before && beforeViolations
            ? await check(
                before.image,
                beforeViolations,
                before.caption,
                before.meta,
                before.facts,
              )
            : null,
      });
      if (!saved) throw new Error("storage");
      // A new tab keeps this check on screen; if the browser blocks it, open the report here.
      if (!window.open("/report", "_blank")) router.push("/report");
    } catch {
      setReportError("Rapor oluşturulamadı. Tekrar deneyin.");
    } finally {
      setReporting(false);
    }
  }

  // Rules run in the browser: editing brand, handle or caption re-evaluates instantly, no new AI Agent call.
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
  const summary = useMemo(
    () => (violations ? summarize(violations) : null),
    [violations],
  );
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
  const labelProblems = !!summary?.sorted.some(labelFixable);
  const canFix = !viewing && !isFixed && labelProblems && !busy;
  const labelText = disclosureLabelText(brandName, handle);

  // "Böyle düzeltilirse": the label for the INF rows, a template sentence for each risky one (lib/story-fix.ts).
  const problems = useMemo(
    () => summary?.sorted.filter((v) => v.status === "fail" || v.status === "warn") ?? [],
    [summary],
  );
  const canSuggest = !viewing && !busy && problems.length > 0;
  const showSuggest = suggestView && canSuggest;
  const fixes = useMemo<ClaimFix[]>(
    () =>
      facts ? claimFixes(problems, facts.texts, templateBrand(brandName, handle)) : [],
    [problems, facts, brandName, handle],
  );
  // Nothing is drawn on the image: its boxes turn green and the tick goes on top.
  const approved = showSuggest;

  const suggestion = (v: Violation): React.ReactNode => {
    if (labelFixable(v)) {
      return (
        <SuggestedText>
          <span className="rounded-full bg-black/75 px-3 py-1 text-[13px] font-bold text-white">
            {labelText ?? "Reklam"}
          </span>
          <span className="text-[13px] text-ink-soft">
            etiketi Instagram arayüzünden uzak, boş bir yere eklenir.
          </span>
        </SuggestedText>
      );
    }
    const mine = fixes.filter((f) => f.ruleIds.includes(v.ruleId));
    if (!mine.length) {
      return (
        <SuggestedText>
          <span className="text-ink">Bu içerik görselden çıkarılır.</span>
        </SuggestedText>
      );
    }
    return mine.map((f) => (
      <SuggestedText key={f.key} before={f.quote}>
        <span className="font-semibold text-ink">
          {f.suggestion ? `“${f.suggestion}”` : "Cümle kaldırılır."}
        </span>
      </SuggestedText>
    ));
  };

  const annotations =
    summary
      ? groupAnnotations(summary.sorted).map((a) =>
          approved && a.tone !== "pass" && a.tone !== "neutral"
            ? { ...a, tone: "pass" as const }
            : a,
        )
      : [];
  const hovered = summary?.sorted.find((v) => v.ruleId === activeId);
  const activeBox = hovered ? violationBoxes(hovered).map(boxKey) : null;
  const collision = summary?.sorted.find(
    (v) => v.ruleId === "INF_005" && v.status === "fail",
  );
  const textBoxes = useMemo(
    () => shown.facts?.texts.map((t) => t.box_2d),
    [shown.facts],
  );
  const collisionZone =
    STORY_ZONES.find((z) => z.name === collision?.measured?.zone) ?? null;

  const precedents = summary
    ? precedentsFor(summary.sorted.flatMap((v) => v.precedentIds))
    : [];
  const captionLength = [...caption].length;

  return (
    <main className="flex flex-col">
      <header className="flex items-end justify-between gap-6 px-8 pt-8 pb-6 max-md:flex-col max-md:items-start max-md:gap-4 max-md:px-4 max-md:pt-5 max-md:pb-4">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-[30px] leading-tight font-bold tracking-[-0.03em] text-ink max-md:text-[26px]">
            Story kontrolü
          </h1>
          <p className="max-w-[62ch] text-ink-soft">
            Görseli ekleyin, reklam verenin adını yazın. Paylaşım Ticari Reklam
            Yönetmeliği m. 23/A’ya göre birkaç saniyede kontrol edilir.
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
          // Phones: one column, the image first (it is also the upload area).
          "max-md:grid-cols-1 max-md:gap-4 max-md:px-4 max-md:[grid-template-areas:'preview''form''results']",
          "grid-cols-[auto_minmax(0,1fr)] [grid-template-areas:'preview_form''preview_results']",
          "min-[1400px]:grid-cols-[300px_auto_minmax(0,1fr)] min-[1400px]:[grid-template-areas:'form_preview_results']",
        )}
      >
        {/* Brief */}
        <section
          aria-labelledby="brief-title"
          className="flex flex-col gap-5 rounded-3xl bg-card p-6 max-md:p-5 shadow-card ring-1 ring-brand-100/70 [grid-area:form]"
        >
          <h2 id="brief-title" className="text-[17px] font-bold text-ink">
            Paylaşım bilgileri
          </h2>

          <div className="grid gap-5 min-[480px]:max-[1399px]:grid-cols-2">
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

          <div className="flex flex-col gap-2.5 border-t border-brand-100 pt-5">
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
            approved={approved}
            activeId={activeBox}
            collisionZone={approved ? null : collisionZone}
            obstacles={textBoxes}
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
          <div className="overflow-hidden rounded-3xl bg-card shadow-card ring-1 ring-brand-100/70">
            {canSuggest && (
              <SuggestTabs suggest={showSuggest} onChange={setSuggestView} />
            )}
            {showSuggest ? (
              <Header
                title="Böyle düzeltilirse yayına hazır"
                tone="pass"
                icon={<Check strokeWidth={2.8} />}
              >
                CheckAd’in önerileriyle {problems.length} bulgunun hepsi
                çözülüyor.
              </Header>
            ) : (
            <ResultsHeader
              loading={loading || fixing}
              fixing={fixing}
              step={steps.current}
              error={error}
              summary={summary}
              sanctions={summary ? failPrecedents(summary.sorted) : []}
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
                isFixed && !viewing && summary && !labelProblems && image
                  ? { url: image.url, name: "story-duzeltilmis.png" }
                  : undefined
              }
              report={
                summary && !viewing && !busy
                  ? {
                      busy: reporting,
                      error: reportError,
                      onOpen: () =>
                        openReport(
                          summary.sorted,
                          beforeSummary?.sorted ?? null,
                        ),
                    }
                  : undefined
              }
            />
            )}
            {summary ? (
              <ViolationList
                // A new reading, switching before/after or the tab replays the row entrance.
                key={`${shown.image?.url}-${shown.facts === before?.facts}-${showSuggest}`}
                violations={summary.sorted}
                activeId={activeId}
                onHover={setActiveId}
                suggestion={showSuggest ? suggestion : undefined}
              />
            ) : (
              <RuleChecklist ruleIds={STORY_RULE_IDS} running={loading} />
            )}
            <p className="border-t border-brand-100 bg-brand-50/50 px-5 py-3 text-[13px] text-ink-soft">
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
      "flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-semibold transition-[background-color,color,box-shadow] duration-300 disabled:cursor-default",
      active ? "bg-card text-ink shadow-card" : "text-ink-soft hover:text-ink",
    );
  return (
    <div
      className="flex rounded-full bg-brand-100 p-1"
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
  step,
  error,
  summary,
  sanctions,
  meta,
  demo,
  viewingBefore,
  onRetry,
  fix,
  download,
  report,
}: {
  loading: boolean;
  fixing: boolean;
  /** Active analysis step (see useAnalysisSteps). */
  step: number;
  error: string | null;
  summary: ReturnType<typeof summarize> | null;
  /** Precedents of the failing rules, for the sanction line. */
  sanctions: Precedent[];
  meta: AnalyzeMeta | null;
  demo: boolean;
  viewingBefore: boolean;
  onRetry?: () => void;
  fix?: { label: string; captionToo: boolean; onFix: () => void };
  download?: { url: string; name: string };
  report?: { busy: boolean; error: string | null; onOpen: () => void };
}) {
  if (loading) {
    return (
      <Header
        title={fixing ? "Etiket ekleniyor…" : "Kontrol ediliyor…"}
        tone="neutral"
        icon={<LoaderCircle className="animate-spin" strokeWidth={2.6} />}
        // Outside the announced region: the steps change every few hundred ms.
        actions={
          fixing ? undefined : (
            <AnalysisSteps steps={STORY_STEPS} current={step} />
          )
        }
      >
        {fixing ? "Görselin üstüne ibare etiketi çiziliyor." : null}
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
        fix || download || report ? (
          <div className="flex flex-col items-start gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              {fix ? (
                <Button onClick={fix.onFix}>
                  <Tag data-icon="inline-start" aria-hidden />
                  Etiketi ekle ve yeniden kontrol et
                </Button>
              ) : download ? (
                <a
                  href={download.url}
                  download={download.name}
                  className={buttonVariants({ variant: "outline" })}
                >
                  <Download data-icon="inline-start" aria-hidden />
                  Düzeltilmiş görseli indir
                </a>
              ) : null}
              {report && (
                <Button
                  variant={fix ? "ghost" : "outline"}
                  onClick={report.onOpen}
                  disabled={report.busy}
                >
                  {report.busy ? (
                    <LoaderCircle
                      data-icon="inline-start"
                      className="animate-spin"
                      aria-hidden
                    />
                  ) : (
                    <FileText data-icon="inline-start" aria-hidden />
                  )}
                  Uyum raporu
                </Button>
              )}
            </div>
            {fix && (
              <p className="text-[13px] text-ink-soft">
                Görselin üstüne “{fix.label}” etiketi eklenir
                {fix.captionToo && ", açıklamanın başına ibare yazılır"};
                ardından görsel yeniden okunur.
              </p>
            )}
            {report?.error && (
              <p role="alert" className="text-[13px] font-semibold text-fail">
                {report.error}
              </p>
            )}
          </div>
        ) : undefined
      }
    >
      {parts.join(" · ")}
      {meta && (
        <> · görsel {seconds.format(meta.ms / 1000)} sn&apos;de okundu</>
      )}
      {demo && (
        <span className="ml-2 inline-flex rounded-full bg-brand-100 px-2 py-0.5 text-xs font-bold text-brand-900">
          Demo modu · kayıtlı sonuç
        </span>
      )}
      <SanctionNote precedents={sanctions} />
    </Header>
  );
}

const headerTone = {
  neutral: { wrap: "", dot: "bg-brand-100 text-brand-700" },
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
        "flex items-start gap-3.5 border-b border-brand-100 px-5 py-5 transition-colors duration-500",
        t.wrap,
      )}
    >
      {icon && (
        <span
          key={title}
          className={cn(
            "grid size-10 shrink-0 animate-pop place-items-center rounded-full [&_svg]:size-5",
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

/** Right-hand tabs: the findings, or the story as it would be with CheckAd's suggestions. */
function SuggestTabs({
  suggest,
  onChange,
}: {
  suggest: boolean;
  onChange: (suggest: boolean) => void;
}) {
  const tab = (active: boolean) =>
    cn(
      "flex flex-1 items-center justify-center gap-2 rounded-full px-4 py-1.5 text-sm font-semibold transition-[background-color,color,box-shadow] duration-300",
      active ? "bg-card text-ink shadow-card" : "text-ink-soft hover:text-ink",
    );
  return (
    <div className="border-b border-brand-100 px-5 pt-4 pb-3">
      <div className="flex rounded-full bg-brand-100 p-1" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={!suggest}
          className={tab(!suggest)}
          onClick={() => onChange(false)}
        >
          Bulgular
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={suggest}
          className={tab(suggest)}
          onClick={() => onChange(true)}
        >
          <Check
            className={cn("size-4", suggest ? "text-pass" : "text-ink-soft")}
            strokeWidth={3}
            aria-hidden
          />
          Böyle düzeltilirse
        </button>
      </div>
    </div>
  );
}

/** One suggested new version: the current text crossed out (if any), then the new one. */
function SuggestedText({
  before,
  children,
}: {
  before?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5 rounded-2xl border border-pass-mark/30 bg-pass-surface/60 px-3.5 py-3">
      {before && (
        <p className="text-[13px] text-ink-soft">
          <span className="line-through decoration-fail/60">“{before}”</span>
        </p>
      )}
      <p className="flex flex-wrap items-center gap-2 leading-relaxed">
        <span className="text-[13px] font-bold text-pass">Böyle yazılırsa:</span>
        {children}
      </p>
    </div>
  );
}
