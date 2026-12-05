import { Camera, Heart, MessageCircle, MoreHorizontal, Music2, Send } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Instagram's own Reels UI drawn over the video: "Reels" title on top, the icon column on the right and
 * the profile, caption and audio rows at the bottom. Sized in container units so it scales with the
 * video, and placed inside the zones of data/ui-zones.json (instagram_reels) that INF_005 checks.
 * Purely illustrative: the rule engine uses the JSON zones.
 */
export function InstagramReelsChrome({
  account = "demo_icerik",
  visible,
}: {
  account?: string;
  visible: boolean;
}) {
  return (
    <div className="@container pointer-events-none absolute inset-0" aria-hidden>
      <div
        className={cn(
          "absolute inset-0 overflow-hidden rounded-[inherit] text-white transition-opacity duration-300 [text-shadow:0_1px_2px_rgb(0_0_0/0.45)]",
          visible ? "opacity-100" : "opacity-0",
        )}
      >
        {/* Top: title and camera */}
        <div className="absolute inset-x-0 top-0 h-[20cqw] bg-[linear-gradient(to_bottom,rgb(0_0_0/0.28),transparent)]" />
        <div className="absolute inset-x-[4cqw] top-[4cqw] flex items-center justify-between">
          <span className="text-[5.2cqw] font-bold tracking-[-0.02em]">Reels</span>
          <Camera className="size-[6.5cqw]" strokeWidth={2} />
        </div>

        {/* Bottom shade under the profile and caption rows */}
        <div className="absolute inset-x-0 bottom-0 h-[42cqw] bg-[linear-gradient(to_top,rgb(0_0_0/0.45),transparent)]" />

        {/* Right: icon column (zone "Sağ ikon sütunu": x 85–100 %, y 45–90 %) */}
        <div className="absolute right-[2.5cqw] bottom-[13%] flex w-[10cqw] flex-col items-center gap-[4.5cqw]">
          <Action icon={<Heart className="size-[7cqw]" strokeWidth={2} />} count="12,4 B" />
          <Action icon={<MessageCircle className="size-[7cqw] -scale-x-100" strokeWidth={2} />} count="318" />
          <Action icon={<Send className="size-[6.5cqw]" strokeWidth={2} />} count="1.024" />
          <MoreHorizontal className="size-[6.5cqw]" strokeWidth={2.2} />
          <span className="size-[7.5cqw] rounded-[1.8cqw] border-[0.6cqw] border-white bg-[linear-gradient(135deg,#7c4df4,#e5399b)]" />
        </div>

        {/* Bottom: profile, caption and audio (zone "Alt açıklama ve profil alanı": x 0–85 %, y 78–100 %) */}
        <div className="absolute bottom-[4cqw] left-[4cqw] flex w-[74cqw] flex-col gap-[2.2cqw]">
          <div className="flex items-center gap-[2.4cqw]">
            <span className="size-[8cqw] shrink-0 rounded-full bg-[linear-gradient(135deg,#7c4df4,#e5399b)] ring-[0.5cqw] ring-white/90" />
            <span className="text-[3.6cqw] font-bold">{account}</span>
            <span className="rounded-[1.6cqw] border-[0.35cqw] border-white/80 px-[2.2cqw] py-[0.6cqw] text-[3.2cqw] font-semibold">
              Takip et
            </span>
          </div>
          <p className="truncate text-[3.4cqw]">
            Yeni favorim bu serum ✨ <span className="text-white/75">… daha fazla</span>
          </p>
          <p className="flex items-center gap-[1.6cqw] text-[3.2cqw]">
            <Music2 className="size-[3.6cqw]" strokeWidth={2.2} />
            {account} · Orijinal ses
          </p>
        </div>
      </div>
    </div>
  );
}

function Action({ icon, count }: { icon: React.ReactNode; count: string }) {
  return (
    <span className="flex flex-col items-center gap-[0.8cqw]">
      {icon}
      <span className="text-[2.8cqw] font-semibold">{count}</span>
    </span>
  );
}
