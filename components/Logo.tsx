import { cn } from "@/lib/utils";

/** CheckAd mark (public/logo.png): a story frame with a check stroke crossing its edge. 178×128. */
export function LogoMark({ className }: { className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- tiny static PNG; next/image adds nothing here
    <img
      src="/logo.png"
      alt=""
      width={178}
      height={128}
      className={cn("h-8 w-auto", className)}
      aria-hidden
    />
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark />
      <span className="text-[19px] font-bold tracking-[-0.02em] text-ink">
        CheckAd
      </span>
    </span>
  );
}
