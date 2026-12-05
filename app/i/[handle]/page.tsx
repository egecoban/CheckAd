"use client";

import { useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { AlertCircle, BadgeCheck, Check, Clock3, Download, Film, Inbox, LoaderCircle, Send, Sparkles, Upload, X } from "lucide-react";
import { AnnotatedImage } from "@/components/AnnotatedImage";
import { IPhoneFrame } from "@/components/IPhoneFrame";
import { Logo } from "@/components/Logo";
import { useDemoMode, useQueryParam, useResetShortcut } from "@/components/campaign/hooks";
import { Button } from "@/components/ui/button";
import { demoRevisionOf, reviseWithDemo, reviseWithFile, sendDemoStarter, submitFile } from "@/lib/campaign/actions";
import { isProblem } from "@/lib/campaign/board";
import { DEMO_INFLUENCER } from "@/lib/campaign/demo";
import { currentViolations, influencerView, latestPerThread, type Campaign, type InfluencerView, type Submission } from "@/lib/campaign/model";
import { getSnapshot, onReset, subscribe, useBlobUrl, useCampaignStore } from "@/lib/campaign/store";
import { summarize } from "@/lib/rules/engine";
import { groupAnnotations } from "@/lib/story-view";
import { cn } from "@/lib/utils";

const ACCEPT = "image/png,image/jpeg,image/webp,video/mp4,video/quicktime,video/webm";
let noteId = 0;
const VIEW_ORDER: Record<InfluencerView, number> = { revision: 0, reviewing: 1, approved: 2 };

/**
 * The influencer's screen (/i/[handle]?c=[campaignId]): a phone showing their own submissions for one campaign.
 * The brand's internal states stay hidden ("Marka inceliyor" until a message or an approval). This page never
 * processes anything: it uploads and waits; the board window runs the agent.
 */
export default function InfluencerPage() {
  const { handle: raw } = useParams<{ handle: string }>();
  const handle = decodeURIComponent(raw).replace(/^@+/, "");
  const store = useCampaignStore();
  const demo = useDemoMode();
  const campaignId = useQueryParam("c");
  const [note, setNote] = useState<{ key: number; tone: "revision" | "approved" | "sent"; title: string; text: string } | null>(null);
  const [sending, setSending] = useState(false);
  const cancelPool = useRef<(() => void) | null>(null);
  const seen = useRef<Map<string, InfluencerView> | null>(null);
  const uploadInput = useRef<HTMLInputElement>(null);
  const reviseInput = useRef<HTMLInputElement>(null);
  const reviseTarget = useRef<Submission | null>(null);
  const listRef = useRef<HTMLElement>(null);
  useResetShortcut(demo);

  // A reset (here or in the board window) stops the demo pool and clears what this screen remembers.
  useEffect(
    () =>
      onReset(() => {
        cancelPool.current?.();
        cancelPool.current = null;
        seen.current = null;
        setNote(null);
        setSending(false);
      }),
    [],
  );
  useEffect(() => () => cancelPool.current?.(), []);

  const campaign = resolveCampaign(store.campaigns, campaignId, handle);
  // What needs the influencer first (a revision), then what the brand is reviewing, then approved; newest first.
  const mine = latestPerThread(store.submissions.filter((s) => s.campaignId === campaign?.id && s.influencer === handle))
    .reverse()
    .sort((a, b) => VIEW_ORDER[influencerView(a)!] - VIEW_ORDER[influencerView(b)!]);

  // A slide-in note when the brand asks for a revision or a version is approved (from the store, not the render).
  useEffect(() => {
    const check = () => {
      const snap = getSnapshot();
      if (!snap.loaded) return;
      const c = resolveCampaign(snap.campaigns, campaignId, handle);
      const next = new Map(
        latestPerThread(snap.submissions.filter((s) => s.campaignId === c?.id && s.influencer === handle)).map((s) => [s.threadId, influencerView(s)!] as const),
      );
      const prev = seen.current;
      seen.current = next;
      if (!prev) return;
      for (const [thread, view] of next) {
        if (prev.get(thread) === view) continue;
        // Newest news first: the list scrolls back up so the changed post is in view.
        if (view !== "reviewing") listRef.current?.scrollTo({ top: 0, behavior: "smooth" });
        if (view === "revision") setNote({ key: ++noteId, tone: "revision", title: "Revize istendi", text: "Marka bir düzeltme istedi. Mesajı aşağıda." });
        if (view === "approved") setNote({ key: ++noteId, tone: "approved", title: "Onaylandı", text: "Bu versiyonu paylaşabilirsin." });
      }
    };
    check();
    return subscribe(check);
  }, [campaignId, handle]);

  const isDemoInfluencer = demo && handle === DEMO_INFLUENCER;
  const showStarter = isDemoInfluencer && store.loaded && mine.length === 0 && !sending;

  function starter() {
    setSending(true);
    cancelPool.current?.();
    cancelPool.current = sendDemoStarter();
    setNote({ key: ++noteId, tone: "sent", title: "Gönderildi", text: "2 story markaya iletildi." });
  }

  async function upload(files: FileList | null) {
    if (!campaign || !files?.length) return;
    for (const f of files) await submitFile(campaign.id, handle, f);
    setNote({ key: ++noteId, tone: "sent", title: "Gönderildi", text: `${files.length} içerik markaya iletildi.` });
  }

  async function startRevision(s: Submission) {
    const prepared = demo ? demoRevisionOf(s) : null;
    if (prepared) {
      await reviseWithDemo(s, prepared);
      setNote({ key: ++noteId, tone: "sent", title: "Revize gönderildi", text: "Yeni versiyon markaya iletildi." });
      return;
    }
    reviseTarget.current = s;
    reviseInput.current?.click();
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-[radial-gradient(120%_80%_at_50%_0%,#efe9fe_0%,#f5f3fa_55%,#ebe6f5_100%)] p-3 [--fh:min(calc(100dvh-1.5rem),calc((100vw-1.5rem)/0.488),900px)]">
      <input ref={uploadInput} type="file" multiple accept={ACCEPT} className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => void upload(e.target.files).then(() => (e.target.value = ""))} />
      <input
        ref={reviseInput}
        type="file"
        accept={ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          const target = reviseTarget.current;
          e.target.value = "";
          if (!f || !target) return;
          void reviseWithFile(target, f).then(() => setNote({ key: ++noteId, tone: "sent", title: "Revize gönderildi", text: "Yeni versiyon markaya iletildi." }));
        }}
      />

      <IPhoneFrame screen="light" screenClassName="bg-[#f7f5fc]">
        <div className="relative flex size-full flex-col">
          {note && <Note key={note.key} tone={note.tone} title={note.title} text={note.text} onClose={() => setNote(null)} />}

          <header className="flex shrink-0 flex-col gap-3 px-4 pt-2 pb-3">
            <div className="flex items-center justify-between">
              <Logo />
              <span className="rounded-full bg-white px-2.5 py-1 text-[12px] font-bold text-ink shadow-card">@{handle}</span>
            </div>
            {campaign ? (
              <div className="flex flex-col gap-0.5 rounded-2xl bg-meta px-4 py-3 text-white shadow-[0_14px_30px_-14px_rgb(102_52_220/0.8)]">
                <span className="text-[11px] font-semibold tracking-[0.06em] text-white/75 uppercase">Kampanya</span>
                <span className="text-[18px] leading-tight font-bold">{campaign.name}</span>
                <span className="text-[13px] text-white/80">{campaign.advertiser}</span>
              </div>
            ) : store.loaded ? (
              <p className="rounded-2xl bg-white p-4 text-[14px] text-ink-soft shadow-card">Kampanya bulunamadı. Markanın gönderdiği linki açın.</p>
            ) : null}
            {campaign && (
              <div className="flex flex-col gap-2">
                {showStarter && (
                  <Button onClick={starter} className="w-full" size="lg">
                    <Sparkles data-icon="inline-start" aria-hidden />
                    Demo: 2 story gönder
                  </Button>
                )}
                <Button variant={showStarter ? "outline" : "default"} onClick={() => uploadInput.current?.click()} className="w-full">
                  <Upload data-icon="inline-start" aria-hidden />
                  İçerik yükle
                </Button>
              </div>
            )}
          </header>

          <section ref={listRef} aria-label="Gönderilerim" className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-4 pb-5">
            <h2 className="text-[13px] font-bold text-ink-soft">Gönderilerim</h2>
            {!store.loaded ? (
              <LoaderCircle className="mx-auto mt-6 size-5 animate-spin text-ink-soft" aria-label="Yükleniyor" />
            ) : mine.length === 0 ? (
              <div className="flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-brand-100 px-4 py-8 text-center text-ink-soft">
                <Inbox className="size-6 text-brand-300" aria-hidden />
                <p className="text-[14px]">Henüz gönderi yok. Story görselini ya da Reels videonu yükle; marka yayından önce kontrol edecek.</p>
              </div>
            ) : (
              mine.map((s) => <Post key={s.threadId} sub={s} onRevise={() => void startRevision(s)} />)
            )}
          </section>
        </div>
      </IPhoneFrame>
    </main>
  );
}

/** The campaign in ?c=, or else the first one this influencer is part of. */
function resolveCampaign(campaigns: Campaign[], id: string | null, handle: string): Campaign | undefined {
  return campaigns.find((c) => c.id === id) ?? campaigns.find((c) => c.influencers.includes(handle));
}

function Note({ tone, title, text, onClose }: { tone: "revision" | "approved" | "sent"; title: string; text: string; onClose: () => void }) {
  // Store updates re-render the page every few hundred ms: the timer must not restart with each new onClose.
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const t = setTimeout(() => close.current(), 3600);
    return () => clearTimeout(t);
  }, []);
  const Icon = tone === "revision" ? AlertCircle : tone === "approved" ? BadgeCheck : Check;
  return (
    <div role="status" aria-live="polite" className="absolute inset-x-3 top-1 z-30 flex animate-notify-in items-start gap-3 rounded-2xl bg-[#1d1238]/95 p-3 text-white shadow-raised backdrop-blur">
      <span className={cn("grid size-8 shrink-0 place-items-center rounded-full", tone === "revision" ? "bg-warn-mark" : "bg-pass-mark")}>
        <Icon className="size-4.5" strokeWidth={2.6} aria-hidden />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[14px] font-bold">{title}</span>
        <span className="text-[12px] text-white/75">{text}</span>
      </span>
      <button type="button" onClick={onClose} className="-m-1 grid size-7 place-items-center rounded-full text-white/60 hover:bg-white/10" aria-label="Bildirimi kapat">
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}

