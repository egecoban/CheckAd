import rulesData from "@/data/rules.json";
import type { Box2D, OnscreenText, ReelsFacts, StoryText, Violation } from "../types";
import uiZones from "@/data/ui-zones.json";
import { worstOverlap, type Zone } from "../pixel";
import { foldTr } from "../turkish";
import { claimOutcomes, type ClaimItem, type ClaimRule, type ClaimsConfig } from "./claims";
import { fillTemplate, getRule, type RuleDef } from "./config";
import {
  inf001,
  inf002,
  inf003,
  inf004,
  inf005,
  inf006,
  adDenials,
  type DisclosureConfig,
  type RuleOutcome,
  type StoryContext,
} from "./influencer";
import { vid001, vid002, vid003, videoDisclosures, type ReelsContext } from "./video";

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
    title: outcome.title ?? rule.title,
    message,
    article: rule.article,
    interpretation: rule.interpretation,
    box_2d: outcome.box_2d,
    time_s: outcome.time_s,
    measured: outcome.measured,
    quotes: outcome.quotes,
    precedentIds: outcome.status === "fail" || outcome.status === "warn" ? rule.precedentIds : [],
  };
}

/** Story rules in evaluation order (shown as the checklist before results arrive). CLM_000 stands for every CLM_* rule. */
export const STORY_RULE_IDS = ["INF_001", "INF_002", "INF_003", "INF_004", "INF_005", "INF_006", "CLM_000"] as const;

/** The CLM_* category rules and list templates from data/rules.json; statuses come only from params.status. */
export function claimsConfig(): Omit<ClaimsConfig, "formatQuote" | "passKey"> {
  const summary = getRule("CLM_000");
  const rules: ClaimRule[] = (rulesData.rules as unknown as RuleDef[])
    .filter((r) => r.package === "claims" && typeof r.params.category === "string")
    .map((r) => ({
      id: r.id,
      category: r.params.category as string,
      status: r.params.status === "fail" ? "fail" : "warn",
      visualFlag: typeof r.params.visualFlag === "string" ? r.params.visualFlag : undefined,
    }));
  return {
    rules,
    maxQuotes: summary.params.maxQuotes as number,
    listMany: summary.messages.list_many,
    listMore: summary.messages.list_more,
  };
}

function boxesTouch(a: Box2D, b: Box2D): boolean {
  return a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
}

/**
 * Risky claims written in the image (CLM_*), each row pointing at the box of its first quote.
 * CLM_DENIAL also gets the lines code finds ("reklam falan değil", lib/rules/influencer.ts adDenials)
 * unless AI Agent already tagged the same spot; the row says when the line sits under Instagram's UI.
 */
export function storyClaimOutcomes(facts: StoryContext["facts"], caption = "", zones: Zone[] = []) {
  const fromAgent: ClaimItem[] = facts.claims.map((c) => ({ quote: c.quote, category: c.category, box_2d: c.box_2d }));
  const tagged = fromAgent.filter((c) => c.category === AD_DENIAL);
  const found: ClaimItem[] = adDenials(facts, caption, disclosureConfig())
    .filter((d) => !d.box_2d || !tagged.some((c) => c.box_2d && boxesTouch(c.box_2d, d.box_2d!)))
    .map((d) => ({ quote: d.quote, category: AD_DENIAL, box_2d: d.box_2d }));
  const outcomes = claimOutcomes([...fromAgent, ...found], facts.visual_flags, {
    ...claimsConfig(),
    formatQuote: (item) => `“${item.quote}”`,
    passKey: "pass",
  });
  const maxOverlap = (getRule("INF_005").params as { maxOverlapRatio: number }).maxOverlapRatio;
  return outcomes.map((o) => {
    if (o.ruleId !== "CLM_DENIAL") return o;
    const hidden = (o.quotes ?? [])
      .map((q) => (q.box_2d ? worstOverlap(q.box_2d, zones) : null))
      .find((w) => w && w.ratio > maxOverlap);
    if (!hidden) return o;
    const parts = o.parts.map((p) =>
      p.key === "found" ? { key: "found_hidden", params: { ...p.params, zone: hidden.zone.name } } : p,
    );
    return { ...o, parts };
  });
}

/** Claim category of CLM_DENIAL (data/claim-categories.json). */
const AD_DENIAL = "ad_denial";

/** Runs every story rule. INF_004 needs ctx.contrastByBox from the browser; until then it is "na". */
export function evaluateStory(ctx: StoryContext): Violation[] {
  // One definition of "disclosure word" (INF_001's params) is shared by every rule that looks for it.
  const inf001Params = getRule("INF_001").params as Parameters<typeof inf001>[1];
  const disclosure = disclosureConfig();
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
    ...storyClaimOutcomes(ctx.facts, ctx.caption, zones),
  ];
  return outcomes.map(toViolation);
}

function disclosureConfig(): DisclosureConfig {
  const p = getRule("INF_001").params as DisclosureConfig;
  return {
    disclosureWords: p.disclosureWords,
    excludedPrefixes: p.excludedPrefixes,
    negations: p.negations,
    negationFillers: p.negationFillers,
    maxFillers: p.maxFillers,
  };
}

/** The first on-screen disclosure in a video: VID_001 judges it, INF_004/INF_005 measure it. */
export function firstVideoDisclosure(facts: ReelsFacts): OnscreenText | undefined {
  return videoDisclosures(facts, disclosureConfig())[0];
}

/** Reels rules in evaluation order (shown as the checklist before results arrive). */
export const REELS_RULE_IDS = ["VID_001", "INF_004", "INF_005", "VID_002", "CLM_000"] as const;

