"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Check,
  ClipboardCopy,
  Download,
  FileCheck2,
  FilePlus2,
  Film,
  Link2,
  LoaderCircle,
  Paperclip,
  Printer,
  RotateCcw,
  Send,
  Upload,
  X,
} from "lucide-react";
import { AnalysisSteps, MiniSteps, stepsFor } from "@/components/AnalysisSteps";
import { AnnotatedImage } from "@/components/AnnotatedImage";
import { GeminiReading } from "@/components/GeminiReading";
import { PrecedentCard } from "@/components/PrecedentCard";
import { STATUS, ViolationList } from "@/components/ViolationList";
import { useDemoMode, useFlip, useResetShortcut, useScrollLock } from "@/components/campaign/hooks";
import { Button, buttonVariants } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { addEvidence, approve, removeEvidence, retry, sendRevision, submitFile } from "@/lib/campaign/actions";
import { campaignInsights, campaignRisk, evidenceRule, influencerFeedback, isProblem, withEvidence, type Insight, type Risk } from "@/lib/campaign/board";
import { influencerLink } from "@/lib/campaign/demo";
import {
  columnOf,
  columnOrder,
  COLUMNS,
  currentViolations,
  latestPerThread,
  threadVersions,
  type BoardColumn,
  type Campaign,
  type Submission,
} from "@/lib/campaign/model";
import { startProcessor } from "@/lib/campaign/processor";
import { resetDemo, useBlobUrl, useCampaignStore } from "@/lib/campaign/store";
import { failPrecedents } from "@/lib/precedents";
import { getRule } from "@/lib/rules/config";
import { summarize } from "@/lib/rules/engine";
import { groupAnnotations } from "@/lib/story-view";
import type { Violation } from "@/lib/types";
import { cn } from "@/lib/utils";

const seconds = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 1 });
const clock = (iso: string) => new Date(iso).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
const at = (h: string) => `@${h}`;
let toastId = 0;

/** A submission with what the board shows for it (evidence applied: a backed claim is a pass). */
type Row = { sub: Submission; column: BoardColumn; violations: Violation[]; sorted: Violation[] };

