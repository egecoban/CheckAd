import type { Box2D, ClaimQuote, RuleStatus } from "../types";
import { fillTemplate } from "./config";
import type { RuleOutcome } from "./influencer";

/**
 * Risky-claim rules (CLM_*), shared by story and Reels. Pure functions: claims tagged by AI Agent in,
 * outcomes out. AI Agent only says which category a sentence belongs to; the CLM rule for that category
 * (data/rules.json) sets the status. Messages never say a claim is unlawful: they recommend legal review.
 */

/** One claim, pointing at a box (story image) or a second (video). */
export type ClaimItem = {
  quote: string;
  category: string;
  box_2d?: Box2D;
  time_s?: number;
};

/** A CLM_* rule from data/rules.json, reduced to what the evaluation needs. */
export type ClaimRule = {
  id: string;
  category: string;
  status: Extract<RuleStatus, "fail" | "warn">;
  /** A visual flag (e.g. "gambling_ui") that triggers the rule even without a quote. */
  visualFlag?: string;
};

export type ClaimsConfig = {
  rules: ClaimRule[];
  /** Quotes shown per row; the rest become "ve N ifade daha". */
  maxQuotes: number;
  /** List templates (CLM_000.messages): list_many "{list} ve {last}", list_more "{list} ve {n} ifade daha". */
  listMany: string;
  listMore: string;
  /** Display form of one quote: “…” on an image, “…” after its second in a video. */
  formatQuote: (item: ClaimItem) => string;
  /** CLM_000 message key used when nothing is found ("pass" or "pass_video"). */
  passKey: string;
};

/** Video order (seconds), else reading order (top, then left). */
function position(item: ClaimItem): [number, number] {
  if (item.time_s !== undefined) return [item.time_s, 0];
  return item.box_2d ? [item.box_2d[0], item.box_2d[1]] : [Infinity, Infinity];
}

function byPosition(a: ClaimItem, b: ClaimItem): number {
  const [a0, a1] = position(a);
  const [b0, b1] = position(b);
  return a0 - b0 || a1 - b1;
}

/** "“A”", "“A” ve “B”", "“A”, “B” ve “C”", "“A”, “B”, “C” ve 2 ifade daha". */
export function quoteList(items: ClaimItem[], cfg: ClaimsConfig): string {
  const quotes = items.map(cfg.formatQuote);
  if (quotes.length <= 1) return quotes[0] ?? "";
  if (quotes.length <= cfg.maxQuotes) {
    return fillTemplate(cfg.listMany, { list: quotes.slice(0, -1).join(", "), last: quotes.at(-1)! });
  }
  return fillTemplate(cfg.listMore, {
    list: quotes.slice(0, cfg.maxQuotes).join(", "),
    n: quotes.length - cfg.maxQuotes,
  });
}

/**
 * One outcome per category that has claims (so rule ids stay unique: the UI keys rows by ruleId),
 * in the order the first claim of each appears. The row points at its first claim. A visual flag adds
 * its rule without a box when no quote did. With nothing found, a single CLM_000 pass.
 */
export function claimOutcomes(items: ClaimItem[], visualFlags: readonly string[], cfg: ClaimsConfig): RuleOutcome[] {
  const ruleFor = new Map(cfg.rules.map((r) => [r.category, r]));
  const groups = new Map<ClaimRule, ClaimItem[]>();
  for (const item of [...items].sort(byPosition)) {
    const rule = ruleFor.get(item.category);
    if (!rule || !item.quote.trim()) continue;
    groups.set(rule, [...(groups.get(rule) ?? []), item]);
  }

  const outcomes: RuleOutcome[] = [...groups].map(([rule, group]) => ({
    ruleId: rule.id,
    status: rule.status,
    parts: [{ key: "found", params: { quotes: quoteList(group, cfg) } }],
    box_2d: group[0].box_2d,
    time_s: group[0].time_s,
    measured: { category: rule.category, count: group.length },
    quotes: group.map(({ quote, box_2d, time_s }): ClaimQuote => ({ quote, box_2d, time_s })),
  }));

  for (const rule of cfg.rules) {
    if (rule.visualFlag && visualFlags.includes(rule.visualFlag) && !groups.has(rule)) {
      outcomes.push({
        ruleId: rule.id,
        status: rule.status,
        parts: [{ key: "visual" }],
        measured: { category: rule.category, visualFlag: rule.visualFlag },
      });
    }
  }

  return outcomes.length ? outcomes : [{ ruleId: "CLM_000", status: "pass", parts: [{ key: cfg.passKey }] }];
}
