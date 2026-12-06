import { describe, expect, it } from "vitest";
import { getRule } from "@/lib/rules/config";
import { evaluateStory, summarize } from "@/lib/rules/engine";
import { boxKey, type Zone } from "@/lib/pixel";
import {
  adDenials,
  imageDisclosureTexts,
  inf001,
  inf002,
  inf003,
  inf004,
  inf005,
  inf006,
  readingOrder,
  type StoryContext,
} from "@/lib/rules/influencer";
import type { Box2D, StoryText } from "@/lib/types";

const DISCLOSURE = {
  disclosureWords: ["reklam", "tanıtım"],
  excludedPrefixes: ["reklamsız", "reklamcı", "reklamveren", "tanıtımsız"],
  negations: ["değil"],
  negationFillers: ["falan"],
  maxFillers: 3,
};
const P001 = { ...DISCLOSURE, insufficientTags: ["#işbirliği", "#ad", "#sponsored"] };
const P002 = { handlePhrases: ["tarafından sağlan", "teşekkür"] };
const P006 = { ...DISCLOSURE, captionVisibleChars: 125, captionVisibleLines: 2 };

/** Text item at a given row; x grows with index so items on one row keep their order. */
function t(content: string, row: number, col = 0): StoryText {
  const box: Box2D = [row, 100 + col * 200, row + 20, 280 + col * 200];
  const kind = content.startsWith("#") ? "hashtag" : content.startsWith("@") ? "mention" : "other";
  return { content, box_2d: box, kind };
}

function ctx(texts: StoryText[], extra: Partial<StoryContext> = {}): StoryContext {
  return {
    facts: { texts, brands_visible: [], claims: [], visual_flags: [] },
    brandName: "Lumi Cosmetics",
    handle: "@lumicosmetics",
    caption: "",
    ...extra,
  };
}

const DEMO_BAD = [t("Yeni serum favorim", 140), t("2 haftadır kullanıyorum, bayıldım!", 200), t("#işbirliği", 892)];

describe("readingOrder", () => {
  it("sorts top-to-bottom, then left-to-right within a row", () => {
    const sorted = readingOrder([t("c", 500), t("b", 100, 1), t("a", 102, 0)]);
    expect(sorted.map((x) => x.content)).toEqual(["a", "b", "c"]);
  });
});

describe("INF_001 disclosure word", () => {
  it("fails the demo story and explains that #işbirliği is not enough", () => {
    const r = inf001(ctx(DEMO_BAD), P001);
    expect(r.status).toBe("fail");
    expect(r.parts.map((p) => p.key)).toEqual(["fail_image", "insufficient"]);
    expect(r.parts[1].params?.tags).toBe('"#işbirliği"');
    expect(r.box_2d).toEqual(DEMO_BAD[2].box_2d);
  });

  it("passes on uppercase REKLAM and on #Tanıtım", () => {
    expect(inf001(ctx([t("REKLAM", 100)]), P001).status).toBe("pass");
    expect(inf001(ctx([t("#Tanıtım", 100)]), P001).status).toBe("pass");
  });

  it("does not count words that only contain 'reklam'", () => {
    expect(inf001(ctx([t("#reklamsız", 100), t("reklamcılık", 200)]), P001).status).toBe("fail");
  });

  it("does not count a mention named @reklam", () => {
    expect(inf001(ctx([t("@reklam", 100)]), P001).status).toBe("fail");
  });

  it("fails when a caption is given without the word, even if the image has it", () => {
    const r = inf001(ctx([t("Reklam", 100)], { caption: "Çok güzel #güzellik" }), P001);
    expect(r.status).toBe("fail");
    expect(r.parts.map((p) => p.key)).toEqual(["fail_caption"]);
  });
});

