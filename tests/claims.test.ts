import { describe, expect, it } from "vitest";
import categories from "@/data/claim-categories.json";
import demoFacts from "@/data/demo-facts.json";
import rulesData from "@/data/rules.json";
import { boxKey } from "@/lib/pixel";
import { claimOutcomes, type ClaimItem } from "@/lib/rules/claims";
import { claimsConfig, evaluateStory, storyClaimOutcomes, summarize } from "@/lib/rules/engine";
import { groupAnnotations, verdict, violationBoxes } from "@/lib/story-view";
import type { Box2D, StoryClaim, StoryFacts, StoryText, VisualFlag } from "@/lib/types";

const CFG = { ...claimsConfig(), formatQuote: (i: ClaimItem) => `“${i.quote}”`, passKey: "pass" };
const box = (row: number): Box2D => [row, 100, row + 30, 900];
const claim = (quote: string, category: string, row = 300): StoryClaim => ({ quote, category, box_2d: box(row) });

function facts(claims: StoryClaim[] = [], visual_flags: VisualFlag[] = [], texts: StoryText[] = []): StoryFacts {
  return { texts, brands_visible: [], claims, visual_flags };
}

/** Recorded demo facts; older recordings may lack the claim fields. */
function recorded(name: string): StoryFacts {
  const rec = (demoFacts as unknown as Record<string, Partial<StoryFacts>>)[name];
  return { texts: [], brands_visible: [], claims: [], visual_flags: [], ...rec };
}

const CLM_RULES = rulesData.rules.filter((r) => r.package === "claims");

describe("claims data", () => {
  it("every category has exactly one CLM rule, and every CLM rule a known category", () => {
    const ids = categories.map((c) => c.id);
    const byCategory = CLM_RULES.filter((r) => r.id !== "CLM_000").map((r) => (r.params as { category: string }).category);
    expect([...byCategory].sort()).toEqual([...ids].sort());
  });

  it("statuses live only in rules.json, no emsal is invented, every article is marked for verification", () => {
    expect(categories.every((c) => !("risk" in c))).toBe(true);
    for (const r of CLM_RULES) {
      expect(r.precedentIds).toEqual([]);
      expect((r as { _verify?: string })._verify).toBe("RG 33297 metninden teyit edilecek");
      if (r.id !== "CLM_000") expect(["fail", "warn"]).toContain((r.params as { status: string }).status);
    }
  });

  it("messages recommend legal review instead of passing judgment", () => {
    for (const r of CLM_RULES.filter((x) => x.id !== "CLM_000")) {
      for (const m of Object.values(r.messages)) {
        expect(m).toContain("hukuki inceleme önerilir");
        expect(m).not.toMatch(/suç/i);
      }
    }
  });
});

