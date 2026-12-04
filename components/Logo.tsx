import { cn } from "@/lib/utils";

/** CheckAd mark: a story frame with a check stroke crossing its edge. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-8", className)} aria-hidden>
      <rect x="1" y="1" width="30" height="30" rx="9" fill="#5499C7" />
      <rect x="9" y="6" width="12" height="20" rx="3.5" fill="none" stroke="#EAF2F8" strokeWidth="2" />
      <path
        d="M13.5 17.2l3.2 3.2 7.8-8.4"
        fill="none"
        stroke="#ffffff"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark />
      <span className="text-[19px] font-bold tracking-[-0.02em] text-ink">CheckAd</span>
    </span>
  );
}
