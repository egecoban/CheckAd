import type { ClaimCategory } from "../claim-categories";
import { foldTr, numberLocative, tokenize } from "../turkish";
import type { OnscreenText, ReelsFacts } from "../types";
import { textHasDisclosure, type DisclosureConfig, type MessagePart, type RuleOutcome } from "./influencer";

/**
 * Video rules (spec §7: VID_001–VID_003). Pure functions: Reels facts in, outcome out.
 * They return message KEYS and params; the Turkish text lives in data/rules.json.
 */

export type ReelsContext = {
  facts: ReelsFacts;
  /** Advertiser name as typed by the user (used by fix suggestions, not by VID rules). */
  brandName: string;
  handle: string;
  /**
   * Contrast measured in the browser on the video frame at the first disclosure's start_s (key: boxKey).
   * Undefined until the measurement has run.
   */
  contrastByBox?: Record<string, number>;
};

const decimal = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 1 });

/** 7.2 → "0:07" (like a video player: whole seconds, rounded down). */
export function clock(s: number): string {
  const whole = Math.max(0, Math.floor(s + 1e-6));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/**
 * Time with the Turkish locative suffix, read the way the clock is said aloud:
 * 7.2 → "0:07'de", 14 → "0:14'te", 60 → "1:00'de". With `ki`: "0:07'deki".
 */
export function clockAt(s: number, ki = false): string {
  const whole = Math.max(0, Math.floor(s + 1e-6));
  const sec = whole % 60;
  const spoken = sec === 0 && whole >= 60 ? Math.floor(whole / 60) : sec;
  return `${clock(s)}'${numberLocative(spoken)}${ki ? "ki" : ""}`;
}

/** On-screen texts that contain "Reklam"/"Tanıtım", earliest first (same definition as INF_001). */
export function videoDisclosures(facts: ReelsFacts, cfg: DisclosureConfig): OnscreenText[] {
  return facts.onscreen_texts
    .filter((t) => textHasDisclosure(t.content, cfg))
    .sort((a, b) => a.start_s - b.start_s);
}

/** On-screen texts with a tag that looks like a disclosure but is not one (#işbirliği, #ad…), earliest first. */
export function videoInsufficientTags(facts: ReelsFacts, insufficientTags: string[]): { text: OnscreenText; tag: string }[] {
  const weak = new Set(insufficientTags.map(foldTr));
  return facts.onscreen_texts
    .flatMap((text) =>
      tokenize(text.content)
        .filter((t) => t.prefix === "#" && weak.has(foldTr(t.raw)))
        .map((t) => ({ text, tag: t.raw })),
    )
    .sort((a, b) => a.text.start_s - b.text.start_s);
}

/**
 * VID_001: the first on-screen disclosure must appear within `maxStartSec` and stay at least
 * `minVisibleSec` (its end_s − start_s). No disclosure at all also fails; a look-alike tag such as
 * "#işbirliği" is named in the message and marked on the timeline.
 */
export function vid001(
  ctx: ReelsContext,
  params: DisclosureConfig & { insufficientTags: string[]; maxStartSec: number; minVisibleSec: number },
): RuleOutcome {
  const first = videoDisclosures(ctx.facts, params)[0];

  if (!first) {
    const weak = videoInsufficientTags(ctx.facts, params.insufficientTags);
    const parts: MessagePart[] = [{ key: "fail_none" }];
    if (weak.length) {
      const tags = [...new Set(weak.map((w) => w.tag))].map((t) => `"${t}"`).join(", ");
      parts.push({ key: "insufficient", params: { tags, at: clockAt(weak[0].text.start_s) } });
    }
    return {
      ruleId: "VID_001",
      status: "fail",
      parts,
      box_2d: weak[0]?.text.box_2d,
      time_s: weak[0]?.text.start_s,
      measured: { reason: "none" },
    };
  }

  const visible = Math.round((first.end_s - first.start_s) * 10) / 10;
  const fmt = {
    found: first.content,
    start: decimal.format(first.start_s),
    visible: decimal.format(visible),
    max: decimal.format(params.maxStartSec),
    min: decimal.format(params.minVisibleSec),
  };
  const late = first.start_s > params.maxStartSec + 1e-9;
  const short = visible < params.minVisibleSec - 1e-9;
  const parts: MessagePart[] = [];
  if (late) parts.push({ key: "fail_late", params: fmt });
  if (short) parts.push({ key: "fail_short", params: fmt });

  return {
    ruleId: "VID_001",
    status: parts.length ? "fail" : "pass",
    parts: parts.length ? parts : [{ key: "pass", params: fmt }],
    box_2d: first.box_2d,
    time_s: first.start_s,
    measured: { reason: late ? "late" : short ? "short" : "ok", startSec: first.start_s, visibleSec: visible },
  };
}

/** VID_002: the disclosure should also be spoken. Mandatory only for audio-only posts, so a video gets `warn`. */
export function vid002(ctx: ReelsContext): RuleOutcome {
  const spoken = ctx.facts.spoken_disclosure;
  if (spoken.present) {
    return {
      ruleId: "VID_002",
      status: "pass",
      parts: [
        {
          key: "pass",
          params: { at: clockAt(spoken.start_s ?? 0), quote: spoken.quote ?? "" },
        },
      ],
      time_s: spoken.start_s ?? undefined,
    };
  }
  return { ruleId: "VID_002", status: "warn", parts: [{ key: "warn_none" }] };
}

/**
 * VID_003: one outcome per risky spoken claim, at the category's risk (warn/fail), so each row can jump
 * to its second. Claims whose category is not risky are not listed; with none left, one `pass`.
 * The rule never says a claim is unlawful: the message recommends legal review.
 */
export function vid003(ctx: ReelsContext, categories: ClaimCategory[]): RuleOutcome[] {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const risky = ctx.facts.claims
    .map((claim) => ({ claim, category: byId.get(claim.category) }))
    .filter(
      (x): x is { claim: typeof x.claim; category: ClaimCategory } =>
        !!x.category && (x.category.risk === "warn" || x.category.risk === "fail"),
    )
    .sort((a, b) => a.claim.t - b.claim.t);

  if (risky.length === 0) return [{ ruleId: "VID_003", status: "pass", parts: [{ key: "pass" }] }];

  return risky.map(({ claim, category }) => ({
    ruleId: "VID_003",
    status: category.risk,
    title: category.label,
    parts: [
      {
        key: category.risk,
        params: { at: clockAt(claim.t), quote: claim.quote, label: category.label },
      },
    ],
    time_s: claim.t,
    measured: { category: category.id, quote: claim.quote },
  }));
}
