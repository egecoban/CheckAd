import { BatteryFull, Wifi } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * An iPhone (Pro proportions: 71.6 × 146.6 mm body) drawn in CSS. Sized by the `--fh` custom property
 * (frame height) on an ancestor, so every part scales together. The story sits in the screen below
 * the status bar, full width, the way Instagram shows it on an iPhone.
 */
export function IPhoneFrame({
  children,
  screen = "dark",
  className,
  screenClassName,
}: {
  children: React.ReactNode;
  /** Screen background; sets the status bar's text color. */
  screen?: "dark" | "light";
  className?: string;
  screenClassName?: string;
}) {
  const light = screen === "light";
  return (
    <div
      className={cn(
        "relative h-[var(--fh)] w-[calc(var(--fh)*0.488)] shrink-0",
        className,
      )}
    >
      {/* Side buttons: action + volume on the left, power on the right. */}
      <SideButton side="left" top="17%" height="4.2%" />
      <SideButton side="left" top="24.5%" height="7.5%" />
      <SideButton side="left" top="33.5%" height="7.5%" />
      <SideButton side="right" top="27%" height="11.5%" />

      {/* Titanium band */}
      <div className="size-full rounded-[calc(var(--fh)*0.078)] bg-[linear-gradient(150deg,#77777c_0%,#2b2b2e_22%,#1c1c1e_50%,#2b2b2e_78%,#8a8a8f_100%)] p-[calc(var(--fh)*0.005)] shadow-raised">
        {/* Black bezel */}
        <div className="size-full rounded-[calc(var(--fh)*0.073)] bg-black p-[calc(var(--fh)*0.011)]">
          <div
            className={cn(
              "relative size-full overflow-hidden rounded-[calc(var(--fh)*0.062)] transition-colors duration-300",
              light ? "bg-white" : "bg-black",
              screenClassName,
            )}
          >
            <StatusBar light={light} />
            {/* Dynamic Island */}
            <span
              className="absolute top-[calc(var(--fh)*0.0125)] left-1/2 z-20 h-[calc(var(--fh)*0.0255)] w-[31%] -translate-x-1/2 rounded-full bg-black"
              aria-hidden
            />
            {/* Content area: below the status bar, above the home indicator. */}
            <div className="absolute inset-x-0 top-[calc(var(--fh)*0.058)] bottom-[calc(var(--fh)*0.03)] flex flex-col items-center justify-center">
              {children}
            </div>
            {/* Home indicator */}
            <span
              className={cn(
                "absolute bottom-[calc(var(--fh)*0.009)] left-1/2 z-20 h-[calc(var(--fh)*0.0065)] w-[36%] -translate-x-1/2 rounded-full",
                light ? "bg-black/85" : "bg-white/90",
              )}
              aria-hidden
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function SideButton({
  side,
  top,
  height,
}: {
  side: "left" | "right";
  top: string;
  height: string;
}) {
  return (
    <span
      className={cn(
        "absolute w-[calc(var(--fh)*0.0055)] bg-[linear-gradient(90deg,#3a3a3d,#6e6e73,#3a3a3d)]",
        side === "left"
          ? "right-full rounded-l-[2px]"
          : "left-full rounded-r-[2px]",
      )}
      style={{ top, height }}
      aria-hidden
    />
  );
}

function StatusBar({ light }: { light: boolean }) {
  return (
    <div
      className={cn(
        "absolute inset-x-0 top-0 z-10 flex h-[calc(var(--fh)*0.052)] items-center justify-between px-[11%] pt-[calc(var(--fh)*0.004)] text-[calc(var(--fh)*0.0235)] font-semibold tracking-[-0.01em]",
        light ? "text-black" : "text-white",
      )}
      aria-hidden
    >
      <span className="tabular-nums">9:41</span>
      <span className="flex items-center gap-[calc(var(--fh)*0.006)]">
        <SignalBars />
        <Wifi className="size-[calc(var(--fh)*0.026)]" strokeWidth={2.6} />
        <BatteryFull className="size-[calc(var(--fh)*0.032)]" strokeWidth={2} />
      </span>
    </div>
  );
}

function SignalBars() {
  return (
    <svg
      viewBox="0 0 18 12"
      className="h-[calc(var(--fh)*0.017)] w-auto fill-current"
    >
      <rect x="0" y="8" width="3" height="4" rx="1" />
      <rect x="5" y="5.5" width="3" height="6.5" rx="1" />
      <rect x="10" y="3" width="3" height="9" rx="1" />
      <rect x="15" y="0" width="3" height="12" rx="1" />
    </svg>
  );
}
