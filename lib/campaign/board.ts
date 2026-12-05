import settings from "@/data/campaign.json";
import { reelsSuggestions } from "@/lib/fix";
import { fillTemplate, getRule } from "@/lib/rules/config";
import type { Violation } from "@/lib/types";

/**
 * Campaign board (5 Aralık 2026): many stories and Reels of one campaign, checked by the same rules as
 * /story and /reels. Pure helpers for evidence, risk, insights and the influencer message; the submission
 * state machine is in ./model, the agent that reads, fixes and re-checks each item in ./processor.
 * Thresholds and wording live in data/campaign.json.
 */

export const isProblem = (v: Violation) => v.status === "fail" || v.status === "warn";

/** Problems the agent's disclosure label solves (INF_* rows). */
export function labelFixable(v: Violation): boolean {
  return isProblem(v) && getRule(v.ruleId).package === "influencer";
}

/**
 * Whether the agent draws its “Reklam · Marka” label: only when the disclosure is missing, unreadable or under the
 * Instagram UI (data/campaign.json labelRules). A readable disclosure is never covered by a second “Reklam”.
 */
export function needsLabel(violations: Violation[]): boolean {
  return violations.some((v) => isProblem(v) && settings.labelRules.includes(v.ruleId));
}

function quoteList(v: Violation): string {
  const quotes = (v.quotes ?? []).map((q) => `“${q.quote}”`);
  if (quotes.length <= 1) return quotes[0] ?? "Bu ifade";
  return `${quotes.slice(0, -1).join(", ")} ve ${quotes[quotes.length - 1]}`;
}

/** Claim rules a brand can back with a document (data/rules.json params.evidence). */
export function evidenceRule(ruleId: string): boolean {
  const rule = getRule(ruleId);
  return rule.package === "claims" && rule.params.evidence === true;
}

/**
 * The brand's evidence files (rule id → file name): a risky claim with a document behind it is shown as
 * "pass", with the evidence message. Denial, gambling, treatment and earnings claims are never cleared.
 */
export function withEvidence(violations: Violation[], evidence: Record<string, string>): Violation[] {
  return violations.map((v) => {
    const file = evidence[v.ruleId];
    if (!file || !isProblem(v) || !evidenceRule(v.ruleId)) return v;
    const template = getRule(v.ruleId).messages.evidence;
    return {
      ...v,
      status: "pass",
      message: fillTemplate(template, { quotes: quoteList(v), file }),
      measured: { ...v.measured, evidence: file },
      precedentIds: [],
    };
  });
}

export type Risk = {
  /** 0–100. */
  score: number;
  label: string;
  tone: "pass" | "warn" | "fail";
  fails: number;
  warns: number;
  /** Items with no problem left. */
  clean: number;
  total: number;
};

/** Campaign risk from every item's current result (data/campaign.json risk). */
export function campaignRisk(results: Violation[][]): Risk {
  const { failPoints, warnPoints, levels } = settings.risk;
  let fails = 0;
  let warns = 0;
  let clean = 0;
  for (const vs of results) {
    const f = vs.filter((v) => v.status === "fail").length;
    const w = vs.filter((v) => v.status === "warn").length;
    fails += f;
    warns += w;
    if (!f && !w) clean++;
  }
  const max = results.length * failPoints;
  const score = max ? Math.min(100, Math.round(((fails * failPoints + warns * warnPoints) / max) * 100)) : 0;
  let level = [...levels].reverse().find((l) => score >= l.min) ?? levels[0];
  if (fails > 0) level = levels[levels.length - 1];
  return { score, label: level.label, tone: level.tone as Risk["tone"], fails, warns, clean, total: results.length };
}

export type Insight = {
  id: string;
  kind: "claim" | "disclosure" | "denial";
  tone: "fail" | "warn";
  text: string;
  /** Names of the items it is about. */
  items: string[];
};

type Entry = { name: string; influencer: string; violations: Violation[] };

function who(entries: Entry[]): string {
  const names = [...new Set(entries.map((e) => e.influencer))];
  return names.length <= 3 ? names.join(", ") : `${names.slice(0, 3).join(", ")} ve ${names.length - 3} kişi daha`;
}

/**
 * What only the whole campaign shows: the same risky claim in several items (likely from the brief),
 * missing disclosures across items, ad denials. `entries` are first readings, before the agent's fixes.
 */
