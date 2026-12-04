import { normalizeHandle } from "./turkish";
import type { Box2D, StoryText } from "./types";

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