/**
 * Runs every Reels rule (spec §7). INF_004/INF_005 judge the first on-screen disclosure, the one VID_001
 * judges, against Instagram's Reels UI zones; INF_004 needs ctx.contrastByBox measured on the video frame.
 */
export function evaluateReels(ctx: ReelsContext): Violation[] {
  const inf001Params = getRule("INF_001").params as Parameters<typeof inf001>[1];
  const disclosure = disclosureConfig();
  const vid001Params = getRule("VID_001").params as { maxStartSec: number; minVisibleSec: number };
  const inf004Params = getRule("INF_004").params as { minContrast: number; minHeightRatio: number };
  const inf005Params = getRule("INF_005").params as { maxOverlapRatio: number; reelsUiZones: keyof typeof uiZones };
  const zones = uiZones[inf005Params.reelsUiZones] as Zone[];

  // The story rules INF_004/INF_005 run unchanged on the first disclosure, as a one-text "image".
  const first = firstVideoDisclosure(ctx.facts);
  const frame: StoryContext = {
    facts: {
      texts: first ? [{ content: first.content, box_2d: first.box_2d, kind: "other" }] : [],
      brands_visible: [],
      claims: [],
      visual_flags: [],
    },
    brandName: ctx.brandName,
    handle: ctx.handle,
    caption: "",
    contrastByBox: ctx.contrastByBox,
  };
  // Points the finding at the disclosure's second; "no disclosure" is worded for a video.
  const atFirst = (o: RuleOutcome): RuleOutcome =>
    !first
      ? { ...o, parts: o.parts.map((p) => (p.key === "na_nodisclosure" ? { key: "na_nodisclosure_video" } : p)) }
      : o.status === "na"
        ? o
        : { ...o, time_s: first.start_s };

  const outcomes = [
    vid001(ctx, { ...disclosure, insufficientTags: inf001Params.insufficientTags, ...vid001Params }),
    atFirst(inf004(frame, { ...disclosure, ...inf004Params })),
    atFirst(inf005(frame, { ...disclosure, maxOverlapRatio: inf005Params.maxOverlapRatio, zones })),
    ...reelsCaptionOutcomes(ctx, inf001Params, disclosure),
    vid002(ctx),
    ...vid003(ctx, claimsConfig(), reelsDenials(ctx.facts)),
  ];
  return outcomes.map(toViolation);
}

/** Rule ids the Reels caption adds to the checklist when a caption is given. */
export const REELS_CAPTION_RULE_IDS = ["INF_001", "INF_002", "INF_003", "INF_006"] as const;

/**
 * Reels caption (optional): the disclosure must be in it (INF_001), first among the tags (INF_003) and
 * before "...devamı" (INF_006). The advertiser's name (INF_002) may be in the caption or on screen.
 * No caption → no rows, so a Reels without one is judged as before.
 */
function reelsCaptionOutcomes(
  ctx: ReelsContext,
  inf001Params: Parameters<typeof inf001>[1],
  disclosure: DisclosureConfig,
): RuleOutcome[] {
  const caption = ctx.caption?.trim() ?? "";
  if (!caption) return [];
  const empty = { texts: [], brands_visible: [], claims: [], visual_flags: [] };
  const base: StoryContext = { facts: empty, brandName: ctx.brandName, handle: ctx.handle, caption, captionOnly: true };
  const onScreen: StoryContext = {
    ...base,
    facts: { ...empty, texts: ctx.facts.onscreen_texts.map((o) => ({ content: o.content, box_2d: o.box_2d, kind: "other" as const })) },
  };
  const inf006Params = getRule("INF_006").params as { captionVisibleChars: number; captionVisibleLines: number };
  // Rows about the caption point at no spot in the video.
  const noBox = (o: RuleOutcome): RuleOutcome => ({ ...o, box_2d: undefined });
  return [
    inf001(base, inf001Params),
    noBox(inf002(onScreen, getRule("INF_002").params as Parameters<typeof inf002>[1])),
    inf003(base, disclosure),
    inf006(base, { ...disclosure, ...inf006Params }),
  ];
}

/**
 * On-screen Reels texts that deny the ad ("reklam değil"). Overlays on screen together are read together,
 * as videoDisclosures does ("#reklam" + "değil"). Skipped when AI Agent tagged the same words as ad_denial.
 */
function reelsDenials(facts: ReelsFacts): ClaimItem[] {
  const cfg = disclosureConfig();
  const tagged = facts.claims.filter((c) => c.category === AD_DENIAL).map((c) => foldTr(c.quote));
  const all = facts.onscreen_texts;
  const found = new Map<string, ClaimItem>();
  for (const o of all) {
    const together = all.filter((x) => x.start_s < o.end_s && o.start_s < x.end_s);
    const texts: StoryText[] = together.map((x) => ({ content: x.content, box_2d: x.box_2d, kind: "other" }));
    for (const d of adDenials({ texts, brands_visible: [], claims: [], visual_flags: [] }, "", cfg)) {
      const start = Math.min(...d.texts.map((t) => together[texts.indexOf(t)].start_s));
      const said = foldTr(d.quote.replace(/…$/, ""));
      if (tagged.some((q) => q.includes(said) || said.includes(q))) continue;
      found.set(d.quote, { quote: d.quote, category: AD_DENIAL, time_s: start });
    }
  }
  return [...found.values()];
}

const ORDER = { fail: 0, warn: 1, pass: 2, na: 3 } as const;

export function summarize(violations: Violation[]) {
  const count = { fail: 0, warn: 0, pass: 0, na: 0 };
  for (const v of violations) count[v.status]++;
  const sorted = [...violations].sort((a, b) => ORDER[a.status] - ORDER[b.status]);
  return { count, sorted, ok: count.fail === 0 && count.warn === 0 };
}
