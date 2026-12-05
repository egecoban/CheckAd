import { getRule } from "./rules/config";
import type { Box2D, Violation } from "./types";

/**
 * Compliance report (spec §1, item 3): a frozen copy of one story check, opened at /report and
 * printed to PDF. Pure helpers; storage and image encoding live in lib/report-store.ts.
 */

export type ReportCheck = {
  /** The checked image as a JPEG data URL (stored, so the report survives leaving the page). */
  image: string;
  violations: Violation[];
  /** Every text box Gemini read (label chips avoid covering them). Missing in older reports. */
  texts?: Box2D[];
  caption: string;
  reading: { kind: "live"; model: string; ms: number } | { kind: "demo" };
};

export type StoryReport = {
  version: 1;
  id: string;
  /** ISO timestamp. */
  createdAt: string;
  brandName: string;
  handle: string;
  /** The result being reported: after the fix, if one was applied. */
  after: ReportCheck;
  /** The original result, when CheckAd's fix was applied. */
  before: ReportCheck | null;
};

const TZ = "Europe/Istanbul";

/** Report number from the creation time in Turkey: CA-20261205-143207. */
export function reportId(date: Date): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: TZ,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  return `CA-${parts.year}${parts.month}${parts.day}-${parts.hour}${parts.minute}${parts.second}`;
}

/** "5 Aralık 2026, 14:32" in Turkey's time zone. */
export function formatReportDate(iso: string): string {
  return new Intl.DateTimeFormat("tr-TR", {
    timeZone: TZ,
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

/** Precedents behind the problems found, before and after the fix, without duplicates. */
export function reportPrecedentIds(report: StoryReport): string[] {
  const all = [
    ...(report.before?.violations ?? []),
    ...report.after.violations,
  ];
  return [...new Set(all.flatMap((v) => v.precedentIds))];
}

/** Problems of the original image (fail/warn), for the "before the fix" section. */
export function fixedProblems(report: StoryReport): Violation[] {
  return (report.before?.violations ?? []).filter(
    (v) => v.status === "fail" || v.status === "warn",
  );
}

const STATUSES = new Set(["fail", "warn", "pass", "na"]);

/** A stored violation the report can render: a rule that still exists and a known status. */
function isViolation(x: unknown): boolean {
  const v = x as Violation;
  if (
    !v ||
    typeof v.ruleId !== "string" ||
    !STATUSES.has(v.status) ||
    !Array.isArray(v.precedentIds)
  )
    return false;
  try {
    getRule(v.ruleId);
    return true;
  } catch {
    return false;
  }
}

function isCheck(x: unknown): x is ReportCheck {
  const c = x as ReportCheck;
  return (
    !!c &&
    typeof c.image === "string" &&
    c.image.startsWith("data:image/") &&
    Array.isArray(c.violations) &&
    c.violations.every(isViolation) &&
    (c.texts === undefined ||
      (Array.isArray(c.texts) &&
        c.texts.every(
          (b) => Array.isArray(b) && b.length === 4 && b.every((n) => typeof n === "number"),
        ))) &&
    typeof c.caption === "string" &&
    !!c.reading &&
    (c.reading.kind === "demo" || c.reading.kind === "live")
  );
}

/** Parses a stored report; null when it is missing, from an older version, or damaged. */
export function parseReport(raw: string | null): StoryReport | null {
  if (!raw) return null;
  try {
    const r = JSON.parse(raw) as StoryReport;
    if (
      r?.version !== 1 ||
      typeof r.id !== "string" ||
      typeof r.createdAt !== "string"
    )
      return null;
    if (typeof r.brandName !== "string" || typeof r.handle !== "string")
      return null;
    if (!isCheck(r.after) || (r.before !== null && !isCheck(r.before)))
      return null;
    return r;
  } catch {
    return null;
  }
}
