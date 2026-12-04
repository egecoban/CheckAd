import { Heart, MoreHorizontal, Send, X } from "lucide-react";
import type { Zone } from "@/lib/pixel";
import { cn } from "@/lib/utils";

/**
 * Instagram's own story UI drawn over the image (profile row on top, reply bar at the bottom),
 * sized in container units so it scales with the image. Purely illustrative: the rule engine
 * uses data/ui-zones.json, and `highlight` tints the zone a disclosure collides with.
 */
export function InstagramStoryChrome({
  account = "demo_icerik",
  visible,
  highlight,
}: {
  account?: string;
  visible: boolean;
  highlight?: Zone | null;
}) {
  return (
    <div
      className="@container pointer-events-none absolute inset-0"
      aria-hidden
    >
      {highlight && (
        <div
          className="absolute border-2 border-dashed border-fail-mark bg-fail-mark/20"
          style={{
            left: `${highlight.x * 100}%`,
            top: `${highlight.y * 100}%`,
            width: `${highlight.w * 100}%`,
            height: `${highlight.h * 100}%`,
          }}
        />
      )}

      <div
        className={cn(
          "absolute inset-0 transition-opacity duration-300",
          visible ? "opacity-100" : "opacity-0",
        )}
      >
        {/* Top: progress bars + profile row */}
        <div className="absolute inset-x-0 top-0 h-[22cqw] bg-[linear-gradient(to_bottom,rgb(0_0_0/0.28),transparent)]" />
        <div className="absolute inset-x-[2.5cqw] top-[2cqw] flex gap-[1cqw]">
          <span className="h-[0.7cqw] flex-1 rounded-full bg-white/95" />
          <span className="h-[0.7cqw] flex-1 rounded-full bg-white/45" />
          <span className="h-[0.7cqw] flex-1 rounded-full bg-white/45" />
        </div>
        <div className="absolute inset-x-[3cqw] top-[5cqw] flex items-center gap-[2.4cqw] text-white">
          <span className="size-[9cqw] shrink-0 rounded-full bg-[linear-gradient(135deg,#7c4df4,#e5399b)] ring-[0.6cqw] ring-white/90" />
          <span className="text-[3.6cqw] font-bold [text-shadow:0_1px_2px_rgb(0_0_0/0.4)]">
            {account}
          </span>
          <span className="text-[3.4cqw] text-white/80 [text-shadow:0_1px_2px_rgb(0_0_0/0.4)]">
            4 sa
          </span>
          <MoreHorizontal className="ml-auto size-[6cqw]" strokeWidth={2.2} />
          <X className="size-[6.5cqw]" strokeWidth={2.2} />
        </div>

        {/* Bottom: reply bar */}
        <div className="absolute inset-x-0 bottom-0 h-[24cqw] bg-[linear-gradient(to_top,rgb(0_0_0/0.3),transparent)]" />
        <div className="absolute inset-x-[3cqw] bottom-[3.5cqw] flex items-center gap-[3.5cqw] text-white">
          <span className="flex h-[10.5cqw] flex-1 items-center rounded-full border-[0.4cqw] border-white/85 px-[4cqw] text-[3.6cqw] [text-shadow:0_1px_2px_rgb(0_0_0/0.4)]">
            Mesaj gönder…
          </span>
          <Heart className="size-[6.5cqw]" strokeWidth={2} />
          <Send className="size-[6.5cqw]" strokeWidth={2} />
        </div>
      </div>
    </div>
  );
}
