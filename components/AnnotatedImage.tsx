"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { boxToPercentStyle, boxToRect } from "@/lib/box";
import { placeLabels, type LabelPlacement } from "@/lib/label-layout";
import type { Box2D } from "@/lib/types";
import { cn } from "@/lib/utils";

export type Annotation = {
  id: string;
  box_2d: Box2D;
  label?: string;
  tone: "fail" | "warn" | "pass" | "neutral";
};

export const toneClass: Record<Annotation["tone"], string> = {
  fail: "border-fail-mark bg-fail-mark/15 shadow-[0_0_0_3px_rgb(224_56_75/0.25)]",
  warn: "border-warn-mark bg-warn-mark/15 shadow-[0_0_0_3px_rgb(229_165_10/0.25)]",
  pass: "border-pass-mark bg-pass-mark/10",
  neutral: "border-brand-400 bg-brand-400/10",
};

export const labelClass: Record<Annotation["tone"], string> = {
  fail: "bg-fail text-white",
  warn: "bg-warn-mark text-ink",
  pass: "bg-pass text-white",
  neutral: "bg-brand-600 text-white",
};

/** Chip metrics: 11px bold text, px-2, leading-4 + py-0.5, max-w 220px. Boxes are drawn 4px outside. */
const CHIP = { font: 11, padX: 8, h: 20, maxW: 220 } as const;
const OUTLINE = 4;

let measureCtx: CanvasRenderingContext2D | null | undefined;
function textWidth(text: string, fontFamily: string): number {
  if (measureCtx === undefined) measureCtx = document.createElement("canvas").getContext("2d");
  if (!measureCtx) return text.length * 6.5;
  measureCtx.font = `700 ${CHIP.font}px ${fontFamily}`;
  return measureCtx.measureText(text).width;
}

/**
 * Image with boxes drawn on top. Boxes use AI Agent's 0–1000 coordinates as CSS
 * percentages, so they stay aligned at any display size. Each label chip goes to a spot around its box
 * that covers no text (lib/label-layout.ts); where there is none, the box gets a small "!" badge and
 * the chip shows only while that box is active.
 */
