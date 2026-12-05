import { boxToPercentStyle } from "@/lib/box";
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

/**
 * Image with boxes drawn on top. Boxes use Gemini's 0–1000 coordinates as CSS
 * percentages, so they stay aligned at any display size.
 */
export function AnnotatedImage({
  src,
  alt,
  annotations,
  activeId,
  className,
  imgClassName,
  children,
}: {
  src: string;
  alt: string;
  annotations: Annotation[];
  /** Annotation to emphasize (e.g. the hovered violation); the others fade. */
  activeId?: string | null;
  className?: string;
  imgClassName?: string;
  /** Extra overlay drawn under the boxes, positioned over the image. */
  children?: React.ReactNode;
}) {
  return (
    <div className={cn("relative inline-block", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- local blob URL, next/image adds nothing */}
      <img
        src={src}
        alt={alt}
        className={cn("block h-auto w-auto", imgClassName)}
      />
      {children}
      {annotations.map((a, i) => {
        const dimmed = activeId != null && activeId !== a.id;
        const active = activeId === a.id;
        // Labels near the top edge would be clipped, so they drop below the box instead.
        const labelBelow = a.box_2d[0] < 60;
        return (
          <div
            key={a.id}
            className="pointer-events-none absolute animate-box-in"
            style={{
              ...boxToPercentStyle(a.box_2d),
              animationDelay: `${120 + i * 90}ms`,
            }}
          >
            <div
              className={cn(
                "absolute -inset-1 rounded-md border-2 transition-[opacity,transform] duration-200",
                toneClass[a.tone],
                dimmed && "opacity-20",
                active && "scale-[1.06]",
              )}
            />
            {a.label && (
              <span
                className={cn(
                  "absolute right-[-4px] max-w-[220px] truncate whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold leading-4 shadow-sm transition-opacity duration-200",
                  labelBelow ? "top-full mt-2" : "bottom-full mb-2",
                  labelClass[a.tone],
                  dimmed && "opacity-20",
                )}
              >
                {a.label}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
