import { describe, expect, it } from "vitest";
import rulesData from "@/data/rules.json";
import { campaignInsights, campaignRisk, evidenceRule, influencerFeedback, needsLabel, withEvidence } from "@/lib/campaign/board";
import { evaluateStory } from "@/lib/rules/engine";
import type { Box2D, StoryClaim, StoryFacts, StoryText, Violation } from "@/lib/types";

const box = (row: number): Box2D => [row, 100, row + 30, 900];
const claim = (quote: string, category: string, row = 400): StoryClaim => ({ quote, category, box_2d: box(row) });
const label: StoryText = { content: "Reklam · Lumi Cosmetics", box_2d: [140, 40, 160, 500], kind: "disclosure" };
const brief = { brandName: "Lumi Cosmetics", handle: "lumicosmetics", caption: "" };

function story(claims: StoryClaim[] = [], disclosed = true): Violation[] {
  const facts: StoryFacts = { texts: disclosed ? [label] : [], brands_visible: [], claims, visual_flags: [] };
  return evaluateStory({ facts, ...brief, contrastByBox: { [label.box_2d.join(",")]: 9 } });
}

describe("evidence files", () => {
  it("only test, result, natural and expert claims can be backed by a document", () => {
    const ids = rulesData.rules.filter((r) => r.package === "claims" && r.id !== "CLM_000").map((r) => r.id);
    expect(ids.filter(evidenceRule).sort()).toEqual(["CLM_EXPERT", "CLM_NATURAL", "CLM_RESULT", "CLM_TEST"]);
  });

  it("a backed claim becomes pass with the evidence message; others are untouched", () => {
    const v = story([claim("Dermatolojik olarak test edildi", "unverified_test"), claim("Reklam değil", "ad_denial", 600)]);
    const out = withEvidence(v, { CLM_TEST: "test-raporu.pdf", CLM_DENIAL: "x.pdf" });
    const test = out.find((x) => x.ruleId === "CLM_TEST")!;
    expect(test.status).toBe("pass");
    expect(test.message).toContain("test-raporu.pdf");
    expect(test.message).toContain("“Dermatolojik olarak test edildi”");
    expect(test.message).toContain("hukuki inceleme önerilir");
    expect(out.find((x) => x.ruleId === "CLM_DENIAL")!.status).toBe("fail");
  });
});

describe("needsLabel", () => {
  // AI Agent's reading of a real story: “#REKLAM | @HerbaDoga_TR” at the top, readable.
  const tag: StoryText = { content: "#REKLAM", box_2d: [119, 197, 170, 391], kind: "hashtag" };
  const mention: StoryText = { content: "@HerbaDoga_TR", box_2d: [121, 438, 174, 806], kind: "mention" };
  const read = (texts: StoryText[], contrast = 9) =>
    evaluateStory({
      facts: { texts, brands_visible: [], claims: [], visual_flags: [] },
      ...brief,
      contrastByBox: Object.fromEntries(texts.map((t) => [t.box_2d.join(","), contrast])),
    });

  it("a readable “#REKLAM | @hesap” gets no second label; the influencer is asked for the brand name", () => {
    const v = read([tag, mention]);
    expect(v.find((x) => x.ruleId === "INF_001")!.status).toBe("pass");
    expect(v.find((x) => x.ruleId === "INF_002")!.status).not.toBe("pass");
    expect(needsLabel(v)).toBe(false);
    const text = influencerFeedback({ influencer: "@a", kind: "story", violations: v }, "Lumi Cosmetics", "lumicosmetics");
    expect(text).not.toContain("etiketi olsun");
    expect(text).toContain("reklam verenin adı da geçsin: “Lumi Cosmetics”");
  });

  it("no disclosure, or one nobody can read, gets the label", () => {
    expect(needsLabel(read([mention]))).toBe(true);
    expect(needsLabel(read([tag, mention], 1.2))).toBe(true);
  });
});