describe("INF_001 negated disclosure (data/rules.json)", () => {
  const RULES001 = getRule("INF_001").params as Parameters<typeof inf001>[1];
  const RULES006 = { ...RULES001, captionVisibleChars: 125, captionVisibleLines: 2 };
  const STORY_LINE =
    "Kızlar asla reklam falan değil, çok sorduğunuz için bizzat deneyip aşırı memnun kaldığım için paylaşıyorum!!";
  const image = (content: string) => inf001(ctx([t(content, 100)]), RULES001).status;

  it("fails the real story line 'asla reklam falan değil'", () => {
    const r = inf001(ctx([t(STORY_LINE, 300)]), RULES001);
    expect(r.status).toBe("fail");
    expect(r.parts.map((p) => p.key)).toEqual(["fail_image"]);
  });

  it("fails the same line in the caption", () => {
    const r = inf001(ctx([t("Reklam · Lumi Cosmetics", 100)], { caption: STORY_LINE }), RULES001);
    expect(r.status).toBe("fail");
    expect(r.parts.map((p) => p.key)).toEqual(["fail_caption"]);
  });

  it.each(["Reklam değil", "reklam falan değil", "Asla reklam filan değildir", "Bu bir reklam değil", "reklam falan degil"])(
    "fails '%s'",
    (content) => expect(image(content)).toBe("fail"),
  );

  it.each(["#reklamdeğil", "#reklamyok", "#reklamdegil", "#tanıtımdeğildir"])("fails the joined hashtag '%s'", (content) =>
    expect(image(content)).toBe("fail"),
  );

  it.each([
    "Reklam · Lumi Cosmetics",
    "#reklam",
    "Tanıtım: @lumi tarafından sağlandı.",
    "Reklam, değil mi harika?",
    "#reklam kargo ücreti yok",
    "Reklam · Lumi Cosmetics, stok yok",
  ])("passes '%s'", (content) => expect(image(content)).toBe("pass"));

  it("stops after maxFillers filler words", () => {
    expect(image("reklam falan filan hiç değil")).toBe("fail"); // 3 fillers
    expect(image("reklam falan filan hiç de değil")).toBe("pass"); // 4 fillers: too far to be read as one phrase
  });

  it("fails '#reklam_değil' (underscore hashtag)", () => expect(image("#reklam_değil")).toBe("fail"));

  it("reads a negation in the next item on the same row ('#reklam' + 'değil')", () => {
    expect(inf001(ctx([t("#reklam", 100, 0), t("değil", 100, 1)]), RULES001).status).toBe("fail");
    expect(inf001(ctx([t("#reklam falan", 100, 0), t("değildir", 100, 1)]), RULES001).status).toBe("fail");
    // Same row, but the next item does not start with the negation: still a disclosure.
    expect(inf001(ctx([t("Reklam", 100, 0), t("tamamen yok oldu", 100, 1)]), RULES001).status).toBe("pass");
    // Punctuation at the seam ends the window, as inside one item.
    expect(inf001(ctx([t("Reklam!", 100, 0), t("Değil mi harika?", 100, 1)]), RULES001).status).toBe("pass");
    expect(inf001(ctx([t("Reklam", 100, 0), t("· değil", 100, 1)]), RULES001).status).toBe("pass");
  });

  it("does not look into the next row or past a line break", () => {
    expect(inf001(ctx([t("Reklam", 100), t("değil", 200)]), RULES001).status).toBe("pass");
    const caption = "Reklam\ndeğil mi güzel?";
    expect(inf001(ctx([t("Reklam · Lumi Cosmetics", 100)], { caption }), RULES001).status).toBe("pass");
  });

  it("counts the correct disclosure when the image also has a negated one", () => {
    const good = t("Reklam · Lumi Cosmetics", 200);
    const r = inf001(ctx([t(STORY_LINE, 100), good]), RULES001);
    expect(r).toMatchObject({ status: "pass", box_2d: good.box_2d });
    expect(imageDisclosureTexts(ctx([t(STORY_LINE, 100), good]).facts, RULES001)).toEqual([good]);
  });

  it("INF_003 does not treat the negated word as the disclosure", () => {
    expect(inf003(ctx([], { caption: STORY_LINE }), RULES001).status).toBe("na");
    const r = inf003(ctx([], { caption: "Reklam değil #güzellik #reklam" }), RULES001);
    expect(r.status).toBe("fail");
    expect(r.parts[0].params).toEqual({ disclosure: "#reklam", firstTag: "#güzellik" });
  });

  it("INF_006 does not treat the negated word as the disclosure", () => {
    expect(inf006(ctx([], { caption: STORY_LINE }), RULES006).parts[0].key).toBe("na_nodisclosure");
    const caption = "Asla reklam falan değil! " + "a".repeat(110) + " #reklam";
    expect(inf006(ctx([], { caption }), RULES006)).toMatchObject({ status: "fail", measured: { position: 143 } });
  });

  it("lists #tavsiye and #öneri as tags that do not replace the disclosure", () => {
    const r = inf001(ctx([t("#tavsiye", 100), t("#öneri", 200)]), RULES001);
    expect(r.status).toBe("fail");
    expect(r.parts[1].params?.tags).toBe('"#tavsiye", "#öneri"');
  });
});

