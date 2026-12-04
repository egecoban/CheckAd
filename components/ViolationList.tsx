import { AlertTriangle, Check, LoaderCircle, Minus, X } from "lucide-react";
import { getRule } from "@/lib/rules/config";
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
  /** Position in the list; staggers the entrance animation. */
  index?: number;
}) {
  return (
    <li
      tabIndex={interactive ? 0 : undefined}
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
      onFocus={onEnter}
      onBlur={onLeave}
      style={index != null ? { animationDelay: `${index * 55}ms` } : undefined}
      className={cn(
        index != null && "animate-row-in",
        "flex gap-3.5 px-5 transition-colors outline-none",
        compact ? "py-2.5" : "py-4",
        interactive &&
          "cursor-default hover:bg-brand-50/60 focus-visible:bg-brand-50 focus-visible:ring-2 focus-visible:ring-brand-400 focus-visible:ring-inset",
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

/** Results of a check, worst first. Hovering or focusing a row highlights its box on the image. */
export function ViolationList({
  violations,
  activeId,
  onHover,
}: {
  violations: Violation[];
  activeId?: string | null;
  onHover?: (ruleId: string | null) => void;
}) {
  return (
    <ul className="divide-y divide-brand-100">
      {violations.map((v, i) => {
        const s = STATUS[v.status];
        const Icon = s.icon;
        const hasBox = Boolean(v.box_2d) && v.status !== "na";
        return (
          <Row
            key={v.ruleId}
            index={i}
            title={v.title}
            active={activeId === v.ruleId}
            interactive={hasBox}
            compact={v.status === "na"}
            onEnter={hasBox ? () => onHover?.(v.ruleId) : undefined}
            onLeave={hasBox ? () => onHover?.(null) : undefined}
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
                {s.label}
              </span>
            }
          >
            <p
              className={cn(
                "leading-relaxed",
                v.status === "na" ? "text-[13px] text-ink-soft" : "text-ink",
              )}
            >
              {v.message}
            </p>
            {v.status !== "na" && (
              <p className="flex flex-wrap items-center gap-x-2 text-[13px] text-ink-soft">
                <span>{v.article}</span>
                {v.interpretation && (
                  <>
                    <span aria-hidden>·</span>
                    <span>Eşik CheckAd yorumudur</span>
                  </>
                )}
                {hasBox && (
                  <>
                    <span aria-hidden>·</span>
                    <span>Görselde işaretli</span>
                  </>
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
