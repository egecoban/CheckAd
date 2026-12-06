import uiZones from "@/data/ui-zones.json";
import { boxToRect } from "./box";
import { fillTemplate, getRule } from "./rules/config";
import { clockAt } from "./rules/video";
import { normalizeHandle } from "./turkish";
import type { Box2D, StoryText, SubjectKind, Violation } from "./types";

/**
 * Fix suggestions (spec §9). Pure helpers; the canvas drawing lives in lib/fix-canvas.ts.
 */

/**
 * Text of the label put on the story. The advertiser's name satisfies INF_002 on its own; without
 * a name, the regulation's "@handle tarafından sağlandı" phrasing does. Null when neither is known.
 */
export function disclosureLabelText(brandName: string, handle: string): string | null {
  const brand = brandName.trim();
  const h = handle.trim().replace(/^@+/, "");
  if (brand) return `Reklam · ${brand}`;
  if (h) return `Reklam · @${h} tarafından sağlandı`;
  return null;
}

/**
 * Caption with the disclosure first (INF_001/003/006): "Reklam · @handle tarafından sağlandı." on its
 * own first line, the original text after it. Returns the caption unchanged when it is empty or
 * already starts with that line.
 */
export function fixCaption(caption: string, brandName: string, handle: string): string {
  const text = caption.trim();
  if (!text) return caption;
  const line = captionLine(brandName, handle);
  if (normalizeHandle(text).startsWith(normalizeHandle(line))) return caption;
  return `${line}\n${text}`;
}

/** The caption's first line that satisfies INF_001/002/003/006: "Reklam · @handle tarafından sağlandı." */
export function captionLine(brandName: string, handle: string): string {
  const h = handle.trim().replace(/^@+/, "");
  const brand = brandName.trim();
  return h ? `Reklam · @${h} tarafından sağlandı.` : brand ? `Reklam · ${brand}` : "Reklam";
}

export type LabelLayout = {
  /** Pill rectangle in pixels. */
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  paddingX: number;
  /** Text lines (1, or 2 when one line would not fit at the smallest size). */
  lines: number;
};

/**
 * Where the label goes by default: x 4%, y 13% (just below Instagram's top bar), text ~3% of the height.
 * `fontRatios`: text sizes tried, largest first, when the default size has no free spot. AI Agent's tight
 * box around the label's glyphs is ~64% of the font size (measured 2026-12-05: a 2.2% font read as 1.4%),
 * so the smallest size, 2.6%, still reads as ~1.66% and clears INF_004's 1.5% (minHeightRatio).
 * `gap`: free space kept around the story's own text and subjects (share of the height).
 */
export const LABEL = {
  x: 0.04,
  y: 0.13,
  fontRatio: 0.03,
  fontRatios: [0.03, 0.028, 0.026],
  maxWidthRatio: 0.92,
  heightFactor: 1.55,
  /** Distance between the two lines' centres, as a share of the font size. */
  lineHeight: 1.2,
  gap: 0.01,
} as const;

/** Top of Instagram's bottom bar (data/ui-zones.json): the label must end above it. */
const BOTTOM_UI = Math.min(...uiZones.instagram_story.filter((z) => z.y > 0.5).map((z) => z.y));

/**
 * Something on the story the label should not cover. "tag": text with a #hashtag or @mention; the label
 * must also stay above it, since INF_003 wants the disclosure read before the other tags.
 */
export type LabelObstacle = { kind: "text" | "tag" | SubjectKind; box_2d: Box2D };

/** When every spot covers something: covering text is worst, then the product (the brand wants it seen), then the edge of a face box (it includes hair and neck). */
const COVER_WEIGHT: Record<LabelObstacle["kind"], number> = { text: 10, tag: 10, product: 4, face: 2 };