describe("INF_002 advertiser name", () => {
  it("passes on the brand name in any case", () => {
    expect(inf002(ctx([t("LUMI COSMETICS", 100)]), P002).status).toBe("pass");
  });

  it("passes on the fix label 'Reklam · Lumi Cosmetics'", () => {
    const r = inf002(ctx([t("Reklam · Lumi Cosmetics", 130)]), P002);
    expect(r).toMatchObject({ status: "pass", box_2d: [130, 100, 150, 280] });
  });

  it("passes on a brand name with a Turkish suffix", () => {
    expect(inf002(ctx([t("Lumi Cosmetics'e teşekkürler", 100)]), P002).status).toBe("pass");
  });

  it("matches a handle written in capitals", () => {
    expect(inf002(ctx([t("@LUMICOSMETICS", 100)]), P002).status).toBe("warn");
  });

  it("warns on a bare @handle", () => {
    const r = inf002(ctx([t("Reklam", 100), t("@lumicosmetics", 120)]), P002);
    expect(r.status).toBe("warn");
    expect(r.box_2d).toEqual([120, 100, 140, 280]);
  });

  it("does not treat the handle as the brand name when the brand is one word", () => {
    const r = inf002(ctx([t("@lumicosmetics", 120)], { brandName: "Lumi" }), P002);
    expect(r.status).toBe("warn");
  });

  it("passes when AI Agent split '@handle' and 'tarafından sağlandı.' into two items", () => {
    const r = inf002(ctx([t("@lumicosmetics", 120, 0), t("tarafından sağlandı.", 120, 1)]), P002);
    expect(r.status).toBe("pass");
    expect(r.parts[0]).toMatchObject({ key: "pass_phrase", params: { text: "@lumicosmetics tarafından sağlandı" } });
  });

  it("passes on the 'teşekkürler' phrasing in the caption", () => {
    const caption = "Reklam · Ürünleri bana gönderdiği için @lumicosmetics'e teşekkürler 💜";
    expect(inf002(ctx([], { caption }), P002).status).toBe("pass");
  });

  it("does not match a longer handle that starts with the same text", () => {
    expect(inf002(ctx([t("@lumicosmetics_tr", 100)]), P002).status).toBe("fail");
  });

  it("fails when there is neither a name nor a handle", () => {
    expect(inf002(ctx(DEMO_BAD), P002).status).toBe("fail");
  });
});

describe("INF_003 disclosure first", () => {
  const P = DISCLOSURE;

  it("fails when a caption has other tags before the disclosure", () => {
    const r = inf003(ctx([], { caption: "Bayıldım #güzellik #cilt @lumicosmetics #reklam" }), P);
    expect(r.status).toBe("fail");
    expect(r.parts[0].params).toEqual({ disclosure: "#reklam", firstTag: "#güzellik" });
  });

  it("passes when the caption starts with the disclosure", () => {
    expect(inf003(ctx([], { caption: "Reklam · @lumicosmetics tarafından sağlandı. #güzellik" }), P).status).toBe(
      "pass",
    );
  });

  it("warns when an image tag is read before the disclosure", () => {
    const r = inf003(ctx([t("#işbirliği", 100), t("Reklam", 300)]), P);
    expect(r.status).toBe("warn");
    expect(r.box_2d).toEqual([100, 100, 120, 280]);
  });

  it("is not applicable without any disclosure", () => {
    expect(inf003(ctx(DEMO_BAD), P).status).toBe("na");
  });
});