describe("claimOutcomes", () => {
  const expected: [string, string, string][] = [
    ["gambling", "CLM_GAMBLING", "warn"],
    ["health_treatment", "CLM_TREATMENT", "fail"],
    ["guaranteed_earnings", "CLM_EARNINGS", "warn"],
    ["false_urgency", "CLM_URGENCY", "warn"],
    ["absolute_result", "CLM_RESULT", "warn"],
    ["professional_endorsement", "CLM_EXPERT", "warn"],
    ["absolute_natural", "CLM_NATURAL", "warn"],
    ["unverified_test", "CLM_TEST", "warn"],
  ];

  it.each(expected)("%s → %s (%s)", (category, ruleId, status) => {
    const [o] = claimOutcomes([{ quote: "örnek cümle", category, box_2d: box(300) }], [], CFG);
    expect(o).toMatchObject({ ruleId, status, box_2d: box(300), measured: { category, count: 1 } });
  });

  it("joins quotes of one category into one row that points at the first quote in reading order", () => {
    const out = claimOutcomes(
      [
        { quote: "2 günde geçti", category: "absolute_result", box_2d: box(600) },
        { quote: "tamamen yok oldu", category: "absolute_result", box_2d: box(200) },
      ],
      [],
      CFG,
    );
    expect(out).toHaveLength(1);
    expect(out[0].box_2d).toEqual(box(200));
    expect(out[0].parts).toEqual([{ key: "found", params: { quotes: "“tamamen yok oldu” ve “2 günde geçti”" } }]);
  });

  it("shows at most three quotes, the rest as 've N ifade daha'", () => {
    const items = ["A", "B", "C", "D", "E"].map((q, i) => ({ quote: q, category: "absolute_result", box_2d: box(100 + i * 50) }));
    expect(claimOutcomes(items.slice(0, 3), [], CFG)[0].parts[0].params?.quotes).toBe("“A”, “B” ve “C”");
    const [o] = claimOutcomes(items, [], CFG);
    expect(o.parts[0].params?.quotes).toBe("“A”, “B”, “C” ve 2 ifade daha");
    expect(o.quotes).toHaveLength(5);
  });

  it("orders rows by where their first quote appears", () => {
    const out = claimOutcomes(
      [
        { quote: "%100 doğal", category: "absolute_natural", box_2d: box(800) },
        { quote: "dermatoloğum önerdi", category: "professional_endorsement", box_2d: box(500) },
      ],
      [],
      CFG,
    );
    expect(out.map((o) => o.ruleId)).toEqual(["CLM_EXPERT", "CLM_NATURAL"]);
  });

  it("gambling_ui alone gives CLM_GAMBLING without a box", () => {
    expect(claimOutcomes([], ["gambling_ui"], CFG)).toEqual([
      {
        ruleId: "CLM_GAMBLING",
        status: "warn",
        parts: [{ key: "visual" }],
        measured: { category: "gambling", visualFlag: "gambling_ui" },
      },
    ]);
  });

  it("gambling_ui next to a gambling quote does not add a second row", () => {
    const out = claimOutcomes([{ quote: "slotta kazandım", category: "gambling", box_2d: box(300) }], ["gambling_ui"], CFG);
    expect(out.map((o) => [o.ruleId, o.parts[0].key])).toEqual([["CLM_GAMBLING", "found"]]);
  });

  it("nothing risky → one CLM_000 pass; unknown categories and empty quotes are ignored", () => {
    const pass = [{ ruleId: "CLM_000", status: "pass", parts: [{ key: "pass" }] }];
    expect(claimOutcomes([], [], CFG)).toEqual(pass);
    expect(
      claimOutcomes(
        [
          { quote: "x", category: "made_up", box_2d: box(1) },
          { quote: "  ", category: "absolute_result", box_2d: box(2) },
        ],
        [],
        CFG,
      ),
    ).toEqual(pass);
  });
});

describe("evaluateStory with risky claims", () => {
  it("adds CLM rows after the INF rows, one per category, with unique rule ids", () => {
    const v = evaluateStory({
      facts: facts([claim("A", "absolute_result", 200), claim("B", "absolute_result", 300), claim("C", "health_treatment", 400)]),
      brandName: "Lumi Cosmetics",
      handle: "lumicosmetics",
      caption: "",
    });
    expect(v.map((x) => x.ruleId)).toEqual(["INF_001", "INF_002", "INF_003", "INF_004", "INF_005", "INF_006", "CLM_RESULT", "CLM_TREATMENT"]);
    expect(new Set(v.map((x) => x.ruleId)).size).toBe(v.length);
    const result = v.find((x) => x.ruleId === "CLM_RESULT")!;
    expect(result.message).toBe(
      "“A” ve “B” kesin sonuç iddiası içeriyor. Kanıtlanamıyorsa aldatıcı reklam sayılabilir; hukuki inceleme önerilir.",
    );
    expect(result.article).toBe("Yön. m. 7");
    expect(result.precedentIds).toEqual([]);
    expect(v.find((x) => x.ruleId === "CLM_TREATMENT")!.status).toBe("fail");
  });

  it("gambling_ui message", () => {
    const [o] = storyClaimOutcomes(facts([], ["gambling_ui"]));
    expect(o.ruleId).toBe("CLM_GAMBLING");
    const v = evaluateStory({ facts: facts([], ["gambling_ui"]), brandName: "", handle: "", caption: "" });
    expect(v.find((x) => x.ruleId === "CLM_GAMBLING")!.message).toBe(
      "Görselde şans oyunu/bahis arayüzü var. Lisanslı bir operatöre ait değilse reklamı yasaktır; hukuki inceleme önerilir.",
    );
  });

  it("a sentence in two categories gets one box with both labels", () => {
    const quote = "Klinik olarak kanıtlanmış, %100 doğal";
    const v = evaluateStory({
      facts: facts([claim(quote, "unverified_test", 500), claim(quote, "absolute_natural", 500)]),
      brandName: "Lumi Cosmetics",
      handle: "",
      caption: "",
    });
    const boxes = groupAnnotations(summarize(v).sorted).filter((a) => a.id === boxKey(box(500)));
    expect(boxes).toEqual([expect.objectContaining({ tone: "warn", label: "Test iddiası · Mutlak doğallık" })]);
  });
});

