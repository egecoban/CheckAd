import type { Violation } from "../types";
import uiZones from "@/data/ui-zones.json";
import type { Zone } from "../pixel";
import { fillTemplate, getRule } from "./config";
import {
  inf001,
  inf002,
  inf003,
  inf004,
  inf005,
  inf006,
  type DisclosureConfig,
  type RuleOutcome,
  type StoryContext,
} from "./influencer";

/** Turns a rule outcome into a Violation using the texts and metadata in data/rules.json. */
export function toViolation(outcome: RuleOutcome): Violation {
  const rule = getRule(outcome.ruleId);
  const message = outcome.parts
    .map((p) => {
      const template = rule.messages[p.key];
      if (!template) throw new Error(`Missing message ${outcome.ruleId}.${p.key} in data/rules.json`);
      return fillTemplate(template, p.params ?? {});
    })
    .join(" ");
  return {
    ruleId: rule.id,
    status: outcome.status,
    title: rule.title,
    message,
    article: rule.article,
    interpretation: rule.interpretation,
    box_2d: outcome.box_2d,
    measured: outcome.measured,
    precedentIds: outcome.status === "fail" || outcome.status === "warn" ? rule.precedentIds : [],
  };
}

/** Story rules in evaluation order (shown as the checklist before results arrive). */
export const STORY_RULE_IDS = ["INF_001", "INF_002", "INF_003", "INF_004", "INF_005", "INF_006"] as const;

/** Runs every story rule. INF_004 needs ctx.contrastByBox from the browser; until then it is "na". */
export function evaluateStory(ctx: StoryContext): Violation[] {
  // One definition of "disclosure word" (INF_001's params) is shared by every rule that looks for it.
  const inf001Params = getRule("INF_001").params as Parameters<typeof inf001>[1];
  const disclosure: DisclosureConfig = {
    disclosureWords: inf001Params.disclosureWords,
    excludedPrefixes: inf001Params.excludedPrefixes,
    negations: inf001Params.negations,
  };
  const inf006Params = getRule("INF_006").params as { captionVisibleChars: number; captionVisibleLines: number };
  const inf004Params = getRule("INF_004").params as { minContrast: number; minHeightRatio: number };
  const inf005Params = getRule("INF_005").params as { maxOverlapRatio: number; uiZones: keyof typeof uiZones };
  const zones = uiZones[inf005Params.uiZones] as Zone[];
  const outcomes = [
    inf001(ctx, inf001Params),
    inf002(ctx, getRule("INF_002").params as Parameters<typeof inf002>[1]),
    inf003(ctx, disclosure),
    inf004(ctx, { ...disclosure, ...inf004Params }),
    inf005(ctx, { ...disclosure, maxOverlapRatio: inf005Params.maxOverlapRatio, zones }),
    inf006(ctx, { ...disclosure, ...inf006Params }),
  ];
  return outcomes.map(toViolation);
}

const ORDER = { fail: 0, warn: 1, pass: 2, na: 3 } as const;

export function summarize(violations: Violation[]) {
  const count = { fail: 0, warn: 0, pass: 0, na: 0 };
  for (const v of violations) count[v.status]++;
  const sorted = [...violations].sort((a, b) => ORDER[a.status] - ORDER[b.status]);
  return { count, sorted, ok: count.fail === 0 && count.warn === 0 };
}
