import { describe, expect, it } from "vitest";
import rulesData from "@/data/rules.json";
import { evaluateStory, summarize } from "@/lib/rules/engine";
import { claimFixes, templateBrand } from "@/lib/story-fix";
import type { Box2D, StoryClaim, StoryFacts, StoryText } from "@/lib/types";

const box = (row: number): Box2D => [row, 100, row + 30, 900];
const claim = (quote: string, category: string, row: number): StoryClaim => ({ quote, category, box_2d: box(row) });
const text = (content: string, b: Box2D): StoryText => ({ content, box_2d: b, kind: "other" });

function problems(facts: StoryFacts) {
  return summarize(evaluateStory({ facts, brandName: "Lumi Cosmetics", handle: "lumicosmetics", caption: "" })).sorted;
}

describe("rewrite templates (data/rules.json)", () => {
  it("every CLM category rule has a rewrite template that carries no verdict", () => {
    for (const r of rulesData.rules.filter((x) => x.package === "claims" && x.id !== "CLM_000")) {
      const rewrite = (r.params as { rewrite?: unknown }).rewrite;
      expect(typeof rewrite, r.id).toBe("string");
      expect(rewrite as string).not.toMatch(/\{(?!brand\})\w+\}/);
    }
  });
});

describe("claimFixes", () => {
  it("one fix per sentence, with its category's template and the text lines it covers", () => {
    const facts: StoryFacts = {
      texts: [text("İki haftada", [300, 120, 315, 600]), text("tamamen yok oldu!", [316, 120, 330, 700]), text("#öneri", [500, 100, 520, 300])],
      brands_visible: [],
      claims: [claim("İki haftada tamamen yok oldu!", "absolute_result", 300), claim("Kendi paramla aldım", "ad_denial", 700)],
      visual_flags: [],
    };
    const fixes = claimFixes(problems(facts), facts.texts, "Lumi Cosmetics");
    expect(fixes.map((f) => [f.quote, f.suggestion])).toEqual([
      ["Kendi paramla aldım", "Bu paylaşım Lumi Cosmetics ile işbirliğidir."],
      ["İki haftada tamamen yok oldu!", "Benim deneyimim; sonuçlar kişiden kişiye değişebilir."],
    ]);
    const result = fixes.find((f) => f.quote.startsWith("İki"))!;
    expect(result.lines).toEqual([facts.texts[0].box_2d, facts.texts[1].box_2d]);
    // No text line inside the sentence's box: the box itself is covered.
    expect(fixes[0].lines).toEqual([box(700)]);
  });

  it("a sentence in two categories gets one fix, the worse category's template", () => {
    const q = "Sedef hastalığını iyileştirdi, %100 doğal";
    const fixes = claimFixes(
      problems({ texts: [], brands_visible: [], claims: [claim(q, "absolute_natural", 400), claim(q, "health_treatment", 400)], visual_flags: [] }),
      [],
      "Lumi",
    );
    expect(fixes).toHaveLength(1);
    expect(fixes[0].ruleIds).toEqual(["CLM_TREATMENT", "CLM_NATURAL"]);
    expect(fixes[0].suggestion).toBe("Kendi bakım rutinimde kullanıyorum.");
  });

  it("gambling is removed (empty template); a gambling UI without a sentence has no fix", () => {
    const fixes = claimFixes(
      problems({ texts: [], brands_visible: [], claims: [claim("Slotta jackpot!", "gambling", 400)], visual_flags: [] }),
      [],
      "Lumi",
    );
    expect(fixes.map((f) => f.suggestion)).toEqual([""]);
    expect(claimFixes(problems({ texts: [], brands_visible: [], claims: [], visual_flags: ["gambling_ui"] }), [], "Lumi")).toEqual([]);
  });

  it("templateBrand: advertiser, else @handle", () => {
    expect(templateBrand(" Lumi ", "x")).toBe("Lumi");
    expect(templateBrand("", "@@lumi")).toBe("@lumi");
  });
});
