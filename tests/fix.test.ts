import { describe, expect, it } from "vitest";
import { disclosureLabelText, fixCaption, labelAsFact, labelLayout } from "@/lib/fix";
import { evaluateStory, summarize } from "@/lib/rules/engine";
import { boxKey } from "@/lib/pixel";
import type { StoryText } from "@/lib/types";

describe("disclosureLabelText", () => {
  it("uses the advertiser's name when known", () => {
    expect(disclosureLabelText(" Lumi Cosmetics ", "@lumicosmetics")).toBe("Reklam · Lumi Cosmetics");
  });
  it("falls back to the regulation's handle phrasing", () => {
    expect(disclosureLabelText("", "@@lumicosmetics")).toBe("Reklam · @lumicosmetics tarafından sağlandı");
  });
  it("returns null without name or handle", () => {
    expect(disclosureLabelText(" ", "")).toBeNull();
  });
});

describe("fixCaption", () => {
  it("puts the disclosure line first and keeps the original text", () => {
    expect(fixCaption("Yeni serumum 💜 #güzellik", "Lumi Cosmetics", "lumicosmetics")).toBe(
      "Reklam · @lumicosmetics tarafından sağlandı.\nYeni serumum 💜 #güzellik",
    );
  });
  it("leaves an empty caption alone", () => {
    expect(fixCaption("  ", "Lumi", "lumi")).toBe("  ");
  });
  it("is idempotent", () => {
    const once = fixCaption("Merhaba", "Lumi", "lumi");
    expect(fixCaption(once, "Lumi", "lumi")).toBe(once);
  });
  it("without a handle uses the brand name", () => {
    expect(fixCaption("Merhaba", "Lumi Cosmetics", "")).toBe("Reklam · Lumi Cosmetics\nMerhaba");
  });
});

describe("labelLayout", () => {
  it("places the label at x 4%, y 13% with text ~3% of the height", () => {
    const l = labelLayout(900, 1600, 1200);
    expect(l.x).toBeCloseTo(36);
    expect(l.y).toBeCloseTo(208);
    expect(l.fontSize).toBeCloseTo(48);
    expect(l.height / 1600).toBeGreaterThanOrEqual(0.03);
  });
  it("shrinks a long label to fit 92% of the width", () => {
    const l = labelLayout(900, 1600, 3000);
    expect(l.width).toBeLessThanOrEqual(900 * 0.92 + 1e-6);
    expect(l.x + l.width).toBeLessThan(900);
  });
});

describe("fixed story passes every image rule (demo-mode facts)", () => {
  it("bad demo story + CheckAd label → Yayına hazır", () => {
    const W = 900;
    const H = 1600;
    const text = "Reklam · Lumi Cosmetics";
    const label = labelAsFact(labelLayout(W, H, 1150), W, H, text);
    const bad: StoryText[] = [
      { content: "Yeni serum favorim", box_2d: [195, 150, 225, 850], kind: "other" },
      { content: "#işbirliği", box_2d: [890, 830, 905, 965], kind: "hashtag" },
    ];
    expect(label.box_2d[0]).toBeGreaterThan(110); // below Instagram's top bar
    const v = evaluateStory({
      facts: { texts: [label, ...bad], brands_visible: [], claims: [], visual_flags: [] },
      brandName: "Lumi Cosmetics",
      handle: "lumicosmetics",
      caption: "",
      contrastByBox: { [boxKey(label.box_2d)]: 9 },
    });
    expect(summarize(v).ok).toBe(true);
  });
});