describe("INF_006 caption visible part", () => {
  it("is not applicable without a caption", () => {
    expect(inf006(ctx([]), P006).status).toBe("na");
  });

  it("is not applicable when the caption has no disclosure", () => {
    expect(inf006(ctx([], { caption: "Merhaba" }), P006).parts[0].key).toBe("na_nodisclosure");
  });

  it("passes when the disclosure is at the start", () => {
    expect(inf006(ctx([], { caption: "Reklam · uzun bir metin" }), P006).status).toBe("pass");
  });

  it("fails when the disclosure ends after 125 characters", () => {
    const caption = "a".repeat(130) + " #reklam";
    const r = inf006(ctx([], { caption }), P006);
    expect(r.status).toBe("fail");
    expect(r.measured).toEqual({ position: 138, line: 1, limit: 125, lines: 2 });
  });

  it("counts an emoji as one character", () => {
    const caption = "💜".repeat(118) + " Reklam"; // 118 + 1 + 6 = 125
    expect(inf006(ctx([], { caption }), P006).status).toBe("pass");
  });
});

describe("INF_004 readability and INF_005 UI overlap", () => {
  const P004 = { ...DISCLOSURE, minContrast: 4.5, minHeightRatio: 0.025 };
  const ZONES: Zone[] = [
    { name: "Üst", x: 0, y: 0, w: 1, h: 0.11 },
    { name: "Alt", x: 0, y: 0.88, w: 1, h: 0.12 },
  ];
  const P005 = { ...DISCLOSURE, maxOverlapRatio: 0.2, zones: ZONES };
  const item = (content: string, box_2d: Box2D): StoryText => ({ content, box_2d, kind: "other" });
  const small = item("#reklam", [892, 830, 910, 965]);
  const big = item("REKLAM", [300, 100, 360, 600]);

  it("finds disclosure items, skipping negated ones and @mentions", () => {
    const texts = [item("Reklam değil", [100, 0, 130, 300]), item("@reklam", [200, 0, 230, 300]), big];
    expect(imageDisclosureTexts({ texts, brands_visible: [], claims: [], visual_flags: [] }, DISCLOSURE)).toEqual([big]);
  });

  it("is na without an image disclosure, and while contrast is not measured yet", () => {
    expect(inf004(ctx([t("#işbirliği", 892)]), P004)).toMatchObject({ status: "na", parts: [{ key: "na_nodisclosure" }] });
    expect(inf005(ctx([t("#işbirliği", 892)]), P005).status).toBe("na");
    expect(inf004(ctx([big]), P004)).toMatchObject({ status: "na", parts: [{ key: "na_measuring" }] });
  });

  it("fails low contrast and small size separately", () => {
    const lowContrast = inf004(ctx([big], { contrastByBox: { [boxKey(big.box_2d)]: 2 } }), P004);
    expect(lowContrast.parts.map((p) => p.key)).toEqual(["fail_contrast"]);
    const both = inf004(ctx([small], { contrastByBox: { [boxKey(small.box_2d)]: 1.3 } }), P004);
    expect(both.status).toBe("fail");
    expect(both.parts.map((p) => p.key)).toEqual(["fail_contrast", "fail_size"]);
    expect(both.box_2d).toEqual(small.box_2d);
  });

  it("passes when any one disclosure is readable", () => {
    const r = inf004(
      ctx([big, small], { contrastByBox: { [boxKey(big.box_2d)]: 8, [boxKey(small.box_2d)]: 1.2 } }),
      P004,
    );
    expect(r.status).toBe("pass");
    expect(r.box_2d).toEqual(big.box_2d);
    expect(r.measured).toMatchObject({ contrast: 8, heightPct: 6 });
  });

  it("warns instead of passing when the contrast could not be measured", () => {
    const r = inf004(ctx([big], { contrastByBox: {} }), P004);
    expect(r).toMatchObject({ status: "warn", parts: [{ key: "warn_unmeasured" }] });
  });

  it("never shows a failing contrast rounded up to the limit", () => {
    const r = inf004(ctx([big], { contrastByBox: { [boxKey(big.box_2d)]: 4.46 } }), P004);
    expect(r.status).toBe("fail");
    expect(r.parts[0].params?.contrast).toBe("4,4");
  });

  it("a box exactly at the 20% overlap limit passes", () => {
    for (const [y0, y1] of [[720, 920], [840, 940], [855, 980]]) {
      const inside = Math.max(0, y1 - 880) / (y1 - y0);
      const box = item("Reklam", [y0, 0, y1, 100]);
      if (Math.abs(inside - 0.2) < 1e-12) expect(inf005(ctx([box]), P005).status).toBe("pass");
    }
    expect(inf005(ctx([item("Reklam", [720, 0, 920, 100])]), P005).status).toBe("pass");
  });

  it("threshold boundaries are inclusive", () => {
    const edge = item("Reklam", [500, 0, 525, 400]); // exactly 2.5%
    expect(inf004(ctx([edge], { contrastByBox: { [boxKey(edge.box_2d)]: 4.5 } }), P004).status).toBe("pass");
  });

  it("INF_005 fails a disclosure under the reply bar and names the zone", () => {
    const r = inf005(ctx([small]), P005);
    expect(r).toMatchObject({ status: "fail", parts: [{ key: "fail", params: { overlap: 100, zone: "Alt" } }] });
  });

  it("INF_005 tolerates a small overlap and prefers the least covered disclosure", () => {
    const grazing = item("Reklam", [100, 0, 150, 300]); // 10 of 50 units inside the top zone = 20%
    expect(inf005(ctx([grazing]), P005).status).toBe("pass");
    const r = inf005(ctx([small, big]), P005);
    expect(r).toMatchObject({ status: "pass", box_2d: big.box_2d, measured: { overlapPct: 0 } });
  });
});