export function AnnotatedImage({
  src,
  alt,
  annotations,
  activeId,
  className,
  imgClassName,
  obstacles,
  legend = false,
  children,
}: {
  src: string;
  alt: string;
  annotations: Annotation[];
  /** Annotation(s) to emphasize (e.g. every box of the hovered violation); the others fade. */
  activeId?: string | string[] | null;
  className?: string;
  imgClassName?: string;
  /** Other text on the image (all boxes AI Agent read): chips avoid covering it. */
  obstacles?: Box2D[];
  /**
   * For print (no hover): crowded badges get numbers, and a legend under the image names them.
   * Without it, a crowded label shows only while its box is active.
   */
  legend?: boolean;
  /** Extra overlay drawn under the boxes, positioned over the image. */
  children?: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number; font: string } | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => {
      // Layout size, not getBoundingClientRect: a scale transform (drag-over) must not change it.
      const width = el.offsetWidth;
      const height = el.offsetHeight;
      // Hidden (display: none, e.g. a route kept in the background): keep the last size, so the chips
      // do not vanish and replay their entrance when the page is shown again.
      if (!width || !height) return;
      const font = getComputedStyle(el).fontFamily;
      setSize((s) => (s && s.w === width && s.h === height && s.font === font ? s : { w: width, h: height, font }));
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    // Chip widths are measured with the web font; measure again once it has loaded.
    let live = true;
    document.fonts?.ready.then(() => live && setSize((s) => (s ? { ...s } : s)));
    return () => {
      live = false;
      ro.disconnect();
    };
  }, []);

  const placements = useMemo<(LabelPlacement & { w: number })[] | null>(() => {
    if (!size || !size.w || !size.h) return null;
    const rect = (b: Box2D) => {
      const r = boxToRect(b, size.w, size.h);
      return { x: r.x - OUTLINE, y: r.y - OUTLINE, w: r.w + 2 * OUTLINE, h: r.h + 2 * OUTLINE };
    };
    const labelled = annotations.filter((a) => a.label);
    const widths = labelled.map((a) => Math.min(CHIP.maxW, Math.ceil(textWidth(a.label!, size.font)) + 2 * CHIP.padX));
    const result = placeLabels(
      labelled.map((a, i) => ({ box: rect(a.box_2d), w: widths[i], h: CHIP.h })),
      (obstacles ?? []).map((b) => boxToRect(b, size.w, size.h)),
      size.w,
      size.h,
    );
    const byId = new Map(labelled.map((a, i) => [a.id, { ...result[i], w: widths[i] }]));
    return annotations.map((a) => byId.get(a.id) ?? { x: 0, y: 0, w: 0, crowded: false });
  }, [annotations, obstacles, size]);

  // Numbers for crowded badges, in annotation order (only with `legend`).
  const crowdedNumber = new Map<string, number>();
  if (legend && placements) {
    annotations.forEach((a, i) => {
      if (a.label && placements[i].crowded) crowdedNumber.set(a.id, crowdedNumber.size + 1);
    });
  }

  const figure = (
    <div ref={ref} className={cn("relative inline-block", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- local blob URL, next/image adds nothing */}
      <img
        src={src}
        alt={alt}
        className={cn("block h-auto w-auto", imgClassName)}
      />
      {children}
      {annotations.map((a, i) => {
        const active = Array.isArray(activeId) ? activeId.includes(a.id) : activeId === a.id;
        const dimmed = activeId != null && (!Array.isArray(activeId) || activeId.length > 0) && !active;
        const place = placements?.[i];
        const delay = `${120 + i * 90}ms`;
        return (
          <div key={a.id}>
            <div
              className="pointer-events-none absolute animate-box-in"
              style={{ ...boxToPercentStyle(a.box_2d), animationDelay: delay }}
            >
              <div
                className={cn(
                  "absolute -inset-1 rounded-md border-2 transition-[opacity,scale] duration-200",
                  toneClass[a.tone],
                  dimmed && "opacity-20",
                  active && "scale-[1.06]",
                )}
              />
              {a.label && place?.crowded && (
                <span
                  className={cn(
                    "absolute -top-3 -right-3 grid size-4 place-items-center rounded-full text-[11px] leading-none font-black shadow-sm ring-2 ring-white transition-opacity duration-200",
                    labelClass[a.tone],
                    dimmed && "opacity-20",
                  )}
                  title={a.label}
                  aria-hidden
                >
                  {crowdedNumber.get(a.id) ?? (a.tone === "pass" ? "✓" : "!")}
                </span>
              )}
            </div>
            {a.label && place && (!place.crowded || active) && (
              <span
                className={cn(
                  "pointer-events-none absolute truncate rounded-full px-2 py-0.5 text-[11px] leading-4 font-bold whitespace-nowrap shadow-sm transition-opacity duration-200",
                  place.crowded ? "z-20" : "animate-box-in",
                  labelClass[a.tone],
                  dimmed && "opacity-20",
                )}
                // Percent of the measured size, so the chip stays put when print resizes the image.
                style={{
                  left: `${(place.x / size!.w) * 100}%`,
                  top: `${(place.y / size!.h) * 100}%`,
                  width: place.w,
                  animationDelay: place.crowded ? undefined : delay,
                }}
              >
                {a.label}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );

  // With `legend` the wrapper is always there, so the figure never moves in the tree: moving it would
  // remount the image (flicker) and leave the measured element (`ref`) pointing at the wrapper, whose
  // height includes the legend, so the chips would be placed against the wrong height.
  if (!legend) return figure;
  return (
    <div className="flex flex-col items-center gap-2">
      {figure}
      {crowdedNumber.size > 0 && (
        <ol className="flex max-w-[260px] flex-wrap justify-center gap-x-3 gap-y-1 text-[11px] text-ink-soft">
          {annotations
            .filter((a) => crowdedNumber.has(a.id))
            .map((a) => (
              <li key={a.id} className="flex items-center gap-1">
                <span
                  className={cn(
                    "grid size-4 place-items-center rounded-full text-[10px] leading-none font-black",
                    labelClass[a.tone],
                  )}
                >
                  {crowdedNumber.get(a.id)}
                </span>
                {a.label}
              </li>
            ))}
        </ol>
      )}
    </div>
  );
}
