import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { inputTokens, parseReelsFacts, parseStoryFacts } = await import("@/lib/ai-agent");

const text = { content: "Merhaba", box_2d: [10, 10, 20, 20], kind: "other" };

describe("parseStoryFacts: claims and visual flags", () => {
  it("returns empty arrays when the fields are missing (older recordings)", () => {
    expect(parseStoryFacts({ texts: [text], brands_visible: [] })).toEqual({
      texts: [text],
      brands_visible: [],
      claims: [],
      visual_flags: [],
      subjects: [],
    });
  });

  it("keeps faces and products with a valid box, drops anything else", () => {
    const f = parseStoryFacts({
      texts: [],
      brands_visible: [],
      subjects: [
        { kind: "face", box_2d: [100, 200, 400, 600] },
        { kind: "product", box_2d: [500, 300, 900, 200] },
        { kind: "cat", box_2d: [0, 0, 10, 10] },
        { kind: "face", box_2d: [1, 2] },
      ],
    });
    expect(f.subjects).toEqual([
      { kind: "face", box_2d: [100, 200, 400, 600] },
      { kind: "product", box_2d: [500, 200, 900, 300] },
    ]);
  });

  it("returns empty arrays when the fields are broken", () => {
    const f = parseStoryFacts({ texts: [], brands_visible: [], claims: "x", visual_flags: { a: 1 } });
    expect(f.claims).toEqual([]);
    expect(f.visual_flags).toEqual([]);
  });

  it("keeps valid claims, normalizes boxes, drops unknown categories, empty quotes, bad boxes and repeats", () => {
    const f = parseStoryFacts({
      texts: [],
      brands_visible: [],
      claims: [
        { quote: " %100 doğal ", box_2d: [820, 900, 780, 300], category: "absolute_natural" },
        { quote: "%100 doğal", box_2d: [780, 300, 820, 900], category: "absolute_natural" },
        { quote: "Uydurma", box_2d: [1, 2, 3, 4], category: "other_risk" },
        { quote: "Yasa dışı", box_2d: [1, 2, 3, 4], category: "illegal_gambling" },
        { quote: "", box_2d: [1, 2, 3, 4], category: "absolute_result" },
        { quote: "Kutusuz", box_2d: [1, 2], category: "absolute_result" },
        null,
      ],
      visual_flags: ["gambling_ui", "made_up", 3, "gambling_ui"],
    });
    expect(f.claims).toEqual([{ quote: "%100 doğal", box_2d: [780, 300, 820, 900], category: "absolute_natural" }]);
    expect(f.visual_flags).toEqual(["gambling_ui"]);
  });
});

describe("parseReelsFacts: claim categories", () => {
  it("drops claims whose category is not in data/claim-categories.json", () => {
    const f = parseReelsFacts({
      duration_s: 20,
      onscreen_texts: [],
      spoken_disclosure: { present: false },
      claims: [
        { t: 3, quote: "kokusu güzel", category: "other" },
        { t: 5, quote: "dermatoloğum önerdi", category: "professional_endorsement" },
      ],
    });
    expect(f.claims).toEqual([{ t: 5, quote: "dermatoloğum önerdi", category: "professional_endorsement" }]);
  });
});

describe("Reels transcript and input tokens", () => {
  it("keeps spoken lines in order, drops broken ones; old recordings without a transcript get []", () => {
    const f = parseReelsFacts({
      duration_s: 9.5,
      transcript: [{ t: 4, text: " İki haftada yok oldu. " }, { t: 0, text: "Merhaba" }, { t: "x", text: "bozuk" }, { t: 2, text: "" }],
    });
    expect(f.transcript).toEqual([
      { t: 0, text: "Merhaba" },
      { t: 4, text: "İki haftada yok oldu." },
    ]);
    expect(parseReelsFacts({ duration_s: 5 }).transcript).toEqual([]);
  });

  it("sums AI Agent's token counts by modality", () => {
    expect(inputTokens([{ modality: "TEXT", tokenCount: 112 }, { modality: "VIDEO", tokenCount: 910 }, { modality: "AUDIO", tokenCount: 304 }])).toEqual({
      video: 910,
      audio: 304,
      image: 0,
      text: 112,
    });
    expect(inputTokens(undefined)).toBeUndefined();
  });
});
