import { fillTemplate, getRule } from "./rules/config";
import { clockAt } from "./rules/video";
import { normalizeHandle } from "./turkish";
import type { Box2D, StoryText, Violation } from "./types";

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
  const h = handle.trim().replace(/^@+/, "");
  const brand = brandName.trim();
  const line = h ? `Reklam · @${h} tarafından sağlandı.` : brand ? `Reklam · ${brand}` : "Reklam";
  if (normalizeHandle(text).startsWith(normalizeHandle(line))) return caption;
  return `${line}\n${text}`;
}

export type LabelLayout = {
  /** Pill rectangle in pixels. */
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  paddingX: number;
};

/** Where the label goes: x 4%, y 13% (just below Instagram's top bar), text ~3% of the height. */
export const LABEL = { x: 0.04, y: 0.13, fontRatio: 0.03, maxWidthRatio: 0.92, heightFactor: 1.55 } as const;

/**
 * Lays out the label for an image of the given size. `textWidthAt100` is the label text's width at a
 * 100px font (from canvas measureText); long labels shrink to fit 92% of the width.
 */
export function labelLayout(width: number, height: number, textWidthAt100: number): LabelLayout {
  let fontSize = height * LABEL.fontRatio;
  let paddingX = fontSize * 0.6;
  const maxWidth = width * LABEL.maxWidthRatio;
  const widthFor = (f: number, p: number) => (textWidthAt100 * f) / 100 + 2 * p;
  if (widthFor(fontSize, paddingX) > maxWidth) {
    fontSize = maxWidth / (textWidthAt100 / 100 + 1.2); // padding is 0.6 × font on each side
    paddingX = fontSize * 0.6;
  }
  return {
    x: width * LABEL.x,
    y: height * LABEL.y,
    width: widthFor(fontSize, paddingX),
    height: fontSize * LABEL.heightFactor,
    fontSize,
    paddingX,
  };
}

/**
 * The label as a fact, for demo mode only (when Gemini cannot be reached): the text box CheckAd
 * drew, in Gemini's 0–1000 coordinates. Live mode always re-reads the new image with Gemini.
 */
export function labelAsFact(layout: LabelLayout, width: number, height: number, text: string): StoryText {
  const capHeight = layout.fontSize * 0.75;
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

const SUGGESTION_ORDER = ["VID_001", "INF_004", "INF_005", "VID_002", "VID_003"];

/**
 * Reels fixes (spec §9): the video is not edited; each failing or risky rule gets one suggestion,
 * worded from the "fix" templates in data/rules.json. The label is the same one CheckAd draws on a
 * story, so following the advice also satisfies INF_002.
 */
export function reelsSuggestions(violations: Violation[], brandName: string, handle: string): Suggestion[] {
  const label = disclosureLabelText(brandName, handle) ?? "Reklam";
  const brand = brandName.trim() || (handle.trim() ? `@${handle.trim().replace(/^@+/, "")}` : "Reklam veren");
  const vid001 = getRule("VID_001").params as { maxStartSec: number; minVisibleSec: number };

  const problems = violations
    .filter((v) => v.status === "fail" || v.status === "warn")
    .sort(
      (a, b) =>
        SUGGESTION_ORDER.indexOf(a.ruleId) - SUGGESTION_ORDER.indexOf(b.ruleId) || (a.time_s ?? 0) - (b.time_s ?? 0),
    );

  const out: Suggestion[] = [];
  for (const v of problems) {
    const template = getRule(v.ruleId).messages.fix;
    if (!template) continue;
    const params: Record<string, string | number> = {
      label,
      brand,
      max: vid001.maxStartSec,
      min: vid001.minVisibleSec,
      zone: String(v.measured?.zone ?? ""),
    };
    if (v.ruleId === "VID_003") {
      params.atKi = clockAt(v.time_s ?? 0, true);
      params.quote = String(v.measured?.quote ?? "");
    }
    out.push({
      ruleId: v.ruleId,
      text: fillTemplate(template, params),
      time_s: v.ruleId === "VID_001" ? 0 : v.time_s,
    });
  }
  return out;
}