/** The story's text as obstacles; texts with a #hashtag or @mention are "tag". */
export function textObstacles(texts: StoryText[]): LabelObstacle[] {
  return texts.map((t) => ({
    kind: t.kind === "hashtag" || t.kind === "mention" || /(^|\s)[#@]\S/.test(t.content) ? "tag" : "text",
    box_2d: t.box_2d,
  }));
}

/** Whether a label `textWidthAt100` wide fits on one line at the smallest size (else split it in two). */
export function labelFitsOneLine(width: number, height: number, textWidthAt100: number): boolean {
  const font = height * LABEL.fontRatios[LABEL.fontRatios.length - 1];
  return (textWidthAt100 * font) / 100 + 1.2 * font <= width * LABEL.maxWidthRatio;
}

/** Splits a label into two lines of about equal length, at a space (for labels too long for one line). */
export function splitLabel(text: string): [string, string] {
  const spaces = [...text.matchAll(/ /g)].map((m) => m.index!);
  if (!spaces.length) return [text, ""];
  const mid = text.length / 2;
  const at = spaces.reduce((a, b) => (Math.abs(b - mid) < Math.abs(a - mid) ? b : a));
  return [text.slice(0, at), text.slice(at + 1)];
}

/**
 * Lays out the label for an image of the given size. `textWidthAt100` is the label text's width at a
 * 100px font (from canvas measureText), one value per line; labels too wide shrink to fit 92% of the width.
 *
 * `obstacles`: the story's own text, faces and products (AI Agent's 0–1000 coordinates). For each size in
 * LABEL.fontRatios (largest first) the label scans down from y 13%, trying left, centre and right at each
 * height, and takes the first spot that covers none of them while staying between Instagram's top and
 * bottom bars: as large as fits, as high as possible, so it is read at once. If no size has a free spot,
 * it goes where it covers least (text weighs most), at the largest size with that cost.
 */
export function labelLayout(
  width: number,
  height: number,
  textWidthAt100: number | number[],
  obstacles: LabelObstacle[] = [],
): LabelLayout {
  const widths = Array.isArray(textWidthAt100) ? textWidthAt100 : [textWidthAt100];
  const lineWidth = Math.max(...widths);
  const lines = widths.length;
  const pad = height * LABEL.gap;
  // INF_003: the label must be read before any #tag/@mention, so it stays above the highest one.
  const tagTops = obstacles.filter((o) => o.kind === "tag").map((o) => boxToRect(o.box_2d, width, height).y);
  const tagTop = tagTops.length ? Math.min(...tagTops) : Infinity;
  const blocks = obstacles.map((o) => {
    const r = boxToRect(o.box_2d, width, height);
    return { x: r.x - pad, y: r.y - pad, w: r.w + 2 * pad, h: r.h + 2 * pad, weight: COVER_WEIGHT[o.kind] };
  });
  const maxWidth = width * LABEL.maxWidthRatio;

  let best: (LabelLayout & { cost: number }) | null = null;
  for (const ratio of LABEL.fontRatios) {
    let fontSize = height * ratio;
    // Long labels shrink to fit; padding is 0.6 × font on each side.
    if ((lineWidth * fontSize) / 100 + 1.2 * fontSize > maxWidth) {
      fontSize = maxWidth / (lineWidth / 100 + 1.2);
    }
    const paddingX = fontSize * 0.6;
    const w = (lineWidth * fontSize) / 100 + 2 * paddingX;
    const h = fontSize * (LABEL.heightFactor + (lines - 1) * LABEL.lineHeight);
    const covered = (x: number, y: number) =>
      blocks.reduce((sum, r) => {
        const ox = Math.min(x + w, r.x + r.w) - Math.max(x, r.x);
        const oy = Math.min(y + h, r.y + r.h) - Math.max(y, r.y);
        return ox > 0 && oy > 0 ? sum + ox * oy * r.weight : sum;
      }, 0);

    const xs = [width * LABEL.x, (width - w) / 2, width * (1 - LABEL.x) - w];
    const top = height * LABEL.y;
    // Above the bottom bar and above the first tag; if that leaves no room, 13% (covering beats coming after it).
    const last = Math.max(top, Math.min(height * (BOTTOM_UI - LABEL.gap), tagTop - pad) - h);
    const step = height * 0.005;
    for (let y = top; y <= last + 1e-6; y += step) {
      for (const x of xs) {
        const cost = covered(x, y);
        const layout = { x, y, width: w, height: h, fontSize, paddingX, lines };
        if (cost === 0) return layout;
        // Cost per label area, so a smaller label is not favoured just for being smaller.
        const share = cost / (w * h);
        if (!best || share < best.cost) best = { ...layout, cost: share };
      }
    }
  }
  const { x, y, width: w, height: h, fontSize, paddingX } = best!;
  return { x, y, width: w, height: h, fontSize, paddingX, lines };
}

/**
 * The label as a fact, for demo mode only (when AI Agent cannot be reached): the text box CheckAd
 * drew, in AI Agent's 0–1000 coordinates. Live mode always re-reads the new image with AI Agent.
 */
export function labelAsFact(layout: LabelLayout, width: number, height: number, text: string): StoryText {
  const capHeight = layout.fontSize * (0.75 + (layout.lines - 1) * LABEL.lineHeight);
  const top = layout.y + (layout.height - capHeight) / 2;
  const box: Box2D = [
    Math.round((top / height) * 1000),
    Math.round(((layout.x + layout.paddingX) / width) * 1000),
    Math.round(((top + capHeight) / height) * 1000),
    Math.round(((layout.x + layout.width - layout.paddingX) / width) * 1000),
  ];
  return { content: text, box_2d: box, kind: "disclosure" };
}

export type Suggestion = {
  ruleId: string;
  text: string;
  /** Second in the video the suggestion is about, if any. */
  time_s?: number;
};

const SUGGESTION_ORDER = ["VID_001", "INF_004", "INF_005", "VID_002"];
const CAPTION_RULES = ["INF_001", "INF_002", "INF_003", "INF_006"];

/**
 * Reels fixes (spec §9): the video is not edited; each failing or risky rule gets one suggestion,
 * worded from the "fix" templates in data/rules.json. The label is the same one CheckAd draws on a
 * story, so following the advice also satisfies INF_002. Risky claims (CLM_*) come last, one per quote,
 * in video order.
 */
export function reelsSuggestions(violations: Violation[], brandName: string, handle: string): Suggestion[] {
  const label = disclosureLabelText(brandName, handle) ?? "Reklam";
  const brand = brandName.trim() || (handle.trim() ? `@${handle.trim().replace(/^@+/, "")}` : "Reklam veren");
  const vid001 = getRule("VID_001").params as { maxStartSec: number; minVisibleSec: number };
  const problems = violations.filter((v) => v.status === "fail" || v.status === "warn");

  const out: Suggestion[] = [];
  for (const v of problems
    .filter((p) => SUGGESTION_ORDER.includes(p.ruleId))
    .sort((a, b) => SUGGESTION_ORDER.indexOf(a.ruleId) - SUGGESTION_ORDER.indexOf(b.ruleId))) {
    const template = getRule(v.ruleId).messages.fix;
    if (!template) continue;
    out.push({
      ruleId: v.ruleId,
      text: fillTemplate(template, {
        label,
        brand,
        max: vid001.maxStartSec,
        min: vid001.minVisibleSec,
        zone: String(v.measured?.zone ?? ""),
      }),
      time_s: v.ruleId === "VID_001" ? 0 : v.time_s,
    });
  }

  // Caption rows (only there when a caption was given): one suggestion for all of them.
  const caption = problems.find((v) => CAPTION_RULES.includes(v.ruleId));
  if (caption) {
    out.push({
      ruleId: caption.ruleId,
      text: fillTemplate(getRule("INF_001").messages.fix_caption, { line: captionLine(brandName, handle) }),
    });
  }

  const claimFix = getRule("CLM_000").messages.fix_video;
  const claims = problems
    .filter((v) => getRule(v.ruleId).package === "claims")
    .flatMap((v) => (v.quotes ?? []).map((q) => ({ ruleId: v.ruleId, ...q })))
    .filter((q) => q.time_s !== undefined)
    .sort((a, b) => a.time_s! - b.time_s!);
  for (const q of claims) {
    out.push({
      ruleId: q.ruleId,
      text: fillTemplate(claimFix, { atKi: clockAt(q.time_s!, true), quote: q.quote }),
      time_s: q.time_s,
    });
  }
  return out;
}
