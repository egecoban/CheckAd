"use client";

import { AudioLines, Eye, Film, Sparkles } from "lucide-react";
import { clock } from "@/lib/rules/video";
import { foldTr } from "@/lib/turkish";
import type { AnalyzeMeta, ReelsFacts } from "@/lib/types";
import { cn } from "@/lib/utils";

const decimal = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 1 });
const integer = new Intl.NumberFormat("tr-TR");

/**
 * What Gemini took in from the video and what it heard and read, so the viewer can see the frames and the
 * sound were really processed. Shows facts only; every decision is still made by the rule engine.
 */
export function GeminiReading({
  facts,
  reading,
  demo,
  onSeek,
}: {
  facts: ReelsFacts;
  /** The live call's meta, or the one recorded with the demo facts. */
  reading: AnalyzeMeta | null;
  demo: boolean;
  onSeek: (t: number) => void;
}) {
  const transcript = facts.transcript ?? [];
  const fps = reading?.fps ?? 1;
  const frames = Math.max(1, Math.ceil(facts.duration_s * fps));
  const tokens = reading?.tokens;
  const media = tokens ? tokens.video + tokens.audio : 0;
  const risky = (text: string, t: number) => {
    const line = foldTr(text);
    return facts.claims.some((c) => Math.abs(c.t - t) <= 1.5 && (line.includes(foldTr(c.quote).replace(/[.!?]$/, "")) || foldTr(c.quote).includes(line.replace(/[.!?]$/, ""))));
  };

  return (
    <article className="@container flex flex-col gap-4 rounded-3xl bg-card p-5 shadow-card ring-1 ring-brand-100/70" aria-labelledby="gemini-reading-title">
      <div className="flex items-start gap-3.5">
        <span className="grid size-10 shrink-0 place-items-center rounded-[13px] bg-meta text-white shadow-[0_8px_18px_-8px_rgb(102_52_220/0.7)]">
          <Sparkles className="size-5" strokeWidth={2.2} aria-hidden />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h3 id="gemini-reading-title" className="text-[15px] font-bold text-ink">
            Gemini ne gördü, ne duydu
          </h3>
          <p className="text-[13px] text-ink-soft">Gemini videoyu izleyip dinler; kararı CheckAd’in yazılı kuralları verir.</p>
        </div>
      </div>

      <ul className="flex flex-wrap gap-2 text-[13px]">
        <Stat icon={<Film className="size-3.5" aria-hidden />}>
          {decimal.format(facts.duration_s)} sn video · {frames} kare izlendi
        </Stat>
        <Stat icon={<AudioLines className="size-3.5" aria-hidden />}>
          {transcript.length ? `Ses dinlendi · ${transcript.length} cümle` : "Ses dinlendi · konuşma yok"}
        </Stat>
        {tokens && media > 0 && (
          <Stat>
            {tokens.audio > 0
              ? `${integer.format(tokens.video)} görüntü + ${integer.format(tokens.audio)} ses token’ı`
              : `${integer.format(media)} görüntü + ses token’ı`}
          </Stat>
        )}
        {reading && (
          <Stat muted>
            {reading.model} · {decimal.format(reading.ms / 1000)} sn{demo && " · kayıtlı okuma"}
          </Stat>
        )}
      </ul>

      <div className="grid gap-4 @[34rem]:grid-cols-2">
        <section aria-label="Duyduğu" className="flex min-w-0 flex-col gap-2">
          <h4 className="flex items-center gap-1.5 text-[13px] font-bold text-ink-soft">
            <AudioLines className="size-3.5" aria-hidden />
            Duyduğu
          </h4>
          {transcript.length === 0 ? (
            <p className="text-[13px] text-ink-soft">Videoda konuşma duyulmadı.</p>
          ) : (
            <ol className="flex flex-col gap-1.5">
              {transcript.map((l, i) => {
                const flagged = risky(l.text, l.t);
                return (
                  <li key={i}>
                    <button
                      type="button"
                      onClick={() => onSeek(l.t)}
                      className={cn(
                        "flex w-full items-start gap-2.5 rounded-xl px-2.5 py-1.5 text-left text-[14px] leading-snug transition-colors",
                        flagged ? "bg-warn-surface hover:bg-warn-surface/70" : "hover:bg-brand-50",
                      )}
                      aria-label={`${clock(l.t)}: ${l.text}. Videoyu bu ana sar`}
                    >
                      <span className="mt-px shrink-0 rounded-full bg-brand-50 px-2 py-px text-[12px] font-semibold text-brand-700 tabular-nums">
                        {clock(l.t)}
                      </span>
                      <span className="min-w-0 text-ink">
                        “{l.text}”
                        {flagged && <span className="ml-1.5 text-[12px] font-bold text-warn">riskli iddia</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        <section aria-label="Ekranda okuduğu" className="flex min-w-0 flex-col gap-2">
          <h4 className="flex items-center gap-1.5 text-[13px] font-bold text-ink-soft">
            <Eye className="size-3.5" aria-hidden />
            Ekranda okuduğu
          </h4>
          {facts.onscreen_texts.length === 0 ? (
            <p className="text-[13px] text-ink-soft">Ekranda yazı yok.</p>
          ) : (
            <ol className="flex flex-col gap-1.5">
              {facts.onscreen_texts.map((o, i) => (
                <li key={i}>
                  <button
                    type="button"
                    onClick={() => onSeek(o.start_s)}
                    className="flex w-full items-start gap-2.5 rounded-xl px-2.5 py-1.5 text-left text-[14px] leading-snug transition-colors hover:bg-brand-50"
                    aria-label={`${clock(o.start_s)}–${clock(o.end_s)}: ${o.content}. Videoyu bu ana sar`}
                  >
                    <span className="mt-px shrink-0 rounded-full bg-brand-50 px-2 py-px text-[12px] font-semibold text-brand-700 tabular-nums">
                      {clock(o.start_s)}–{clock(o.end_s)}
                    </span>
                    <span className="min-w-0 font-semibold text-ink">{o.content}</span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </article>
  );
}

function Stat({ icon, muted, children }: { icon?: React.ReactNode; muted?: boolean; children: React.ReactNode }) {
  return (
    <li
      className={cn(
        "flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold",
        muted ? "bg-brand-50/60 text-ink-soft" : "bg-brand-50 text-brand-900",
      )}
    >
      {icon}
      {children}
    </li>
  );
}