export function campaignInsights(entries: Entry[], brand: string): Insight[] {
  const out: Insight[] = [];
  const min = settings.insightMinItems;
  const t = settings.insights;

  const denial = entries.filter((e) => e.violations.some((v) => v.ruleId === "CLM_DENIAL" && isProblem(v)));
  if (denial.length >= settings.denialMinItems) {
    out.push({
      id: "denial",
      kind: "denial",
      tone: "fail",
      text: fillTemplate(t.denial, { n: denial.length, who: who(denial) }),
      items: denial.map((e) => e.name),
    });
  }

  const byRule = new Map<string, Entry[]>();
  for (const e of entries) {
    for (const v of e.violations) {
      if (!isProblem(v) || v.ruleId === "CLM_DENIAL" || getRule(v.ruleId).package !== "claims") continue;
      byRule.set(v.ruleId, [...(byRule.get(v.ruleId) ?? []), e]);
    }
  }
  for (const [ruleId, list] of [...byRule].sort((a, b) => b[1].length - a[1].length)) {
    if (list.length < min) continue;
    out.push({
      id: `claim:${ruleId}`,
      kind: "claim",
      tone: "warn",
      text: fillTemplate(t.claim, { n: list.length, label: getRule(ruleId).short.toLocaleLowerCase("tr-TR"), who: who(list) }),
      items: list.map((e) => e.name),
    });
  }

  const disclosure = entries.filter((e) => e.violations.some(labelFixable));
  if (disclosure.length >= min) {
    out.push({
      id: "disclosure",
      kind: "disclosure",
      tone: "fail",
      text: fillTemplate(t.disclosure, { n: disclosure.length, who: who(disclosure), brand: brand || "Marka" }),
      items: disclosure.map((e) => e.name),
    });
  }
  return out;
}

/**
 * Message for the influencer about what is still open (the brand copies and sends it; CheckAd sends nothing).
 * Stories: a rewrite per risky sentence from data/rules.json params.rewrite. Reels: the Reels suggestions.
 */
export function influencerFeedback(
  item: { influencer: string; kind: "story" | "reels"; violations: Violation[] },
  brandName: string,
  handle: string,
): string {
  const f = settings.feedback;
  const brand = brandName.trim() || (handle.trim() ? `@${handle.trim().replace(/^@+/, "")}` : "marka");
  const label = brandName.trim() ? `Reklam · ${brandName.trim()}` : `Reklam · ${brand}`;
  const problems = item.violations.filter(isProblem);
  const lines: string[] = [];

  if (item.kind === "reels") {
    for (const s of reelsSuggestions(problems, brandName, handle)) lines.push(fillTemplate(f.reels, { text: s.text }));
  } else {
    if (needsLabel(problems)) lines.push(fillTemplate(f.label, { label }));
    else {
      // The disclosure is there and readable: ask only for what is missing next to it.
      for (const v of problems.filter(labelFixable)) {
        const rule = getRule(v.ruleId);
        const template = v.ruleId === "INF_002" ? f.brand : v.ruleId === "INF_003" ? f.order : f.rule;
        lines.push(fillTemplate(template, { brand, title: rule.title, article: rule.article }));
      }
    }
    // One line per sentence: a sentence in two categories gets the stricter rule's rewrite (fail before warn).
    const seen = new Set<string>();
    const claims = problems
      .filter((p) => getRule(p.ruleId).package === "claims")
      .sort((a, b) => (a.status === b.status ? 0 : a.status === "fail" ? -1 : 1));
    for (const v of claims) {
      const rule = getRule(v.ruleId);
      const rewrite = typeof rule.params.rewrite === "string" ? fillTemplate(rule.params.rewrite, { brand }).trim() : "";
      const quotes = v.quotes?.length ? v.quotes : [{ quote: rule.short }];
      for (const q of quotes) {
        if (seen.has(q.quote)) continue;
        seen.add(q.quote);
        lines.push(
          fillTemplate(rewrite ? f.claim : f.remove, { quote: q.quote, rewrite, title: rule.title, article: rule.article }),
        );
      }
    }
  }
  if (!lines.length) return "";
  const intro = fillTemplate(f.intro, { influencer: item.influencer, brand, kind: item.kind === "reels" ? "Reels videosu" : "story" });
  return [intro, ...lines.map((l, i) => `${i + 1}. ${l}`), f.outro].join("\n");
}