function Post({ sub, onRevise }: { sub: Submission; onRevise: () => void }) {
  const view = influencerView(sub);
  const finalKey = view === "approved" ? (sub.fixedBlobKey ?? sub.blobKey) : sub.blobKey;
  const src = useBlobUrl(finalKey);
  const kind = sub.assetType === "reels" ? "Reels" : "Story";
  const problems = summarize(currentViolations(sub)).sorted.filter(isProblem);
  const [busy, setBusy] = useState(false);

  const media = (className: string, annotated = false) =>
    !src ? (
      <span className={cn("block aspect-[9/16] bg-brand-100", className)} />
    ) : sub.assetType === "reels" ? (
      <video src={view === "approved" ? src : `${src}#t=1`} controls={view !== "reviewing"} muted playsInline preload="metadata" className={cn("aspect-[9/16] bg-black object-cover", className)} />
    ) : annotated ? (
      <AnnotatedImage src={src} alt={sub.fileName} annotations={groupAnnotations(problems)} className={className} imgClassName="w-full rounded-xl" />
    ) : (
      // eslint-disable-next-line @next/next/no-img-element -- blob URL of the story
      <img src={src} alt={sub.fileName} className={cn("aspect-[9/16] object-cover", className)} />
    );

  if (view === "revision") {
    return (
      <article className="flex animate-rise flex-col gap-3 rounded-2xl bg-white p-3 shadow-card ring-2 ring-warn-mark/50">
        <div className="flex items-center gap-2">
          <span className="flex items-center gap-1.5 rounded-full bg-warn-surface px-2.5 py-1 text-[12px] font-bold text-warn">
            <AlertCircle className="size-3.5" aria-hidden />
            Revize istendi
          </span>
          <span className="ml-auto text-[12px] text-ink-soft">
            {kind}
            {sub.version > 1 && ` · v${sub.version}`}
          </span>
        </div>
        <p className="rounded-xl bg-warn-surface/60 p-3 text-[13px] leading-relaxed whitespace-pre-line text-ink">{sub.revision?.text}</p>
        {media("mx-auto w-[62%]", sub.assetType === "story")}
        <Button
          onClick={() => {
            setBusy(true);
            onRevise();
            setTimeout(() => setBusy(false), 1500);
          }}
          disabled={busy}
          className="w-full"
        >
          {busy ? <LoaderCircle data-icon="inline-start" className="animate-spin" aria-hidden /> : <Send data-icon="inline-start" aria-hidden />}
          Revize yolla
        </Button>
      </article>
    );
  }

  if (view === "approved") {
    return (
      <article className="flex animate-rise flex-col gap-3 rounded-2xl bg-white p-3 shadow-card ring-2 ring-pass-mark/40">
        <div className="flex items-center gap-2">
          <span className="flex items-center gap-1.5 rounded-full bg-pass-surface px-2.5 py-1 text-[12px] font-bold text-pass">
            <BadgeCheck className="size-3.5" aria-hidden />
            Onaylandı
          </span>
          <span className="ml-auto text-[12px] text-ink-soft">
            {kind}
            {sub.version > 1 && ` · v${sub.version}`}
          </span>
        </div>
        <p className="text-[13px] font-semibold text-ink">Bu versiyonu paylaşabilirsin.{sub.fixedBlobKey && " Marka reklam etiketini ekledi."}</p>
        {media("mx-auto w-[62%] rounded-xl")}
        {src && (
          <a
            href={src}
            download={sub.fixedBlobKey ? `duzeltilmis-${sub.fileName.replace(/\.\w+$/, "")}.png` : sub.fileName}
            className="flex h-10 items-center justify-center gap-2 rounded-full bg-pass-mark text-[14px] font-bold text-white transition-opacity hover:opacity-90"
          >
            <Download className="size-4" aria-hidden />
            İndir
          </a>
        )}
      </article>
    );
  }

  return (
    <article className="flex animate-rise items-center gap-3 rounded-2xl bg-white p-3 shadow-card ring-1 ring-brand-100/70">
      <div className="relative w-[54px] shrink-0 overflow-hidden rounded-lg">
        {media("w-full")}
        {sub.assetType === "reels" && (
          <span className="absolute bottom-1 left-1 grid size-4 place-items-center rounded bg-black/60 text-white">
            <Film className="size-3" aria-hidden />
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="truncate text-[14px] font-bold text-ink">
          {kind}
          {sub.version > 1 && <span className="ml-1.5 rounded-full bg-brand-600 px-1.5 py-px text-[11px] font-bold text-white">v{sub.version}</span>}
        </p>
        <p className="flex items-center gap-1.5 text-[13px] font-semibold text-brand-700">
          <Clock3 className="size-3.5 animate-pulse" aria-hidden />
          Marka inceliyor
        </p>
      </div>
    </article>
  );
}
