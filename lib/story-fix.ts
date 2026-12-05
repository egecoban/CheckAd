import { boxKey } from "./pixel";
import { fillTemplate, getRule } from "./rules/config";
import type { Box2D, StoryText, Violation } from "./types";

/**
 * "Böyle düzeltilirse" view (5 Aralık 2026): shows how the story would look with CheckAd's suggestions.
 * INF_* rows share one fix, the disclosure label; each risky sentence (CLM_*) is replaced by its category's
 * template from data/rules.json (params.rewrite, "" = the sentence is removed). Shown as text next to the
 * image only; nothing is drawn on the image and it is not re-checked.
 */

/** One risky sentence on the story and its suggested replacement. */
export type ClaimFix = {
  /** boxKey of the sentence's box. */
  key: string;
  box_2d: Box2D;
  quote: string;
  /** CLM_* rows that point at this sentence (one sentence can be in two categories). */
  ruleIds: string[];
  /** Template text with {brand} filled; "" = the sentence is removed. */
  suggestion: string;
  /** The story's own text lines that make up the sentence; these get covered. */
  lines: Box2D[];
};

function area(b: Box2D) {
  return Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
}

/** Share of `inner` that lies inside `outer`. */
function insideShare(inner: Box2D, outer: Box2D): number {
  const h = Math.min(inner[2], outer[2]) - Math.max(inner[0], outer[0]);
  const w = Math.min(inner[3], outer[3]) - Math.max(inner[1], outer[1]);
  const a = area(inner);
  return h > 0 && w > 0 && a > 0 ? (h * w) / a : 0;
}

/**
 * The risky sentences of a result (worst row first, so a sentence in a "fail" and a "warn" category gets the
 * fail category's template). Quotes without a box (gambling UI seen in the image) cannot be rewritten.
 */
export function claimFixes(violations: Violation[], texts: StoryText[], brand: string): ClaimFix[] {
  const fixes = new Map<string, ClaimFix>();
  for (const v of violations) {
    if (v.status !== "fail" && v.status !== "warn") continue;
    const rule = getRule(v.ruleId);
    if (rule.package !== "claims" || typeof rule.params.rewrite !== "string") continue;
    for (const q of v.quotes ?? []) {
      if (!q.box_2d) continue;
      const key = boxKey(q.box_2d);
      const known = fixes.get(key);
      if (known) {
        if (!known.ruleIds.includes(v.ruleId)) known.ruleIds.push(v.ruleId);
        continue;
      }
      const lines = texts.filter((t) => insideShare(t.box_2d, q.box_2d!) >= 0.6).map((t) => t.box_2d);
      fixes.set(key, {
        key,
        box_2d: q.box_2d,
        quote: q.quote,
        ruleIds: [v.ruleId],
        suggestion: fillTemplate(rule.params.rewrite, { brand }).trim(),
        lines: lines.length ? lines : [q.box_2d],
      });
    }
  }
  return [...fixes.values()];
}

/** Who the templates name: the advertiser, else @handle. */
export function templateBrand(brandName: string, handle: string): string {
  const h = handle.trim().replace(/^@+/, "");
  return brandName.trim() || (h ? `@${h}` : "reklam veren");
}
