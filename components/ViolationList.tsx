import { AlertTriangle, Check, LoaderCircle, Minus, Play, X } from "lucide-react";
import { getRule } from "@/lib/rules/config";
import { clock } from "@/lib/rules/video";
import type { RuleStatus, Violation } from "@/lib/types";
import { cn } from "@/lib/utils";

export const STATUS: Record<
  RuleStatus,
  { icon: typeof X; label: string; text: string; badge: string; dot: string }
> = {
  fail: {
    icon: X,
    label: "İhlal",
    text: "text-fail",
    badge: "bg-fail-surface text-fail",
    dot: "bg-fail-mark text-white",
  },
  warn: {
    icon: AlertTriangle,
    label: "Riskli",
    text: "text-warn",
    badge: "bg-warn-surface text-warn",
    dot: "bg-warn-mark text-ink",
  },
  pass: {
    icon: Check,
    label: "Uygun",
    text: "text-pass",
    badge: "bg-pass-surface text-pass",
    dot: "bg-pass-mark text-white",
  },
  na: {
    icon: Minus,
    label: "Değerlendirilmedi",
    text: "text-ink-soft",
    badge: "bg-brand-50 text-ink-soft",
    dot: "bg-brand-100 text-ink-soft",
  },
};

function Row({
  icon,
  title,
  badge,
  children,
  active,
  interactive,
  compact,
  onEnter,
  onLeave,
  onSelect,
  index,
}: {
  icon: React.ReactNode;
  title: string;
  badge?: React.ReactNode;
  children?: React.ReactNode;
  active?: boolean;
  interactive?: boolean;
  compact?: boolean;
  onEnter?: () => void;
  onLeave?: () => void;
  /** Makes the row a button (e.g. jump the video to this second). */
  onSelect?: () => void;
  /** Position in the list; staggers the entrance animation. */
  index?: number;
}) {
  return (
    <li
      tabIndex={interactive || onSelect ? 0 : undefined}
      role={onSelect ? "button" : undefined}
      onClick={onSelect}
      onKeyDown={
        onSelect
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onSelect();
              }
            }
          : undefined
      }
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
      onFocus={onEnter}
      onBlur={onLeave}
      style={index != null ? { animationDelay: `${index * 55}ms` } : undefined}
      className={cn(
        index != null && "animate-row-in",
        "flex gap-3.5 px-5 transition-colors outline-none",
        compact ? "py-2.5" : "py-4",
        (interactive || onSelect) &&
          "cursor-default hover:bg-brand-50/60 focus-visible:bg-brand-50 focus-visible:ring-2 focus-visible:ring-brand-400 focus-visible:ring-inset",
        onSelect && "cursor-pointer",
        active && "bg-brand-50",
      )}
    >
      {icon}
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-start justify-between gap-3">
          <h3 className="pt-1 text-[15px] leading-snug font-semibold text-ink">
            {title}
          </h3>
          {badge}
        </div>
        {children}
      </div>
    </li>
  );
}

/**
 * Results of a check, worst first. Hovering or focusing a row highlights its box on the image.
 * With `onSelect` (video), rows that point at a second become buttons that jump the video there.
 */
export function ViolationList({
  violations,
  activeId,
  onHover,
  onSelect,
  suggestion,
}: {
  violations: Violation[];
  activeId?: string | null;
  onHover?: (ruleId: string | null) => void;
  onSelect?: (violation: Violation) => void;
  /**
   * "Böyle düzeltilirse" view: every finding is shown as solved (green tick), with CheckAd's suggested
   * new version in place of its message.
   */
  suggestion?: (violation: Violation) => React.ReactNode;
}) {
  const seen = new Map<string, number>();
  return (
    <ul className="divide-y divide-brand-100">
      {violations.map((v, i) => {
        const suggested = suggestion && (v.status === "fail" || v.status === "warn") ? suggestion(v) : null;
        const s = suggested ? STATUS.pass : STATUS[v.status];
        const Icon = s.icon;
        const hasBox = Boolean(v.box_2d) && v.status !== "na";
        const seekable = Boolean(onSelect) && v.time_s !== undefined && v.status !== "na";
        // Keys stay unique if a video rule ever repeats; story rule ids are unique (one CLM_* row per category).
        const base = v.time_s !== undefined ? `${v.ruleId}@${v.time_s}` : v.ruleId;
        const n = seen.get(base) ?? 0;
        seen.set(base, n + 1);
        return (
          <Row
            key={n ? `${base}#${n}` : base}
            index={i}
            title={v.title}
            active={activeId === v.ruleId}
            interactive={hasBox && !onSelect}
            compact={v.status === "na"}
            onEnter={hasBox && !onSelect ? () => onHover?.(v.ruleId) : undefined}
            onLeave={hasBox && !onSelect ? () => onHover?.(null) : undefined}
            onSelect={seekable ? () => onSelect?.(v) : undefined}
            icon={
              <span
                className={cn(
                  "mt-0.5 grid size-7 shrink-0 place-items-center rounded-full",
                  s.dot,
                )}
              >
                <Icon className="size-4" strokeWidth={2.8} aria-hidden />
              </span>
            }
            badge={
              <span
                className={cn(
                  "shrink-0 rounded-full px-2.5 py-1 text-xs font-bold",
                  s.badge,
                )}
              >
                {suggested ? "Düzeltildi" : s.label}
              </span>
            }
          >
            {suggested ?? (
              <p
                className={cn(
                  "leading-relaxed",
                  v.status === "na" ? "text-[13px] text-ink-soft" : "text-ink",
                )}
              >
                {v.message}
              </p>
            )}
            {v.status !== "na" && !suggested && (
              <p className="flex flex-wrap items-center gap-x-2 text-[13px] text-ink-soft">
                <span>{v.article}</span>
                {v.interpretation && (
                  <>
                    <span aria-hidden>·</span>
                    <span>Eşik CheckAd yorumudur</span>
                  </>
                )}
                {seekable ? (
                  <>
                    <span aria-hidden>·</span>
                    <span className="inline-flex items-center gap-1 font-semibold text-brand-700">
                      <Play className="size-3 fill-current" aria-hidden />
                      Videoda {clock(v.time_s!)}
                    </span>
                  </>
                ) : (
                  hasBox && (
                    <>
                      <span aria-hidden>·</span>
                      <span>Görselde işaretli</span>
                    </>
                  )
                )}
              </p>
            )}
          </Row>
        );
      })}
    </ul>
  );
}

/** The same rules before results exist: idle ("Bekliyor") or running. */
export function RuleChecklist({
  ruleIds,
  running,
}: {
  ruleIds: readonly string[];
  running: boolean;
}) {
  return (
    <ul className="divide-y divide-brand-100">
      {ruleIds.map((id, i) => {
        const rule = getRule(id);
        return (
          <Row
            key={id}
            title={rule.title}
            icon={
              <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-600">
                {running ? (
                  <LoaderCircle
                    className="size-4 animate-spin"
                    strokeWidth={2.6}
                    aria-hidden
                  />
                ) : (
                  <span className="size-2 rounded-full bg-brand-300" />
                )}
              </span>
            }
          >
            {running ? (
              <span
                className="mt-1 h-3 w-3/4 rounded-full bg-[linear-gradient(90deg,var(--color-brand-50)_0%,var(--color-brand-100)_50%,var(--color-brand-50)_100%)] bg-[length:200%_100%] animate-shimmer"
                style={{ animationDelay: `${i * 120}ms` }}
              />
            ) : (
              <p className="text-[13px] text-ink-soft">{rule.article}</p>
            )}
          </Row>
        );
      })}
    </ul>
  );
}