describe("campaignRisk", () => {
  it("a violation makes the level high; warnings alone are medium; clean is low", () => {
    expect(campaignRisk([story(), story()])).toMatchObject({ score: 0, label: "Düşük", tone: "pass", clean: 2, total: 2 });
    const warn = campaignRisk([story([claim("Tamamen yok oldu", "absolute_result")]), story()]);
    expect(warn).toMatchObject({ label: "Orta", tone: "warn", warns: 1, clean: 1 });
    expect(campaignRisk([story([], false), story()])).toMatchObject({ label: "Yüksek", tone: "fail" });
  });
});

describe("campaignInsights", () => {
  const e = (name: string, influencer: string, violations: Violation[]) => ({ name, influencer, violations });

  it("the same claim in three items points at the brief", () => {
    const r = [claim("2 haftada tamamen yok oldu", "absolute_result")];
    const insights = campaignInsights(
      [e("a.png", "@ayse", story(r)), e("b.png", "@can", story(r)), e("c.png", "@ece", story(r)), e("d.png", "@deniz", story())],
      "Lumi Cosmetics",
    );
    expect(insights).toHaveLength(1);
    expect(insights[0]).toMatchObject({ kind: "claim", items: ["a.png", "b.png", "c.png"] });
    expect(insights[0].text).toContain("3 içerikte aynı “kesin sonuç” iddiası var (@ayse, @can, @ece)");
    expect(insights[0].text).toContain("brief");
  });

  it("two items are not a pattern; missing disclosures and denials have their own insights", () => {
    const r = [claim("Tamamen yok oldu", "absolute_result")];
    expect(campaignInsights([e("a", "@a", story(r)), e("b", "@b", story(r))], "Lumi")).toEqual([]);
    const ins = campaignInsights(
      [
        e("a", "@a", story([], false)),
        e("b", "@b", story([], false)),
        e("c", "@c", story([claim("Reklam değil", "ad_denial")], false)),
        e("d", "@d", story([claim("Kimse para vermedi", "ad_denial")])),
      ],
      "Lumi",
    );
    expect(ins.map((i) => i.kind)).toEqual(["denial", "disclosure"]);
    expect(ins[1].text).toContain("“Reklam · Lumi”");
  });
});

describe("influencerFeedback", () => {
  it("story: one numbered line per open problem, with the rewrite template", () => {
    const text = influencerFeedback(
      { influencer: "@ayse", kind: "story", violations: story([claim("Tamamen yok oldu!", "absolute_result"), claim("Slot", "gambling", 600)], false) },
      "Lumi Cosmetics",
      "lumicosmetics",
    );
    const lines = text.split("\n");
    expect(lines[0]).toBe("Merhaba @ayse, Lumi Cosmetics kampanyası için gönderdiğin story yayından önce birkaç düzeltme gerektiriyor:");
    expect(lines[1]).toBe("1. İlk karede, üst bölümde “Reklam · Lumi Cosmetics” etiketi olsun.");
    expect(text).toContain("“Tamamen yok oldu!” yerine “Benim deneyimim; sonuçlar kişiden kişiye değişebilir.” yazabilir misin? (Kesin ve hızlı sonuç iddiası, Yön. m. 7)");
    expect(text).toContain("“Slot” ifadesini çıkarabilir misin?");
    expect(lines.at(-1)).toContain("Teşekkürler");
  });

  it("a sentence in two categories gets one line, with the stricter rule's rewrite", () => {
    const q = "1 haftada sivilcelerim tamamen geçti!";
    const text = influencerFeedback(
      { influencer: "@a", kind: "story", violations: story([claim(q, "absolute_result"), claim(q, "health_treatment")]) },
      "Lumi",
      "",
    );
    expect(text.split(q)).toHaveLength(2);
    expect(text).toContain("“Kendi bakım rutinimde kullanıyorum.”");
  });

  it("nothing open → no message", () => {
    expect(influencerFeedback({ influencer: "@a", kind: "story", violations: story() }, "Lumi", "")).toBe("");
  });
});