export default function CampaignBoardPage() {
  const { id } = useParams<{ id: string }>();
  const store = useCampaignStore();
  const demo = useDemoMode();
  const campaign = store.campaigns.find((c) => c.id === id);
  const [openThread, setOpenThread] = useState<string | null>(null);
  const [toast, setToast] = useState<{ key: number; title: string; text: string } | null>(null);
  const [printedAt, setPrintedAt] = useState("");
  const [pickFor, setPickFor] = useState("");
  const [copied, setCopied] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const boardRef = useRef<HTMLElement>(null);

  // The agent runs on this page only; Web Locks keep it to one window.
  useEffect(() => startProcessor(id), [id]);
  useResetShortcut(demo);

  const all = useMemo(() => store.submissions.filter((s) => s.campaignId === id), [store.submissions, id]);
  const evidence = useMemo(() => campaign?.evidence ?? {}, [campaign]);
  const rows: Row[] = useMemo(
    () =>
      latestPerThread(all).map((sub) => {
        const violations = withEvidence(currentViolations(sub), evidence);
        return { sub, column: columnOf(sub.status)!, violations, sorted: summarize(violations).sorted };
      }),
    [all, evidence],
  );
  const signature = rows.map((r) => `${r.sub.id}:${r.column}:${r.sub.step ?? ""}:${r.sub.revision ? 1 : 0}`).join("|");
  useFlip(boardRef, signature);

  if (!store.loaded) {
    return (
      <main className="grid min-h-[60vh] place-items-center text-ink-soft">
        <LoaderCircle className="size-6 animate-spin" aria-label="Yükleniyor" />
      </main>
    );
  }
  if (!campaign) {
    return (
      <main className="flex flex-col items-start gap-4 px-8 py-10">
        <h1 className="text-[26px] font-bold text-ink">Kampanya bulunamadı</h1>
        <Link href="/campaigns" className={buttonVariants({ variant: "outline" })}>
          <ArrowLeft data-icon="inline-start" aria-hidden />
          Kampanyalar
        </Link>
      </main>
    );
  }

  const finished = rows.filter((r) => r.sub.result);
  const busy = rows.some((r) => r.sub.status === "analyzing" || r.sub.status === "queued");
  const evidenceRules = [
    ...new Set([
      ...finished.flatMap((r) => r.sub.result!.violations.filter((v) => isProblem(v) && evidenceRule(v.ruleId)).map((v) => v.ruleId)),
      ...Object.keys(evidence),
    ]),
  ];
  const selected = pickFor || campaign.influencers[0] || "";
  const open = openThread ? (rows.find((r) => r.sub.threadId === openThread) ?? null) : null;

  function notify(title: string, text: string) {
    setToast({ key: ++toastId, title, text });
  }

  async function printAudit() {
    flushSync(() => setPrintedAt(new Date().toLocaleString("tr-TR", { dateStyle: "long", timeStyle: "short" })));
    const imgs = [...document.querySelectorAll<HTMLImageElement>("[data-audit] img")];
    await Promise.all(imgs.map((img) => img.decode().catch(() => undefined)));
    window.print();
  }

  async function copyLink() {
    if (!selected) return;
    await navigator.clipboard.writeText(influencerLink(window.location.origin, selected, campaign!.id, demo));
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  return (
    <main className="flex flex-col">
      <input
        ref={fileInput}
        type="file"
        multiple
        accept="image/png,image/jpeg,image/webp,video/mp4,video/quicktime,video/webm"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          for (const f of e.target.files ?? []) void submitFile(campaign.id, selected, f);
          e.target.value = "";
        }}
      />

      <div className="print:hidden">
        <header className="flex flex-wrap items-end justify-between gap-4 px-8 pt-7 pb-5 max-md:px-4 max-md:pt-5 max-md:pb-4">
          <div className="flex min-w-0 flex-col gap-1.5">
            <Link href={demo ? "/campaigns?demo=1" : "/campaigns"} className="flex items-center gap-1.5 text-[13px] font-semibold text-brand-600 hover:text-brand-800">
              <ArrowLeft className="size-3.5" aria-hidden />
              Kampanyalar
            </Link>
            <h1 className="text-[30px] leading-tight font-bold tracking-[-0.03em] text-ink max-md:text-[26px]">{campaign.name}</h1>
            <p className="text-ink-soft">
              {campaign.advertiser} · {at(campaign.handle)} · {campaign.influencers.length} influencer
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {demo && (
              <Button variant="ghost" onClick={() => void resetDemo()} className="text-brand-700" title="Kısayol: Shift+R">
                <RotateCcw data-icon="inline-start" aria-hidden />
                Demo’yu sıfırla
              </Button>
            )}
            <Button variant="outline" onClick={() => void printAudit()} disabled={busy || !finished.length}>
              <Printer data-icon="inline-start" aria-hidden />
              Denetim dosyası
            </Button>
          </div>
        </header>

        <div className="@container flex flex-col gap-5 px-8 pb-12 max-md:gap-4 max-md:px-4">
          <section
            aria-label="Influencer'lar"
            className="flex flex-wrap items-center gap-2 rounded-3xl bg-card px-5 py-3.5 shadow-card ring-1 ring-brand-100/70"
          >
            <Label htmlFor="influencer-pick" className="mr-1">
              Influencer
            </Label>
            <select
              id="influencer-pick"
              value={selected}
              onChange={(e) => setPickFor(e.target.value)}
              className="h-9 rounded-full border border-brand-100 bg-background px-3 text-[14px] font-semibold text-ink"
            >
              {campaign.influencers.map((h) => (
                <option key={h} value={h}>
                  {at(h)}
                </option>
              ))}
            </select>
            <Button size="sm" variant="outline" onClick={() => void copyLink()} disabled={!selected}>
              {copied ? <Check data-icon="inline-start" aria-hidden /> : <Link2 data-icon="inline-start" aria-hidden />}
              {copied ? "Kopyalandı" : "Influencer linkini kopyala"}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => fileInput.current?.click()} disabled={!selected} className="text-brand-700">
              <Upload data-icon="inline-start" aria-hidden />
              Onun adına içerik ekle
            </Button>
          </section>

          <EvidencePanel
            rules={evidenceRules}
            evidence={evidence}
            onAdd={(ruleId, file) => file && void addEvidence(campaign.id, ruleId, file.name)}
            onRemove={(ruleId) => void removeEvidence(campaign.id, ruleId)}
          />

          <section ref={boardRef} aria-label="Kampanya panosu" className="grid items-start gap-4 @[34rem]:grid-cols-2 @[60rem]:grid-cols-4">
            {COLUMNS.map((col) => {
              const cards = rows.filter((r) => r.column === col.id).sort((a, b) => columnOrder(a.sub, b.sub));
              return (
                <div key={col.id} className={cn("flex min-w-0 flex-col gap-3 rounded-3xl p-3", COLUMN_LOOK[col.id])}>
                  <div className="flex flex-col gap-0.5 px-1.5 pt-1">
                    <div className="flex items-center gap-2">
                      <span className={cn("size-2.5 shrink-0 rounded-full", COLUMN_DOT[col.id])} aria-hidden />
                      <h2 className="truncate text-[15px] font-bold text-ink">{col.title}</h2>
                      <span className="ml-auto rounded-full bg-card px-2 py-0.5 text-xs font-bold text-ink-soft tabular-nums">{cards.length}</span>
                    </div>
                    <span className="truncate pl-[18px] text-[12px] text-ink-soft">{col.hint}</span>
                  </div>
                  {cards.map((r) => (
                    <Card
                      key={r.sub.id}
                      row={r}
                      onOpen={() => setOpenThread(r.sub.threadId)}
                      onApprove={() => void approve(r.sub.id)}
                      onRetry={() => void retry(r.sub.id)}
                    />
                  ))}
                  {cards.length === 0 && (
                    <p className="rounded-2xl border-2 border-dashed border-brand-100 px-3 py-6 text-center text-[13px] text-ink-soft">
                      {col.id === "review" && !rows.length ? "Influencer’lar içerik gönderdikçe burada görünür" : "Boş"}
                    </p>
                  )}
                </div>
              );
            })}
          </section>
        </div>
      </div>

      {open && (
        <ItemDrawer
          key={open.sub.threadId}
          campaign={campaign}
          versions={threadVersions(all, open.sub.threadId)}
          evidence={evidence}
          onClose={() => setOpenThread(null)}
          onApprove={(sid) => void approve(sid)}
          onSend={(sid, text) => {
            void sendRevision(sid, text).then(() => notify("Mesaj gönderildi", `${at(open.sub.influencer)} revize isteğini aldı.`));
          }}
        />
      )}

      {toast && <Toast key={toast.key} title={toast.title} text={toast.text} onClose={() => setToast(null)} />}

      <AuditSheet campaign={campaign} rows={finished} evidence={evidence} created={printedAt} />
    </main>
  );
}