describe("demo stories (data/demo-facts.json)", () => {
  const brief = { brandName: "Lumi Cosmetics", handle: "lumicosmetics", caption: "" };

  it("story-test.png: unchanged result, risky claims add only CLM_000 pass", () => {
    const f = recorded("story-test.png");
    const v = evaluateStory({ facts: f, ...brief, contrastByBox: {} });
    const s = summarize(v);
    expect(verdict(s)).toMatchObject({ title: "Yayına hazır değil", short: "2 ihlal" });
    expect(v.filter((x) => x.ruleId.startsWith("CLM_")).map((x) => [x.ruleId, x.status, x.message])).toEqual([
      ["CLM_000", "pass", "Görselde riskli ifade bulunmadı."],
    ]);
  });

  it("story-test-iddia.png: the disclosure passes, three yellow claim boxes remain", () => {
    const f = recorded("story-test-iddia.png");
    const label = f.texts.find((t) => t.content.startsWith("Reklam"))!;
    const v = evaluateStory({ facts: f, ...brief, contrastByBox: { [boxKey(label.box_2d)]: 9 } });
    const s = summarize(v);
    expect(v.filter((x) => x.ruleId.startsWith("INF_") && (x.status === "fail" || x.status === "warn"))).toEqual([]);
    expect(s.sorted.filter((x) => x.status === "warn").map((x) => x.ruleId)).toEqual(["CLM_RESULT", "CLM_EXPERT", "CLM_NATURAL"]);
    expect(verdict(s)).toMatchObject({ title: "Yayından önce gözden geçirin", short: "3 riskli" });
    const warnBoxes = groupAnnotations(s.sorted).filter((a) => a.tone === "warn");
    expect(warnBoxes.map((a) => a.label)).toEqual(["Kesin sonuç", "Uzman atfı", "Mutlak doğallık"]);
    for (const x of v) expect(x.message).not.toMatch(/\{\w+\}/);
  });
});

describe("every quote of a claim row gets a box (2026-12-05)", () => {
  it("two 'kesin sonuç' sentences: one row, two boxes with the same label", () => {
    const v = evaluateStory({
      facts: facts([claim("3 günde yok etti", "absolute_result", 200), claim("15 yaş gençleştiriyor", "absolute_result", 600)]),
      brandName: "Lumi Cosmetics",
      handle: "",
      caption: "",
    });
    expect(v.filter((x) => x.ruleId === "CLM_RESULT")).toHaveLength(1);
    const result = groupAnnotations(summarize(v).sorted).filter((a) => a.label === "Kesin sonuç");
    expect(result.map((a) => a.id)).toEqual([boxKey(box(200)), boxKey(box(600))]);
    expect(violationBoxes(v.find((x) => x.ruleId === "CLM_RESULT")!).map(boxKey)).toEqual([boxKey(box(200)), boxKey(box(600))]);
  });
});