describe("evaluateStory (with data/rules.json)", () => {
  it("demo story: INF_001 and INF_002 fail, the rest not applicable, no risky claims", () => {
    const v = evaluateStory(ctx(DEMO_BAD));
    expect(v.map((x) => [x.ruleId, x.status])).toEqual([
      ["INF_001", "fail"],
      ["INF_002", "fail"],
      ["INF_003", "na"],
      ["INF_004", "na"],
      ["INF_005", "na"],
      ["INF_006", "na"],
      ["CLM_000", "pass"],
    ]);
    expect(v.at(-1)!.message).toBe("Görselde riskli ifade bulunmadı.");
    expect(v[0].message).toContain('"#işbirliği" bu ibarenin yerine geçmez');
    expect(v[0].precedentIds).toEqual(["RK374_INFLUENCER"]);
    expect(summarize(v).ok).toBe(false);
  });

  it("fixed story: the 'Reklam · Lumi Cosmetics' label makes it green", () => {
    const label: StoryText = { content: "Reklam · Lumi Cosmetics", box_2d: [130, 40, 165, 520], kind: "disclosure" };
    const v = evaluateStory(ctx([label, ...DEMO_BAD], { contrastByBox: { [boxKey(label.box_2d)]: 9.2 } }));
    expect(summarize(v)).toMatchObject({ ok: true, count: { fail: 0, warn: 0 } });
    expect(v.find((x) => x.ruleId === "INF_004")?.message).toBe(
      "İbare okunabilir: kontrast 9,2:1, yazı yüksekliği görsel yüksekliğinin %3,5 oranında.",
    );
  });

  it("hidden '#reklam' in the reply bar: has a disclosure but fails INF_004 and INF_005", () => {
    const tag: StoryText = { content: "#reklam", box_2d: [892, 830, 905, 965], kind: "hashtag" };
    const v = evaluateStory(ctx([t("Yeni serum favorim", 140), tag], { contrastByBox: { [boxKey(tag.box_2d)]: 1.4 } }));
    const status = Object.fromEntries(v.map((x) => [x.ruleId, x.status]));
    expect(status).toMatchObject({ INF_001: "pass", INF_002: "fail", INF_004: "fail", INF_005: "fail" });
    const inf4 = v.find((x) => x.ruleId === "INF_004")!.message;
    expect(inf4).toContain("kontrast 1,4:1");
    expect(inf4).toContain("en az %1,5");
    expect(v.find((x) => x.ruleId === "INF_005")!.message).toContain("“Alt yanıt alanı ve butonlar”");
  });

  it("never leaves an unfilled {placeholder} in messages", () => {
    const cases = [
      ctx(DEMO_BAD),
      ctx([t("Reklam", 100), t("@lumicosmetics", 120)], { caption: "x #güzellik #reklam" }),
      ctx([t("Reklam · Lumi Cosmetics", 130)], { caption: "a".repeat(130) + " Reklam" }),
    ];
    for (const c of cases) for (const v of evaluateStory(c)) expect(v.message).not.toMatch(/\{\w+\}/);
  });
});