const COLUMN_LOOK: Record<BoardColumn, string> = {
  review: "bg-brand-50/70 ring-1 ring-brand-100/70",
  fixed: "bg-[#f1ecff] ring-1 ring-brand-200/70",
  influencer: "bg-warn-surface/70 ring-1 ring-warn-mark/20",
  ready: "bg-pass-surface/80 ring-1 ring-pass-mark/20",
};
const COLUMN_DOT: Record<BoardColumn, string> = {
  review: "bg-brand-400",
  fixed: "bg-brand-600",
  influencer: "bg-warn-mark",
  ready: "bg-pass-mark",
};

function EvidencePanel({
  rules,
  evidence,
  onAdd,
  onRemove,
}: {
  rules: string[];
  evidence: Record<string, string>;
  onAdd: (ruleId: string, file: File | undefined) => void;
  onRemove: (ruleId: string) => void;
}) {
  return (
    <section
      aria-label="Kanıt dosyaları"
      className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-3xl bg-card px-5 py-4 shadow-card ring-1 ring-brand-100/70"
    >
      <div className="flex min-w-0 flex-[1_1_280px] flex-col gap-0.5">
        <h2 className="flex items-center gap-2 text-[15px] font-bold text-ink">
          <FileCheck2 className="size-4 text-brand-600" aria-hidden />
          Kanıt dosyaları
        </h2>
        <p className="text-[13px] text-ink-soft">Yasak olan iddia değil, kanıtsız iddiadır. Test raporu ya da uzman yazısı ekleyin.</p>
      </div>
      {rules.length === 0 ? (
        <p className="text-[13px] text-ink-soft">Kanıtla desteklenebilecek bir iddia bulunursa burada görünür.</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {rules.map((id) => {
            const file = evidence[id];
            return (
              <li
                key={id}
                className={cn(
                  "flex h-10 max-w-full items-center gap-2 rounded-full pr-1 pl-3.5 text-[13px] font-semibold transition-colors duration-300",
                  file ? "bg-pass-surface text-ink" : "bg-brand-50 text-ink",
                )}
              >
                {file ? <Paperclip className="size-3.5 shrink-0 text-pass" aria-hidden /> : null}
                <span className="shrink-0">{getRule(id).short}</span>
                {file && <span className="max-w-[160px] truncate font-normal text-ink-soft">{file}</span>}
                {file ? (
                  <Button size="icon" variant="ghost" className="size-8 rounded-full" onClick={() => onRemove(id)} aria-label={`${file} kanıtını kaldır`}>
                    <X className="size-4" aria-hidden />
                  </Button>
                ) : (
                  <label className={cn(buttonVariants({ size: "sm", variant: "outline" }), "h-8 cursor-pointer rounded-full")}>
                    <FilePlus2 data-icon="inline-start" aria-hidden />
                    Kanıt ekle
                    <input type="file" className="sr-only" onChange={(e) => onAdd(id, e.target.files?.[0])} />
                  </label>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Thumb({ sub, original, className }: { sub: Submission; original?: boolean; className?: string }) {
  const src = useBlobUrl(original ? sub.blobKey : (sub.fixedBlobKey ?? sub.blobKey));
  if (!src) return <span className={cn("block bg-brand-100", className)} />;
  return sub.assetType === "reels" ? (
    <video src={`${src}#t=1`} muted playsInline preload="metadata" className={cn("object-cover", className)} />
  ) : (
    // eslint-disable-next-line @next/next/no-img-element -- blob URL of the uploaded or fixed story
    <img src={src} alt="" className={cn("object-cover", className)} />
  );
}

function VersionBadge({ version }: { version: number }) {
  if (version < 2) return null;
  return <span className="shrink-0 rounded-full bg-brand-600 px-1.5 py-px text-[11px] font-bold text-white">v{version}</span>;
}

function Card({ row, onOpen, onApprove, onRetry }: { row: Row; onOpen: () => void; onApprove: () => void; onRetry: () => void }) {
  const { sub, sorted, column } = row;
  const processing = sub.status === "queued" || sub.status === "analyzing";
  const problems = sorted.filter(isProblem);
  const waiting = sub.status === "needs_revision" && !!sub.revision;
  return (
    <article
      data-flip={sub.id}
      className={cn(
        "group relative flex flex-col gap-3 rounded-2xl bg-card p-3 shadow-card ring-1 ring-brand-100/70 transition-[opacity,box-shadow] duration-300 hover:shadow-lift",
        sub.status === "failed" && "ring-fail-mark/40",
        waiting && "opacity-60 hover:opacity-100",
      )}
    >
      <button type="button" onClick={onOpen} className="flex items-start gap-3 text-left" aria-label={`${at(sub.influencer)} · ${sub.fileName} ayrıntıları`}>
        <div className="relative h-[92px] w-[52px] shrink-0 overflow-hidden rounded-lg bg-brand-100">
          <Thumb sub={sub} className="size-full" />
          {processing && <span className="absolute inset-0 bg-[#1d1238]/35" aria-hidden />}
          {sub.assetType === "reels" && (
            <span className="absolute bottom-1 left-1 grid size-4 place-items-center rounded bg-black/60 text-white">
              <Film className="size-3" aria-hidden />
            </span>
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <p className="flex items-center gap-1.5 text-[14px] font-bold text-ink">
            <span className="truncate">{at(sub.influencer)}</span>
            <VersionBadge version={sub.version} />
          </p>
          <p className="truncate text-[12px] text-ink-soft">
            {sub.assetType === "reels" ? "Reels" : "Story"} · {sub.fileName}
          </p>
          {sub.status === "queued" ? (
            <p className="flex items-center gap-1.5 text-[12px] font-semibold text-ink-soft">
              <span className="size-1.5 rounded-full bg-brand-300" aria-hidden />
              Sırada
            </p>
          ) : sub.status === "analyzing" ? (
            <MiniSteps steps={stepsFor(sub.assetType, sub.step)} current={sub.step ?? 0} />
          ) : sub.status === "failed" ? (
            <p className="text-[12px] font-semibold text-fail">{sub.error ?? "Okunamadı"}</p>
          ) : problems.length ? (
            <ul className="flex flex-wrap gap-1">
              {problems.slice(0, 3).map((v) => (
                <li key={v.ruleId} className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold", STATUS[v.status].badge)}>
                  {getRule(v.ruleId).short}
                </li>
              ))}
              {problems.length > 3 && <li className="px-1 text-[11px] font-bold text-ink-soft">+{problems.length - 3}</li>}
            </ul>
          ) : null}
          {!processing && sub.status !== "failed" && (column === "fixed" || column === "ready") && (
            <p className="flex items-center gap-1 text-[12px] font-semibold text-pass">
              <Check className="size-3.5" strokeWidth={3} aria-hidden />
              {sub.status === "approved"
                ? "Ajan düzeltti · onaylandı"
                : sub.status === "agent_fixed"
                  ? sub.result?.fixed?.verified
                    ? "Etiket eklendi, doğrulandı"
                    : "Etiket eklendi, doğrulanmadı"
                  : problems.length
                    ? "İhlal yok · notlara bakın"
                    : "Bütün kurallar uygun"}
            </p>
          )}
          {sub.result?.demo && !processing && <p className="text-[11px] text-ink-soft">Demo · kayıtlı okuma</p>}
        </div>
      </button>
      {sub.status === "agent_fixed" && (
        <Button size="sm" onClick={onApprove} className="w-full">
          <Check data-icon="inline-start" aria-hidden />
          Onayla
        </Button>
      )}
      {sub.status === "failed" && (
        <Button size="sm" variant="outline" onClick={onRetry} className="w-full">
          <RotateCcw data-icon="inline-start" aria-hidden />
          Tekrar dene
        </Button>
      )}
      {sub.status === "needs_revision" &&
        (sub.revision ? (
          <p className="flex items-center justify-center gap-1.5 rounded-full bg-card py-1.5 text-[12px] font-semibold text-ink-soft ring-1 ring-brand-100">
            <LoaderCircle className="size-3.5 animate-spin [animation-duration:2.4s]" aria-hidden />
            Revize bekleniyor · {clock(sub.revision.sentAt)}
          </p>
        ) : (
          <Button size="sm" variant="outline" onClick={onOpen} className="w-full">
            <Send data-icon="inline-start" aria-hidden />
            Revize mesajı gönder
          </Button>
        ))}
    </article>
  );
}

function ItemDrawer({
  campaign,
  versions,
  evidence,
  onClose,
  onApprove,
  onSend,
}: {
  campaign: Campaign;
  versions: Submission[];
  evidence: Record<string, string>;
  onClose: () => void;
  onApprove: (id: string) => void;
  onSend: (id: string, text: string) => void;
}) {
  const latest = versions[versions.length - 1];
  const [pick, setPick] = useState<string | null>(null);
  const sub = versions.find((v) => v.id === pick) ?? latest;
  const isLatest = sub.id === latest.id;
  const [showBefore, setShowBefore] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  useScrollLock();

  const hasFix = !!sub.result?.fixed && !!sub.fixedBlobKey;
  const before = showBefore && hasFix;
  const violations = withEvidence(before ? (sub.result?.violations ?? []) : currentViolations(sub), evidence);
  const sorted = summarize(violations).sorted;
  const annotations = groupAnnotations(sorted);
  const precedents = failPrecedents(sorted);
  const suggested = sub.result ? influencerFeedback({ influencer: at(sub.influencer), kind: sub.assetType, violations }, campaign.advertiser, campaign.handle) : "";
  const [draft, setDraft] = useState<string | null>(null);
  const message = draft ?? sub.revision?.text ?? suggested;
  const [copied, setCopied] = useState(false);
  const src = useBlobUrl(before || !hasFix ? sub.blobKey : sub.fixedBlobKey);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function seek(t: number) {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = Math.max(0, t - 0.3);
    void v.play().catch(() => undefined);
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end print:hidden" role="dialog" aria-modal="true" aria-label={`${at(sub.influencer)} ayrıntıları`}>
      <button type="button" className="absolute inset-0 bg-[#1d1238]/35 backdrop-blur-[2px]" onClick={onClose} aria-label="Kapat" />
      <div className="relative h-full w-full max-w-[780px] animate-drawer-in overflow-y-auto overscroll-contain bg-background shadow-raised">
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-brand-100 bg-background/90 px-5 py-4 backdrop-blur">
          <div className="min-w-0">
            <p className="truncate text-[17px] font-bold text-ink">{at(sub.influencer)}</p>
            <p className="truncate text-[13px] text-ink-soft">
              {sub.assetType === "reels" ? "Reels" : "Story"} · {sub.fileName}
            </p>
          </div>
          {versions.length > 1 && (
            <div className="ml-auto flex rounded-full bg-brand-100 p-1 text-[13px]" role="tablist" aria-label="Versiyonlar">
              {versions.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  role="tab"
                  aria-selected={v.id === sub.id}
                  onClick={() => {
                    setPick(v.id);
                    setShowBefore(false);
                    setDraft(null);
                  }}
                  className={cn("rounded-full px-3 py-1 font-bold transition-colors", v.id === sub.id ? "bg-card text-ink shadow-card" : "text-ink-soft")}
                >
                  v{v.version}
                </button>
              ))}
            </div>
          )}
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Kapat">
            <X aria-hidden />
          </Button>
        </div>

        <div className="grid gap-5 p-5 md:grid-cols-[240px_minmax(0,1fr)]">
          <div className="flex flex-col items-center gap-3">
            {!src ? (
              <span className="aspect-[9/16] w-full max-w-[240px] rounded-2xl bg-brand-100" />
            ) : sub.assetType === "reels" ? (
              <video ref={videoRef} src={src} controls playsInline className="w-full max-w-[240px] rounded-2xl bg-black" />
            ) : (
              <AnnotatedImage src={src} alt={sub.fileName} annotations={annotations} className="w-full max-w-[240px]" imgClassName="w-full rounded-2xl" />
            )}
            {hasFix && (
              <div className="flex rounded-full bg-brand-100 p-1 text-[13px]" role="group" aria-label="Önce ve sonra">
                {(
                  [
                    ["Önce", true],
                    ["Ajanın düzeltmesi", false],
                  ] as const
                ).map(([label, b]) => (
                  <button
                    key={label}
                    type="button"
                    aria-pressed={showBefore === b}
                    onClick={() => setShowBefore(b)}
                    className={cn("rounded-full px-3 py-1 font-semibold transition-colors", showBefore === b ? "bg-card text-ink shadow-card" : "text-ink-soft")}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            {hasFix && !before && src && (
              <a href={src} download={`duzeltilmis-${sub.fileName.replace(/\.\w+$/, "")}.png`} className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
                <Download data-icon="inline-start" aria-hidden />
                Düzeltilmiş görseli indir
              </a>
            )}
          </div>

          <div className="flex min-w-0 flex-col gap-4">
            {(sub.status === "queued" || sub.status === "analyzing") && (
              <div className="rounded-2xl bg-card p-4 shadow-card ring-1 ring-brand-100/70">
                {sub.status === "queued" ? (
                  <p className="text-[14px] text-ink-soft">Sırada: ajan boşalınca okumaya başlayacak.</p>
                ) : (
                  <AnalysisSteps steps={stepsFor(sub.assetType, sub.step)} current={sub.step ?? 0} />
                )}
              </div>
            )}

            {sub.status === "superseded" && (
              <p className="rounded-2xl bg-brand-50 p-4 text-[14px] text-ink">Bu versiyonun yerine revize gönderildi (v{sub.version + 1}).</p>
            )}

            {sub.status === "agent_fixed" && isLatest && (
              <div className="flex flex-col gap-2 rounded-2xl bg-[#f1ecff] p-4">
                <p className="text-[14px] text-ink">
                  Ajan reklam ibaresini ekledi ve görseli yeniden okutup kurallardan tekrar geçirdi. Yayına almak için onaylayın.
                </p>
                <Button onClick={() => onApprove(sub.id)} className="self-start">
                  <Check data-icon="inline-start" aria-hidden />
                  Onayla
                </Button>
              </div>
            )}

            {(sub.status === "ready" || sub.status === "approved") && (
              <p className="flex items-center gap-2 rounded-2xl bg-pass-surface p-4 text-[14px] font-semibold text-ink">
                <Check className="size-4 text-pass" strokeWidth={3} aria-hidden />
                {sub.status === "approved" ? "Ajanın düzeltmesi onaylandı; influencer bu versiyonu paylaşabilir." : "Yayına hazır; influencer bu versiyonu paylaşabilir."}
              </p>
            )}

            {sub.status === "needs_revision" && isLatest && suggested && (
              <div className="flex flex-col gap-3 rounded-2xl bg-warn-surface/70 p-4">
                <Label htmlFor="revision-message" className="text-[14px] font-bold text-ink">
                  Influencer’a gidecek mesaj
                </Label>
                <textarea
                  id="revision-message"
                  value={message}
                  onChange={(e) => setDraft(e.target.value)}
                  rows={8}
                  className="max-h-[50vh] min-h-40 w-full resize-y [field-sizing:content] rounded-xl border border-warn-mark/25 bg-card p-3 text-[14px] leading-relaxed text-ink focus-visible:ring-2 focus-visible:ring-brand-400 focus-visible:outline-none"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    onClick={() => {
                      onSend(sub.id, message);
                      setDraft(null);
                    }}
                    disabled={!message.trim()}
                  >
                    <Send data-icon="inline-start" aria-hidden />
                    {sub.revision ? "Tekrar gönder" : "Gönder"}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      void navigator.clipboard.writeText(message).then(() => {
                        setCopied(true);
                        setTimeout(() => setCopied(false), 1600);
                      });
                    }}
                  >
                    {copied ? <Check data-icon="inline-start" aria-hidden /> : <ClipboardCopy data-icon="inline-start" aria-hidden />}
                    {copied ? "Kopyalandı" : "Kopyala"}
                  </Button>
                  {sub.revision && (
                    <span className="flex items-center gap-1 text-[13px] font-semibold text-pass">
                      <Check className="size-3.5" strokeWidth={3} aria-hidden />
                      {clock(sub.revision.sentAt)}’de gönderildi · revize bekleniyor
                    </span>
                  )}
                </div>
              </div>
            )}

            {sub.status === "failed" && <p className="rounded-2xl bg-fail-surface p-4 text-[14px] text-ink">Okunamadı: {sub.error}</p>}
          </div>
        </div>

        {sub.assetType === "reels" && sub.result?.reels && (
          <div className="mx-5 mb-5">
            <GeminiReading facts={sub.result.reels} reading={sub.result.meta ?? null} demo={sub.result.demo} onSeek={seek} />
          </div>
        )}

        {sub.result && (
          <div className="mx-5 mb-5 overflow-hidden rounded-3xl bg-card shadow-card ring-1 ring-brand-100/70">
            <ViolationList violations={sorted} />
          </div>
        )}

        {precedents.length > 0 && (
          <div className="mx-5 mb-8 flex flex-col gap-3">
            {precedents.map((p) => (
              <PrecedentCard key={p.id} precedent={p} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function Toast({ title, text, onClose }: { title: string; text: string; onClose: () => void }) {
  // Store updates re-render the page every few hundred ms: the timer must not restart with each new onClose.
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const t = setTimeout(() => close.current(), 3200);
    return () => clearTimeout(t);
  }, []);
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-5 right-5 z-[70] flex w-[min(360px,calc(100vw-2.5rem))] animate-drawer-in items-start gap-3 rounded-2xl bg-[#1d1238] p-4 text-white shadow-raised print:hidden max-md:top-auto max-md:right-5 max-md:bottom-5"
    >
      <span className="grid size-8 shrink-0 animate-pop place-items-center rounded-full bg-pass-mark">
        <Check className="size-4.5" strokeWidth={3} aria-hidden />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[15px] font-bold">{title}</span>
        <span className="text-[13px] text-white/75">{text}</span>
      </span>
      <button type="button" onClick={onClose} className="-m-1 grid size-7 place-items-center rounded-full text-white/60 hover:bg-white/10 hover:text-white" aria-label="Bildirimi kapat">
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}

const STATUS_TEXT: Record<Submission["status"], string> = {
  queued: "Sırada",
  analyzing: "İnceleniyor",
  agent_fixed: "Ajan düzeltti, onay bekliyor",
  needs_revision: "Influencer'a geri",
  ready: "Yayına hazır",
  approved: "Ajan düzeltti, onaylandı",
  superseded: "Yerine revize gönderildi",
  failed: "Okunamadı",
};

/** Print-only campaign audit record: every item's first reading, the agent's change, approvals, file fingerprints. */
function AuditSheet({ campaign, rows, evidence, created }: { campaign: Campaign; rows: Row[]; evidence: Record<string, string>; created: string }) {
  const risk: Risk = campaignRisk(rows.map((r) => r.violations));
  const insights: Insight[] = campaignInsights(
    rows.map((r) => ({ name: r.sub.id, influencer: at(r.sub.influencer), violations: withEvidence(r.sub.result!.violations, evidence) })),
    campaign.advertiser,
  );
  return (
    <article data-audit className="hidden flex-col gap-6 text-ink print:flex">
      <header className="flex items-start justify-between gap-6 border-b border-brand-100 pb-4">
        <div>
          <p className="text-[12px] font-semibold tracking-[0.06em] text-brand-600 uppercase">Kampanya denetim dosyası</p>
          <h1 className="text-[26px] leading-tight font-bold">{campaign.name}</h1>
          <p className="text-ink-soft">
            {campaign.advertiser} · {at(campaign.handle)}
            {created && ` · ${created}`}
          </p>
        </div>
        <p className="text-right text-[13px]">
          <b>Risk: {risk.label}</b> ({risk.score}/100)
          <br />
          {risk.clean}/{risk.total} içerik sorunsuz · {risk.fails} ihlal · {risk.warns} riskli nokta
        </p>
      </header>

      {insights.length > 0 && (
        <section className="flex flex-col gap-1.5 break-inside-avoid">
          <h2 className="text-[16px] font-bold">Kampanya içgörüleri</h2>
          <ul className="list-disc pl-5 text-[13px]">
            {insights.map((i) => (
              <li key={i.id}>{i.text}</li>
            ))}
          </ul>
        </section>
      )}

      {Object.keys(evidence).length > 0 && (
        <section className="flex flex-col gap-1.5 break-inside-avoid">
          <h2 className="text-[16px] font-bold">Kanıt dosyaları</h2>
          <ul className="list-disc pl-5 text-[13px]">
            {Object.entries(evidence).map(([id, file]) => (
              <li key={id}>
                {getRule(id).title}: {file}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="text-[16px] font-bold">İçerik içerik kayıt</h2>
        {rows.map(({ sub, sorted }) => {
          const r = sub.result!;
          const first = withEvidence(r.violations, evidence).filter(isProblem);
          const now = sorted.filter(isProblem);
          return (
            <div key={sub.id} className="flex gap-4 rounded-xl border border-brand-100 p-3 break-inside-avoid">
              <div className="flex shrink-0 gap-2">
                <AuditThumb src={r.thumb} kind={sub.assetType} />
                {sub.fixedBlobKey && r.fixed && <AuditThumb src={r.fixed.thumb} kind="story" />}
              </div>
              <div className="flex min-w-0 flex-col gap-1 text-[12px]">
                <p className="text-[14px] font-bold">
                  {at(sub.influencer)} · {sub.assetType === "reels" ? "Reels" : "Story"} · {sub.fileName}
                  {sub.version > 1 && ` · v${sub.version}`}
                </p>
                <p>
                  <b>Durum:</b> {STATUS_TEXT[sub.status]}
                  {sub.events
                    .filter((e) => e.type === "APPROVE")
                    .map((e) => ` · marka onayı ${new Date(e.at).toLocaleString("tr-TR")}`)}
                </p>
                <p>
                  <b>İlk okumada:</b> {first.length ? first.map((v) => `${v.title} (${v.status === "fail" ? "ihlal" : "riskli"})`).join("; ") : "sorun yok"}
                </p>
                {r.reels && (
                  <p>
                    <b>Gemini okuması:</b> {seconds.format(r.reels.duration_s)} sn video, {Math.max(1, Math.ceil(r.reels.duration_s * (r.meta?.fps ?? 1)))} kare
                    izlendi; ses dinlendi, {r.reels.transcript?.length ?? 0} cümle döküldü
                    {r.meta?.tokens && ` (${r.meta.tokens.video + r.meta.tokens.audio} görüntü + ses token'ı)`}.
                  </p>
                )}
                {sub.revision && (
                  <p>
                    <b>Influencer’a revize mesajı:</b> {new Date(sub.revision.sentAt).toLocaleString("tr-TR")} gönderildi
                  </p>
                )}
                {sub.fixedBlobKey && r.fixed && (
                  <p>
                    <b>Ajanın değişikliği:</b> reklam ibaresi etiketi eklendi
                    {r.fixed.verified ? ", görsel yeniden okunup kurallardan geçirildi." : "; Gemini yeniden okuyamadığı için doğrulanmadı."}
                  </p>
                )}
                <p>
                  <b>Şu an açık:</b> {now.length ? now.map((v) => v.title).join("; ") : "yok"}
                </p>
                <p className="font-mono break-all text-ink-soft">
                  SHA-256 {r.hash ?? "–"}
                  {sub.fixedBlobKey && r.fixed?.hash && ` → ${r.fixed.hash}`}
                </p>
              </div>
            </div>
          );
        })}
      </section>

      <footer className="border-t border-brand-100 pt-3 text-[11px] text-ink-soft">
        Görseldeki yazılar Google Gemini ile okunur; her madde CheckAd’in kural motoru tarafından yazılı kurallara göre değerlendirilir.
        Yayın öncesi ön kontroldür, hukuki görüş değildir.
      </footer>
    </article>
  );
}

function AuditThumb({ src, kind }: { src?: string; kind: "story" | "reels" }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element -- embedded data URL thumbnail for print
    <img src={src} alt="" className="h-[120px] w-[68px] rounded object-cover" />
  ) : (
    <span className="grid h-[120px] w-[68px] place-items-center rounded bg-brand-100 text-[11px] font-bold text-brand-700">
      {kind === "reels" ? "Reels" : "Story"}
    </span>
  );
}

