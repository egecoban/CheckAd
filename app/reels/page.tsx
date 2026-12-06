"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Check, FileText, ListChecks, LoaderCircle, Plus, RotateCcw, Wand2, X } from "lucide-react";
import { AnalysisSteps, REELS_STEPS, useAnalysisSteps } from "@/components/AnalysisSteps";
import { AgentReading } from "@/components/AgentReading";
import { PrecedentCard, SanctionNote } from "@/components/PrecedentCard";
import { VideoTimeline } from "@/components/VideoTimeline";
import { RuleChecklist, ViolationList } from "@/components/ViolationList";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import demoReelsFacts from "@/data/demo-reels-facts.json";
import { reelsSuggestions } from "@/lib/fix";
import { measureContrastInVideo } from "@/lib/measure";
import { failPrecedents, precedentsFor, type Precedent } from "@/lib/precedents";
import { reelsTimeline } from "@/lib/reels-view";
import { reelsFrameTime, reportId } from "@/lib/report";
import { saveReport, videoFrameToDataUrl } from "@/lib/report-store";
import { getRule } from "@/lib/rules/config";
import { evaluateReels, firstVideoDisclosure, REELS_CAPTION_RULE_IDS, REELS_RULE_IDS, summarize } from "@/lib/rules/engine";
import { clock } from "@/lib/rules/video";
import { verdict } from "@/lib/story-view";
import type { AnalyzeMeta, ReelsAnalyzeResponse, ReelsFacts, Violation } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Sample video for "Örnek Reels ile dene" (spec §11); its facts are recorded in data/demo-reels-facts.json. */
const DEMO_SAMPLE = "reels-bad.mp4";
const DEMO_FACTS = demoReelsFacts as unknown as Record<string, ReelsFacts | undefined>;
/** The real AI Agent call each demo record came from (model, time, input tokens). */
const DEMO_READINGS = (demoReelsFacts as unknown as { _readings?: Record<string, AnalyzeMeta | undefined> })._readings ?? {};
const VIDEO_TYPES = new Set(["video/mp4", "video/quicktime", "video/webm"]);
const WINDOW_SEC = getRule("VID_001").params.maxStartSec as number;
/** Clicking a moment starts playback slightly earlier, so the first word of a sentence is not cut. */
const LEAD_IN_SEC = 0.3;
/** A stalled AI Agent call (venue wifi) must not leave the spinner running; past this the recorded sample facts are used. */
const ANALYZE_TIMEOUT_MS = 45_000;

const seconds = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 1 });

type Video = { file: File; url: string };

const CAPTION_VISIBLE = getRule("INF_006").params.captionVisibleChars as number;

