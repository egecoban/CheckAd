"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, LoaderCircle } from "lucide-react";
import { cn } from "@/lib/utils";

/** One step of an analysis: what Gemini extracts (facts) or what CheckAd's own code decides (rules). */
export type AnalysisStep = { active: string; done: string; by: "gemini" | "code" };

export const STORY_STEPS: AnalysisStep[] = [
  { active: "Görsel okunuyor", done: "Görsel okundu", by: "gemini" },
  { active: "Yazılar ve konumları çıkarılıyor", done: "Yazılar ve konumları çıkarıldı", by: "gemini" },
  { active: "Kurallar uygulanıyor", done: "Kurallar uygulandı", by: "code" },
];

export const REELS_STEPS: AnalysisStep[] = [
  { active: "Video okunuyor", done: "Video okundu", by: "gemini" },
  { active: "Ekrandaki yazılar aranıyor", done: "Ekrandaki yazılar bulundu", by: "gemini" },
  { active: "Söylenenler çıkarılıyor", done: "Söylenenler çıkarıldı", by: "gemini" },
  { active: "Kurallar uygulanıyor", done: "Kurallar uygulandı", by: "code" },
];

/** The campaign agent's own fix, after the story steps: label drawn on canvas, then the new image re-read. */
export const FIX_STEPS: AnalysisStep[] = [
  { active: "Etiket çiziliyor", done: "Etiket çizildi", by: "code" },
  { active: "Yeniden okunuyor", done: "Yeniden okundu", by: "gemini" },
];

/** Steps of one campaign item; the fix steps appear once the agent starts fixing. */
export function stepsFor(assetType: "story" | "reels", step = 0): AnalysisStep[] {
  if (assetType === "reels") return REELS_STEPS;
  return step >= STORY_STEPS.length ? [...STORY_STEPS, ...FIX_STEPS] : STORY_STEPS;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const reducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Client-side progress for the analysis. The request gives no progress, so `start` moves through the
 * fact steps on a timer and holds on the last one until the answer arrives; `advanceTo` then completes
 * the remaining steps quickly (instantly with reduced motion). `current` is the active step index;
 * `steps.length` means all done, -1 means idle.
 */
export function useAnalysisSteps(steps: AnalysisStep[]) {
  const [current, setCurrent] = useState(-1);
  const currentRef = useRef(-1);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const set = useCallback((i: number) => {
    currentRef.current = i;
    setCurrent(i);
  }, []);
  const clear = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  }, []);
  useEffect(() => clear, [clear]);

  const lastFactStep = steps.findLastIndex((s) => s.by === "gemini");

  /** `paceMs`: time per fact step (live calls are slow; demo mode is quick). */
  const start = useCallback(
    (paceMs: number) => {
      clear();
      set(0);
      for (let i = 1; i <= lastFactStep; i++) {
        timers.current.push(setTimeout(() => set(i), paceMs * i));
      }
    },
    [clear, set, lastFactStep],
  );

  /** Completes steps up to `target` (exclusive of it being done: `target` becomes the active one). */
  const advanceTo = useCallback(
    async (target: number) => {
      clear();
      const tick = reducedMotion() ? 0 : 200;
      for (let i = currentRef.current + 1; i <= target; i++) {
        set(i);
        if (tick) await sleep(tick);
      }
    },
    [clear, set],
  );

  const stop = useCallback(() => {
    clear();
    set(-1);
  }, [clear, set]);

  return { current, start, advanceTo, stop, total: steps.length };
}

/** The step list shown in the results header while an analysis runs. */
export function AnalysisSteps({ steps, current }: { steps: AnalysisStep[]; current: number }) {
  return (
    <span className="flex flex-col gap-2 text-ink-soft">
      <ol className="flex flex-col gap-1.5" aria-label="Analiz adımları">
        {steps.map((s, i) => {
          const state = i < current ? "done" : i === current ? "active" : "pending";
          return (
            <li key={s.active} className="flex items-center gap-2.5">
              <span
                className={cn(
                  "grid size-5 shrink-0 place-items-center rounded-full transition-colors duration-300",
                  state === "done" && "bg-pass-mark text-white",
                  state === "active" && "text-brand-600",
                  state === "pending" && "ring-[1.5px] ring-brand-200 ring-inset",
                )}
                aria-hidden
              >
                {state === "done" ? (
                  <Check className="size-3.5" strokeWidth={3} />
                ) : state === "active" ? (
                  <LoaderCircle className="size-4 animate-spin" strokeWidth={2.6} />
                ) : null}
              </span>
              <span
                className={cn(
                  "flex-1 text-[14px] transition-colors duration-300",
                  state === "pending" ? "text-ink-soft/70" : "font-semibold text-ink",
                )}
              >
                {state === "done" ? s.done : s.active}
                <span className="sr-only">
                  {state === "done" ? " (tamamlandı)" : state === "active" ? " (sürüyor)" : " (sırada)"}
                </span>
              </span>
              <span
                className={cn(
                  "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold tracking-wide",
                  s.by === "gemini" ? "bg-brand-100 text-brand-800" : "bg-ink text-white",
                )}
              >
                {s.by === "gemini" ? "Gemini · gerçek" : "CheckAd · karar"}
              </span>
            </li>
          );
        })}
      </ol>
      <span className="text-[13px]">Gemini yalnızca gerçekleri çıkarır; kararı CheckAd&apos;in kuralları verir.</span>
    </span>
  );
}

/** Compact progress for a board card: one segment per step and the active step's text. */
export function MiniSteps({ steps, current }: { steps: AnalysisStep[]; current: number }) {
  const active = steps[Math.min(Math.max(current, 0), steps.length - 1)];
  return (
    <span className="flex flex-col gap-1" aria-label={`Analiz: ${active.active}`}>
      <span className="flex gap-1" aria-hidden>
        {steps.map((s, i) => (
          <span
            key={s.active}
            className={cn(
              "h-1 flex-1 rounded-full transition-colors duration-300",
              i < current ? "bg-pass-mark" : i === current ? "animate-pulse bg-brand-500" : "bg-brand-100",
            )}
          />
        ))}
      </span>
      <span className="flex items-center gap-1.5 text-[12px] font-semibold text-brand-700">
        <LoaderCircle className="size-3 animate-spin" strokeWidth={2.6} aria-hidden />
        {active.active}
        <span className={cn("rounded-full px-1.5 text-[10px] font-bold", active.by === "gemini" ? "bg-brand-100 text-brand-800" : "bg-ink text-white")}>
          {active.by === "gemini" ? "Gemini" : "CheckAd"}
        </span>
      </span>
    </span>
  );
}