describe("review regressions (M1)", () => {
  const box = (y0: number, x0: number, y1: number, x1: number): Box2D => [y0, x0, y1, x1];
  const item = (content: string, b: Box2D): StoryText => ({ content, box_2d: b, kind: "other" });

  it("keeps a taller @HANDLE sticker on the same line as 'Reklam'", () => {
    const texts = [
      item("Reklam", box(150, 40, 165, 200)),
      item("@LUMICOSMETICS", box(138, 220, 175, 600)),
      item("tarafından sağlandı.", box(150, 610, 165, 900)),
    ];
    expect(readingOrder(texts).map((x) => x.content)).toEqual([
      "Reklam",
      "@LUMICOSMETICS",
      "tarafından sağlandı.",
    ]);
    const v = evaluateStory(ctx(texts, { brandName: "" }));
    expect(v.find((x) => x.ruleId === "INF_003")?.status).toBe("pass");
    expect(v.find((x) => x.ruleId === "INF_002")?.message).toContain('"@LUMICOSMETICS tarafından sağlandı"');
  });

  it("reading order does not depend on input order", () => {
    const a = item("x", box(100, 500, 120, 600));
    const b = item("@lumicosmetics", box(108, 300, 128, 450));
    const c = item("Reklam", box(116, 40, 136, 200));
    const perms = [[a, b, c], [b, c, a], [c, a, b], [c, b, a]];
    const orders = perms.map((p) => readingOrder(p).map((x) => x.content).join("|"));
    expect(new Set(orders).size).toBe(1);
  });

  it("finds a handle at the end of a sentence ('@lumicosmetics.')", () => {
    const r = inf002(ctx([], { brandName: "", caption: "Reklam. Çok sevdim, teşekkürler @lumicosmetics." }), P002);
    expect(r.status).toBe("warn");
  });

  it("still treats '@lumicosmetics.tr' as a different account", () => {
    expect(inf002(ctx([], { brandName: "", caption: "Reklam @lumicosmetics.tr" }), P002).status).toBe("fail");
  });

  it("accepts 'tarafından sağlanmıştır'", () => {
    const r = inf002(ctx([t("@lumicosmetics tarafından sağlanmıştır", 100)], { brandName: "" }), P002);
    expect(r.status).toBe("pass");
  });

  it("accepts inflected disclosures (Reklamdır, #Tanıtımdır)", () => {
    expect(inf001(ctx([t("Reklamdır", 100)]), P001).status).toBe("pass");
    expect(inf001(ctx([t("#Tanıtımdır", 100)]), P001).status).toBe("pass");
  });

  it("does not accept a negated disclosure ('Reklam değil')", () => {
    expect(inf001(ctx([t("Reklam değil, gerçekten seviyorum", 100)]), P001).status).toBe("fail");
  });

  it("INF_006 fails the dot-line trick that pushes the tag below the fold", () => {
    const r = inf006(ctx([], { caption: "Yeni serum favorim ✨\n.\n.\n.\n.\n#reklam" }), P006);
    expect(r.status).toBe("fail");
    expect(r.parts[0].key).toBe("fail_lines");
    expect(r.measured).toMatchObject({ line: 6, lines: 2 });
  });

  it("INF_006 counts emoji with modifiers as one character", () => {
    const caption = "❤️".repeat(118) + " Reklam"; // ❤️ is 2 code points but 1 visible character
    expect(inf006(ctx([], { caption }), P006).measured?.position).toBe(125);
  });
});