export default function ReelsPage() {
  const [video, setVideo] = useState<Video | null>(null);
  /** Sample name ("reels-bad.mp4") or null for the user's own upload. */
  const [source, setSource] = useState<string | null>(null);
  const [brandName, setBrandName] = useState("Lumi Cosmetics");
  const [handle, setHandle] = useState("lumicosmetics");
  const [caption, setCaption] = useState("");
  const [facts, setFacts] = useState<ReelsFacts | null>(null);
  const [meta, setMeta] = useState<AnalyzeMeta | null>(null);
  const [contrastByBox, setContrastByBox] = useState<Record<string, number> | undefined>();
  const [demo, setDemo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const steps = useAnalysisSteps(REELS_STEPS);
  const [demoLoading, setDemoLoading] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement | null>(null);

  // The blob URL of the current video is released when leaving the page.
  const liveUrl = useRef<string | null>(null);
  useEffect(() => {
    liveUrl.current = video?.url ?? null;
  }, [video]);
  useEffect(
    () => () => {
      if (liveUrl.current) URL.revokeObjectURL(liveUrl.current);
    },
    [],
  );

  function clearChecks() {
    setFacts(null);
    setMeta(null);
    setContrastByBox(undefined);
    setDemo(false);
  }

  function loadFile(file: File | undefined, sample: string | null = null) {
    if (!file) return;
    if (!VIDEO_TYPES.has(file.type)) {
      setError("Video açılamadı. MP4, MOV veya WebM bir dosya deneyin.");
      return;
    }
    setError(null);
    if (video) URL.revokeObjectURL(video.url);
    clearChecks();
    setVideo({ file, url: URL.createObjectURL(file) });
    setSource(sample);
  }

  async function loadDemo() {
    setDemoLoading(true);
    setError(null);
    try {
      const res = await fetch(`/demo/${DEMO_SAMPLE}`);
      if (!res.ok) throw new Error(String(res.status));
      const blob = await res.blob();
      loadFile(new File([blob], DEMO_SAMPLE, { type: "video/mp4" }), DEMO_SAMPLE);
    } catch {
      setError("Örnek video yüklenemedi. Sayfayı yenileyip tekrar deneyin ya da kendi videonuzu seçin.");
    } finally {
      setDemoLoading(false);
    }
  }

  function reset() {
    if (video) URL.revokeObjectURL(video.url);
    clearChecks();
    setVideo(null);
    setSource(null);
    setError(null);
  }

  /**
   * Reads the video with AI Agent. If that fails (network, quota) or /reels?demo=1 is open, falls back to
   * the facts recorded for the sample video, and says so on screen.
   */
  async function analyze() {
    if (!video) return;
    setLoading(true);
    setError(null);
    setFacts(null);
    videoRef.current?.pause();
    const forceDemo = new URLSearchParams(window.location.search).has("demo");
    // Live reads take 40–50 s; demo mode answers in under 2 s.
    steps.start(forceDemo ? 550 : 9000);
    try {
      let read: { facts: ReelsFacts; meta: AnalyzeMeta | null; demo: boolean } | null = null;
      let apiError: string | null = null;

      if (!forceDemo) {
        try {
          const body = new FormData();
          body.set("assetType", "reels");
          body.set("file", video.file);
          const res = await fetch("/api/analyze", {
            method: "POST",
            body,
            signal: AbortSignal.timeout(ANALYZE_TIMEOUT_MS),
          });
          const data = (await res.json()) as ReelsAnalyzeResponse;
          if (data.ok) read = { facts: data.facts, meta: data.meta, demo: false };
          else apiError = data.error;
        } catch (err) {
          apiError =
            err instanceof DOMException && err.name === "TimeoutError"
              ? `Video ${ANALYZE_TIMEOUT_MS / 1000} saniyede okunamadı. Biraz sonra tekrar deneyin.`
              : "Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin.";
        }
      }

      if (!read) {
        const recorded = source ? DEMO_FACTS[source] : undefined;
        if (recorded) {
          if (forceDemo) await new Promise((r) => setTimeout(r, 1800));
          read = { facts: recorded, meta: null, demo: true };
        }
      }
      if (!read) {
        setError(apiError ?? "Demo modunda yalnızca örnek Reels videosu kontrol edilebilir.");
        return;
      }

      // Facts are in; from here on CheckAd's own code decides.
      await steps.advanceTo(steps.total - 1);

      // Contrast is measured here, on the video frame at the disclosure's start_s (spec §7, §8).
      let measured: Record<string, number> = {};
      const first = firstVideoDisclosure(read.facts);
      if (first) {
        try {
          measured = await measureContrastInVideo(video.url, first.start_s, [first.box_2d]);
        } catch {
          // INF_004 then reports that contrast could not be measured.
        }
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

  function seek(t: number) {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = Math.max(0, t - LEAD_IN_SEC);
    void v.play().catch(() => undefined);
  }

  // Rules run in the browser: editing brand, handle or caption updates the result instantly, no new AI Agent call.
  const violations = useMemo(
    () => (facts ? evaluateReels({ facts, brandName, handle, caption, contrastByBox }) : null),
    [facts, brandName, handle, caption, contrastByBox],
  );
  const captionLength = [...caption].length;
  const summary = violations ? summarize(violations) : null;
  const timeline = useMemo(
    () => (facts && violations ? reelsTimeline(facts, violations) : { bands: [], markers: [], collisionZone: null }),
    [facts, violations],
  );
  const suggestions = violations ? reelsSuggestions(violations, brandName, handle) : [];
  const precedents = summary ? precedentsFor(summary.sorted.flatMap((v) => v.precedentIds)) : [];
  const busy = loading || demoLoading;

  /** Spec §3 item 3: a printable report. The video cannot go into a PDF, so one frame and the timeline do. */
  async function openReport() {
    if (!video || !facts || !violations) return;
    setReporting(true);
    setReportError(null);
    try {
      const frameTime = reelsFrameTime(timeline.bands, timeline.markers);
      const now = new Date();
      const saved = saveReport({
        version: 1,
        kind: "reels",
        id: reportId(now),
        createdAt: now.toISOString(),
        brandName: brandName.trim(),
        handle: handle.trim(),
        frame: await videoFrameToDataUrl(video.url, frameTime),
        frameTime,
        duration: videoRef.current?.duration || facts.duration_s,
        bands: timeline.bands,
        markers: timeline.markers,
        violations: summarize(violations).sorted,
        reading: meta ? { kind: "live", model: meta.model, ms: meta.ms } : { kind: "demo" },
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

  return (
    <main className="flex flex-col">
      <header className="flex items-end justify-between gap-6 px-8 pt-8 pb-6 max-md:flex-col max-md:items-start max-md:gap-4 max-md:px-4 max-md:pt-5 max-md:pb-4">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-[30px] leading-tight font-bold tracking-[-0.03em] text-ink max-md:text-[26px]">Reels kontrolü</h1>
          <p className="max-w-[62ch] text-ink-soft">
            Videoyu ekleyin, reklam verenin adını yazın. İbarenin ne zaman göründüğü ve söylenen riskli cümleler
            saniyesiyle işaretlenir.
          </p>
        </div>
        {(video || facts) && (
          <Button variant="outline" onClick={reset} disabled={busy}>
            <Plus data-icon="inline-start" aria-hidden />
            Yeni kontrol
          </Button>
        )}
      </header>

      <div
        className={cn(
          "grid items-start gap-6 px-8 pb-12",
          // Phones: one column, the video first (it is also the upload area).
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
              <Input id="brand" value={brandName} onChange={(e) => setBrandName(e.target.value)} autoComplete="off" />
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
              placeholder="Reels’in altında görünecek açıklama metni"
              aria-describedby="caption-help"
            />
            <p id="caption-help" className="flex justify-between gap-3 text-[13px] text-ink-soft">
              <span>Instagram ilk {CAPTION_VISIBLE} karakteri ve 2 satırı gösterir.</span>
              <span className={cn("shrink-0 tabular-nums", captionLength > CAPTION_VISIBLE && "font-semibold text-warn")}>
                {captionLength}/{CAPTION_VISIBLE}
              </span>
            </p>
          </div>

          <div className="flex flex-col gap-2.5 border-t border-brand-100 pt-5">
            <Button size="lg" onClick={analyze} disabled={!video || busy} className="w-full">
              {loading ? (
                <>
                  <LoaderCircle data-icon="inline-start" className="animate-spin" aria-hidden />
                  Kontrol ediliyor…
                </>
              ) : facts ? (
                <>
                  <RotateCcw data-icon="inline-start" aria-hidden />
                  Videoyu yeniden oku
                </>
              ) : (
                "Kontrol et"
              )}
            </Button>
            <p className="text-center text-[13px] text-ink-soft">
              {!video
                ? "Önce Reels videosunu ekleyin."
                : facts
                  ? "Bilgileri değiştirdiğinizde öneriler anında güncellenir."
                  : "Ekrandaki yazılar ve söylenen cümleler okunur, kurallar uygulanır."}
            </p>
          </div>
        </section>

        {/* Preview */}
        <section aria-label="Reels önizlemesi" className="flex flex-col items-center gap-4 [grid-area:preview]">
          <VideoTimeline
            src={video?.url ?? null}
            videoRef={videoRef}
            bands={timeline.bands}
            markers={timeline.markers}
            windowSec={WINDOW_SEC}
            durationHint={facts?.duration_s}
            collisionZone={timeline.collisionZone}
            scanning={loading}
            disabled={busy}
            onFile={(f) => loadFile(f)}
            onDemo={loadDemo}
            onSeek={seek}
          />
        </section>

        {/* Results */}
        <section aria-labelledby="results-title" className="flex min-w-0 flex-col gap-4 [grid-area:results]">
          <div className="overflow-hidden rounded-3xl bg-card shadow-card ring-1 ring-brand-100/70">
            <ResultsHeader
              loading={loading}
              step={steps.current}
              error={error}
              summary={summary}
              sanctions={summary ? failPrecedents(summary.sorted) : []}
              meta={meta}
              demo={demo}
              onRetry={video && facts === null ? analyze : undefined}
              report={summary ? { busy: reporting, error: reportError, onOpen: openReport } : undefined}
            />
            {summary ? (
              <ViolationList
                key={`${video?.url}-${meta?.ms ?? "demo"}`}
                violations={summary.sorted}
                onSelect={(v: Violation) => v.time_s !== undefined && seek(v.time_s)}
              />
            ) : (
              <RuleChecklist
                ruleIds={caption.trim() ? [...REELS_RULE_IDS.slice(0, 3), ...REELS_CAPTION_RULE_IDS, ...REELS_RULE_IDS.slice(3)] : REELS_RULE_IDS}
                running={loading}
              />
            )}
            <p className="border-t border-brand-100 bg-brand-50/50 px-5 py-3 text-[13px] text-ink-soft">
              Yayın öncesi ön kontroldür, hukuki görüş değildir.
            </p>
          </div>

          {summary && suggestions.length > 0 && (
            <article className="rounded-3xl bg-card p-5 shadow-card ring-1 ring-brand-100/70">
              <div className="flex items-start gap-3.5">
                <span className="grid size-10 shrink-0 place-items-center rounded-[13px] bg-brand-600 text-white shadow-[0_8px_18px_-8px_rgb(102_52_220/0.7)]">
                  <Wand2 className="size-5" strokeWidth={2.2} aria-hidden />
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <h3 className="text-[15px] font-bold text-ink">Düzeltme önerileri</h3>
                  <p className="text-[13px] text-ink-soft">Video düzenlenmez; yayından önce şunları yapın.</p>
                </div>
              </div>
              <ol className="mt-3.5 flex flex-col gap-2.5">
                {suggestions.map((s, i) => (
                  <li key={`${s.ruleId}-${i}`} className="flex items-start gap-3 leading-relaxed text-ink">
                    {s.time_s !== undefined ? (
                      <button
                        type="button"
                        onClick={() => seek(s.time_s!)}
                        className="mt-0.5 shrink-0 rounded-full bg-brand-50 px-2.5 py-0.5 text-[13px] font-semibold text-brand-700 tabular-nums transition-colors hover:bg-brand-100"
                        aria-label={`Videoyu ${clock(s.time_s)} anına sar`}
                      >
                        {clock(s.time_s)}
                      </button>
                    ) : (
                      <span className="mt-0.5 shrink-0 rounded-full bg-brand-50 px-2.5 py-0.5 text-[13px] font-semibold text-ink-soft">
                        Ses
                      </span>
                    )}
                    <span>{s.text}</span>
                  </li>
                ))}
              </ol>
            </article>
          )}

          {summary && facts && (
            <AgentReading
              facts={facts}
              reading={meta ?? (demo && source ? (DEMO_READINGS[source] ?? null) : null)}
              demo={demo}
              onSeek={seek}
            />
          )}

          {precedents.map((p) => (
            <PrecedentCard key={p.id} precedent={p} />
          ))}
        </section>
      </div>
    </main>
  );
}

function ResultsHeader({
  loading,
  step,
  error,
  summary,
  sanctions,
  meta,
  demo,
  onRetry,
  report,
}: {
  loading: boolean;
  /** Active analysis step (see useAnalysisSteps). */
  step: number;
  error: string | null;
  summary: ReturnType<typeof summarize> | null;
  /** Precedents of the failing rules, for the sanction line. */
  sanctions: Precedent[];
  meta: AnalyzeMeta | null;
  demo: boolean;
  onRetry?: () => void;
  report?: { busy: boolean; error: string | null; onOpen: () => void };
}) {
  if (loading) {
    return (
      <Header
        title="Kontrol ediliyor…"
        tone="neutral"
        icon={<LoaderCircle className="animate-spin" strokeWidth={2.6} />}
        // Outside the announced region: the steps change every few hundred ms.
        actions={<AnalysisSteps steps={REELS_STEPS} current={step} />}
      >
        {null}
      </Header>
    );
  }
  if (error) {
    return (
      <Header title="Kontrol tamamlanamadı" tone="fail" icon={<X strokeWidth={2.8} />}>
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
      <Header title="Kontrol listesi" tone="neutral" icon={<ListChecks strokeWidth={2.4} />}>
        Video kontrol edildiğinde her madde için sonuç burada görünür.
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
      title={v.title}
      tone={v.tone}
      actions={
        report && (
          <div className="flex flex-col items-start gap-2 pt-1">
            <Button variant="outline" onClick={report.onOpen} disabled={report.busy}>
              {report.busy ? (
                <LoaderCircle data-icon="inline-start" className="animate-spin" aria-hidden />
              ) : (
                <FileText data-icon="inline-start" aria-hidden />
              )}
              Uyum raporu
            </Button>
            {report.error && (
              <p role="alert" className="text-[13px] font-semibold text-fail">
                {report.error}
              </p>
            )}
          </div>
        )
      }
      icon={
        v.tone === "fail" ? (
          <X strokeWidth={2.8} />
        ) : v.tone === "warn" ? (
          <AlertTriangle strokeWidth={2.6} />
        ) : (
          <Check strokeWidth={2.8} />
        )
      }
    >
      {parts.join(" · ")}
      {meta && <> · video {seconds.format(meta.ms / 1000)} sn&apos;de okundu</>}
      {demo && (
        <span className="ml-2 inline-flex rounded-full bg-brand-100 px-2 py-0.5 text-xs font-bold text-brand-900">
          Demo modu · kayıtlı sonuç
        </span>
      )}
      <SanctionNote precedents={sanctions} />
      <span className="mt-1 block text-[13px]">Satıra ya da zaman çizelgesindeki işarete tıklayınca video o saniyeye gider.</span>
    </Header>
  );
}

const headerTone = {
  neutral: { wrap: "", dot: "bg-brand-100 text-brand-700" },
  fail: { wrap: "bg-fail-surface", dot: "bg-fail-mark text-white" },
  warn: { wrap: "bg-warn-surface", dot: "bg-warn-mark text-ink" },
  pass: { wrap: "bg-pass-surface", dot: "bg-pass-mark text-white" },
};

/** Same verdict header as the story page. */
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
  /** Rendered below the announced region. */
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
          className={cn("grid size-10 shrink-0 animate-pop place-items-center rounded-full [&_svg]:size-5", t.dot)}
          aria-hidden
        >
          {icon}
        </span>
      )}
      <div className="flex min-w-0 flex-col gap-1">
        <div aria-live="polite" aria-atomic="true" className="flex flex-col gap-1">
          <h2 id="results-title" className="text-[19px] leading-tight font-bold tracking-[-0.01em] text-ink">
            {title}
          </h2>
          <div className="text-ink-soft">{children}</div>
        </div>
        {actions}
      </div>
    </div>
  );
}
