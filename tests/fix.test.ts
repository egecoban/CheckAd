import { describe, expect, it } from "vitest";
import { disclosureLabelText, fixCaption, labelAsFact, labelLayout, LABEL, labelFitsOneLine, splitLabel, textObstacles, type LabelObstacle } from "@/lib/fix";

const text = (box_2d: Box2D): LabelObstacle => ({ kind: "text", box_2d });
import { evaluateStory, summarize } from "@/lib/rules/engine";
import { boxKey } from "@/lib/pixel";
import type { Box2D, StoryText } from "@/lib/types";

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
  it("moves down past the story's own text instead of covering it", () => {
    // The user's serum story: text from the top down to ~32%, more text from ~64% on.
    const texts: Box2D[] = [
      [95, 150, 135, 850], // Yeni serum favorim
      [155, 80, 225, 920], // Sadece 2 haftadır kullanıyorum…
      [250, 60, 320, 940], // Botoks etkisiyle…
      [700, 60, 800, 940], // Sivilce, akne…
      [810, 80, 880, 920], // Eczacımın özel önerisi…
    ];
    const l = labelLayout(900, 1600, 1200, texts.map(text));
    const box = labelAsFact(l, 900, 1600, "Reklam · Lumi Cosmetics").box_2d;
    for (const t of texts) expect(box[2] < t[0] || box[0] > t[2] || box[3] < t[1] || box[1] > t[3]).toBe(true);
    expect(l.y / 1600).toBeGreaterThan(0.32);
    expect(l.y / 1600).toBeLessThan(0.4); // the highest free spot, not anywhere free
  });
  it("stays at the default spot when nothing is in the way", () => {
    const l = labelLayout(900, 1600, 1200, [text([700, 100, 740, 900])]);
    expect([l.x, l.y]).toEqual([36, 208]);
  });
  it("stays above Instagram's bottom bar even when the story is full of text", () => {
    const l = labelLayout(900, 1600, 1200, [text([0, 0, 1000, 1000])]);
    expect((l.y + l.height) / 1600).toBeLessThanOrEqual(0.88);
    expect(l.y / 1600).toBeGreaterThanOrEqual(0.13);
  });
  it("does not cover a face or a product either", () => {
    const obstacles: LabelObstacle[] = [
      { kind: "face", box_2d: [120, 0, 420, 1000] },
      { kind: "product", box_2d: [430, 0, 600, 1000] },
    ];
    const l = labelLayout(900, 1600, 1200, obstacles);
    expect(l.y / 1600).toBeGreaterThan(0.6);
    expect(l.fontSize / 1600).toBeCloseTo(LABEL.fontRatio);
  });
  it("shrinks the label to fit a gap too narrow for the default size", () => {
    // Free band between two blocks of text: too low for the 3% font (4.65% pill + 1% gap each side).
    const between: LabelObstacle[] = [text([0, 0, 300, 1000]), text([364, 0, 1000, 1000])];
    const l = labelLayout(900, 1600, 1200, between);
    expect(l.fontSize / 1600).toBeLessThan(LABEL.fontRatio);
    expect(l.fontSize / 1600).toBeGreaterThanOrEqual(Math.min(...LABEL.fontRatios));
    const top = l.y / 1600;
    expect(top).toBeGreaterThanOrEqual(0.31 - 1e-9);
    expect(top + l.height / 1600).toBeLessThanOrEqual(0.354 + 1e-9);
    // Every size still passes INF_004 as Gemini measures it (glyph box ≈ 64% of the font size).
    for (const r of LABEL.fontRatios) expect(r * 0.64).toBeGreaterThanOrEqual(0.015 * 1.05);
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

describe("labelLayout: tags and long labels (review 2026-12-05)", () => {
  const W = 1080;
  const H = 1920;

  it("stays above the first #tag/@mention so INF_003 reads the disclosure first", () => {
    const obstacles = textObstacles([
      { content: "#işbirliği", box_2d: [140, 0, 200, 1000], kind: "hashtag" },
    ]);
    expect(obstacles[0].kind).toBe("tag");
    const l = labelLayout(W, H, 1200, obstacles);
    expect(l.y).toBe(H * LABEL.y);
  });

  it("goes below plain text but not below a lower tag", () => {
    const l = labelLayout(W, H, 1200, [
      ...textObstacles([{ content: "Yeni serum", box_2d: [120, 0, 300, 1000], kind: "other" }]),
      ...textObstacles([{ content: "@lumi", box_2d: [600, 0, 640, 1000], kind: "mention" }]),
    ]);
    expect(l.y / H).toBeGreaterThan(0.3);
    expect((l.y + l.height) / H).toBeLessThan(0.6);
  });

  it("splits a label too long for one line instead of shrinking below the readable size", () => {
    const text = "Reklam · @demo_icerik tarafından sağlandı";
    const wide = text.length * 60; // ~60px per char at a 100px bold font
    expect(labelFitsOneLine(W, H, wide)).toBe(false);
    const [a, b] = splitLabel(text);
    expect(`${a} ${b}`).toBe(text);
    const l = labelLayout(W, H, [a.length * 60, b.length * 60]);
    expect(l.lines).toBe(2);
    expect(l.fontSize / H).toBeGreaterThanOrEqual(LABEL.fontRatios[LABEL.fontRatios.length - 1] - 1e-9);
    expect(l.x + l.width).toBeLessThanOrEqual(W);
  });
});