describe("CLM_DENIAL: a line that says the ad is not an ad (2026-12-05)", () => {
  const story = (texts: StoryText[], caption = "", claims: StoryContext["facts"]["claims"] = []) =>
    ({ facts: { texts, brands_visible: [], claims, visual_flags: [] }, brandName: "Lumi Cosmetics", handle: "lumi", caption, contrastByBox: {} }) as StoryContext;
  const denial: StoryText = { content: "Kızlar kesinlikle reklam falan değil, çok sorduğunuz için", box_2d: [922, 64, 946, 933], kind: "other" };

  it("fails, points at the line, and says it sits under Instagram's bar", () => {
    const v = evaluateStory(story([{ content: "#öneri", box_2d: [889, 881, 907, 964], kind: "hashtag" }, denial]));
    const row = v.find((x) => x.ruleId === "CLM_DENIAL")!;
    expect(row.status).toBe("fail");
    expect(row.box_2d).toEqual(denial.box_2d);
    expect(row.message).toContain("“Kızlar kesinlikle reklam falan değil, çok sorduğunuz için…”");
    expect(row.message).toContain("Alt yanıt alanı");
    // INF_001 keeps its own job: no disclosure, "#öneri" is not one.
    expect(v.find((x) => x.ruleId === "INF_001")!.box_2d).toEqual([889, 881, 907, 964]);
  });

  it("no hidden note when the line is above the bar; caption lines count too", () => {
    const v = evaluateStory(story([{ content: "Reklam değil!", box_2d: [400, 100, 440, 900], kind: "other" }], "Serum\nreklam değil, seviyorum"));
    const row = v.find((x) => x.ruleId === "CLM_DENIAL")!;
    expect(row.quotes?.map((q) => q.quote)).toEqual(["Reklam değil!", "reklam değil, seviyorum"]);
    expect(row.message).not.toContain("arayüzünün");
  });

  it("one row when AI Agent tagged the same sentence as ad_denial", () => {
    const v = evaluateStory(
      story([denial], "", [{ quote: "Kızlar kesinlikle reklam falan değil, … paylaşıyorum!!", box_2d: [920, 60, 995, 940], category: "ad_denial" }]),
    );
    const rows = v.filter((x) => x.ruleId === "CLM_DENIAL");
    expect(rows).toHaveLength(1);
    expect(rows[0].quotes).toHaveLength(1);
  });

  it("a real disclosure is not a denial", () => {
    const v = evaluateStory(story([{ content: "Reklam · Lumi Cosmetics", box_2d: [130, 40, 160, 600], kind: "disclosure" }]));
    expect(v.some((x) => x.ruleId === "CLM_DENIAL")).toBe(false);
  });
});

describe("CLM_DENIAL edge cases (review 2026-12-05)", () => {
  const cfg = { ...DISCLOSURE, ...(getRule("INF_001").params as object) } as Parameters<typeof adDenials>[2];
  const facts = (texts: StoryText[]) => ({ texts, brands_visible: [], claims: [], visual_flags: [] });

  it("quotes and boxes both items when the negation is the next item on the row", () => {
    const [d] = adDenials(
      facts([
        { content: "#reklam", box_2d: [500, 100, 530, 300], kind: "hashtag" },
        { content: "değil", box_2d: [500, 310, 530, 420], kind: "other" },
      ]),
      "",
      cfg,
    );
    expect(d.quote).toBe("#reklam değil…");
    expect(d.box_2d).toEqual([500, 100, 530, 420]);
  });

  it("quotes the right caption line even when the caption is decomposed (NFD)", () => {
    const [d] = adDenials(facts([]), "ĞĞĞĞĞ\nreklam değil".normalize("NFD"), cfg);
    expect(d.quote).toBe("reklam değil");
  });

  it("no ellipsis after an emoji with a variation selector or a closing quote", () => {
    const quotes = adDenials(
      facts([
        { content: "reklam değil ❤️", box_2d: [100, 0, 130, 500], kind: "other" },
        { content: "\"reklam değil\"", box_2d: [300, 0, 330, 500], kind: "other" },
      ]),
      "",
      cfg,
    ).map((d) => d.quote);
    expect(quotes).toEqual(["reklam değil ❤️", "\"reklam değil\""]);
  });
});
