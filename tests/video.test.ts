import { describe, expect, it } from "vitest";
import { reelsSuggestions } from "@/lib/fix";
import { boxKey } from "@/lib/pixel";
import { reelsTimeline } from "@/lib/reels-view";
import { claimsConfig, evaluateReels, summarize } from "@/lib/rules/engine";
import {
  clock,
  clockAt,
  vid001,
  vid002,
  vid003,
  videoDisclosures,
  videoInsufficientTags,
  type ReelsContext,
} from "@/lib/rules/video";
import type { Box2D, Claim, OnscreenText, ReelsFacts } from "@/lib/types";

const DISCLOSURE = {
  disclosureWords: ["reklam", "tanıtım"],
  excludedPrefixes: ["reklamsız", "reklamcı", "reklamveren", "tanıtımsız"],
  negations: ["değil"],
  negationFillers: ["falan"],
  maxFillers: 3,
};
const P001 = {
  ...DISCLOSURE,
  insufficientTags: ["#işbirliği", "#ad", "#sponsored"],
  maxStartSec: 3,
  minVisibleSec: 3,
};

const BOTTOM_RIGHT: Box2D = [900, 600, 930, 760];
const TOP_CENTER: Box2D = [130, 200, 160, 800];

function text(content: string, start_s: number, end_s: number, box_2d: Box2D = TOP_CENTER): OnscreenText {
  return { content, start_s, end_s, box_2d };
}

function facts(extra: Partial<ReelsFacts> = {}): ReelsFacts {
  return {
    duration_s: 24,
    onscreen_texts: [],
    spoken_disclosure: { present: false, start_s: null, quote: null },
    claims: [],
    ...extra,
  };
}

function ctx(f: Partial<ReelsFacts> = {}, extra: Partial<ReelsContext> = {}): ReelsContext {
  return { facts: facts(f), brandName: "Lumi Cosmetics", handle: "lumicosmetics", ...extra };
}

/** The demo video as described in spec §11. */
const DEMO_CLAIMS: Claim[] = [
  { t: 7.2, quote: "iki haftada kırışıklıklarım tamamen yok oldu", category: "absolute_result" },
  { t: 14, quote: "dermatoloğum önerdi", category: "professional_endorsement" },
];
const DEMO = ctx({
  onscreen_texts: [text("Yeni serum favorim", 0, 24), text("#işbirliği", 18, 21.5, BOTTOM_RIGHT)],
  claims: DEMO_CLAIMS,
});

describe("clock", () => {
  it("formats seconds like a video player", () => {
    expect(clock(0)).toBe("0:00");
    expect(clock(7.2)).toBe("0:07");
    expect(clock(7.9)).toBe("0:07");
    expect(clock(14)).toBe("0:14");
    expect(clock(75)).toBe("1:15");
  });

  it("adds the Turkish locative suffix the way the time is read aloud", () => {
    expect(clockAt(7.2)).toBe("0:07'de");
    expect(clockAt(14)).toBe("0:14'te");
    expect(clockAt(18)).toBe("0:18'de");
    expect(clockAt(3)).toBe("0:03'te");
    expect(clockAt(6)).toBe("0:06'da");
    expect(clockAt(9)).toBe("0:09'da");
    expect(clockAt(10)).toBe("0:10'da");
    expect(clockAt(20)).toBe("0:20'de");
    expect(clockAt(40)).toBe("0:40'ta");
    expect(clockAt(0)).toBe("0:00'da");
    expect(clockAt(60)).toBe("1:00'de");
    expect(clockAt(7.2, true)).toBe("0:07'deki");
    expect(clockAt(14, true)).toBe("0:14'teki");
  });
});

describe("videoDisclosures", () => {
  it("uses the same disclosure definition as INF_001", () => {
    const f = facts({
      onscreen_texts: [
        text("#işbirliği", 1, 5),
        text("Reklamsız hayat", 2, 5),
        text("Reklam değil", 3, 5),
        text("#reklam", 8, 10),
        text("Reklam · Lumi Cosmetics", 0.5, 4),
      ],
    });
    expect(videoDisclosures(f, DISCLOSURE).map((t) => t.content)).toEqual(["Reklam · Lumi Cosmetics", "#reklam"]);
  });

  it("reads '#reklam' and 'değil' on screen together, side by side, as negated", () => {
    const left: Box2D = [100, 200, 140, 480];
    const right: Box2D = [100, 520, 140, 700];
    const together = facts({ onscreen_texts: [text("#reklam", 1, 5, left), text("değil", 1, 5, right)] });
    expect(videoDisclosures(together, DISCLOSURE)).toEqual([]);
    // Shown at different times, "değil" does not negate "#reklam".
    const apart = facts({ onscreen_texts: [text("#reklam", 1, 5, left), text("değil", 6, 8, right)] });
    expect(videoDisclosures(apart, DISCLOSURE).map((t) => t.content)).toEqual(["#reklam"]);
  });

  it("finds look-alike tags", () => {
    const f = facts({ onscreen_texts: [text("#İşbirliği #ad", 18, 21)] });
    expect(videoInsufficientTags(f, P001.insufficientTags).map((w) => w.tag)).toEqual(["#İşbirliği", "#ad"]);
  });
});

describe("VID_001", () => {
  it("fails when there is no disclosure at all", () => {
    const o = vid001(ctx(), P001);
    expect(o.status).toBe("fail");
    expect(o.parts).toEqual([{ key: "fail_none" }]);
    expect(o.time_s).toBeUndefined();
  });

  it("names #işbirliği and its second when it is the only tag (demo video)", () => {
    const o = vid001(DEMO, P001);
    expect(o.status).toBe("fail");
    expect(o.parts.map((p) => p.key)).toEqual(["fail_none", "insufficient"]);
    expect(o.parts[1].params).toEqual({ tags: '"#işbirliği"', at: "0:18'de" });
    expect(o.time_s).toBe(18);
    expect(o.box_2d).toEqual(BOTTOM_RIGHT);
    expect(o.measured?.reason).toBe("none");
  });

  it("passes when the disclosure appears early and stays long enough", () => {
    const o = vid001(ctx({ onscreen_texts: [text("Reklam · Lumi Cosmetics", 0.5, 5)] }), P001);
    expect(o.status).toBe("pass");
    expect(o.time_s).toBe(0.5);
    expect(o.measured).toMatchObject({ reason: "ok", startSec: 0.5, visibleSec: 4.5 });
  });

  it("fails when the disclosure appears too late", () => {
    const o = vid001(ctx({ onscreen_texts: [text("#reklam", 18, 21.5, BOTTOM_RIGHT)] }), P001);
    expect(o.status).toBe("fail");
    expect(o.parts.map((p) => p.key)).toEqual(["fail_late"]);
    expect(o.parts[0].params).toMatchObject({ found: "#reklam", start: "18", max: "3" });
    expect(o.time_s).toBe(18);
    expect(o.measured?.reason).toBe("late");
  });

  it("fails when the disclosure is on screen too briefly", () => {
    const o = vid001(ctx({ onscreen_texts: [text("Reklam", 1, 2.5)] }), P001);
    expect(o.status).toBe("fail");
    expect(o.parts.map((p) => p.key)).toEqual(["fail_short"]);
    expect(o.parts[0].params).toMatchObject({ visible: "1,5", min: "3" });
    expect(o.measured?.reason).toBe("short");
  });

  it("reports both problems when late and brief", () => {
    const o = vid001(ctx({ onscreen_texts: [text("Reklam", 10, 11)] }), P001);
    expect(o.parts.map((p) => p.key)).toEqual(["fail_late", "fail_short"]);
  });

  it("treats the thresholds as inclusive", () => {
    expect(vid001(ctx({ onscreen_texts: [text("Reklam", 3, 6)] }), P001).status).toBe("pass");
  });

  it("judges the earliest disclosure", () => {
    const o = vid001(ctx({ onscreen_texts: [text("#reklam", 18, 22), text("Reklam", 0, 4)] }), P001);
    expect(o.status).toBe("pass");
    expect(o.time_s).toBe(0);
  });

  it("reads thresholds from params", () => {
    const o = vid001(ctx({ onscreen_texts: [text("Reklam", 4, 9)] }), { ...P001, maxStartSec: 5 });
    expect(o.status).toBe("pass");
  });
});

describe("VID_002", () => {
  it("warns when the disclosure is not spoken", () => {
    const o = vid002(ctx());
    expect(o.status).toBe("warn");
    expect(o.parts).toEqual([{ key: "warn_none" }]);
  });

  it("passes when it is spoken, pointing at its second", () => {
    const o = vid002(
      ctx({ spoken_disclosure: { present: true, start_s: 1.5, quote: "Lumi hakkında reklam içerir" } }),
    );
    expect(o.status).toBe("pass");
    expect(o.time_s).toBe(1.5);
    expect(o.parts[0].params).toEqual({ at: "0:01'de", quote: "Lumi hakkında reklam içerir" });
  });
});

describe("VID_003 (shared CLM_* rules, pointing at seconds)", () => {
  const cfg = claimsConfig();

  it("gives one row per category at the rule's status, quotes with their seconds (demo video)", () => {
    const rows = vid003(DEMO, cfg);
    expect(rows.map((r) => [r.ruleId, r.status, r.time_s])).toEqual([
      ["CLM_RESULT", "warn", 7.2],
      ["CLM_EXPERT", "warn", 14],
    ]);
    expect(rows[0].parts).toEqual([
      { key: "found", params: { quotes: "0:07'deki “iki haftada kırışıklıklarım tamamen yok oldu”" } },
    ]);
    expect(rows[0].quotes).toEqual([{ quote: DEMO_CLAIMS[0].quote, time_s: 7.2 }]);
    expect(rows[0].box_2d).toBeUndefined();
  });

  it("fails health claims", () => {
    const rows = vid003(ctx({ claims: [{ t: 3, quote: "egzamayı tedavi ediyor", category: "health_treatment" }] }), cfg);
    expect(rows.map((r) => [r.ruleId, r.status])).toEqual([["CLM_TREATMENT", "fail"]]);
  });

  it("ignores unknown categories; with nothing left, one CLM_000 pass worded for a video", () => {
    const rows = vid003(ctx({ claims: [{ t: 4, quote: "?", category: "made_up" }] }), cfg);
    expect(rows).toEqual([{ ruleId: "CLM_000", status: "pass", parts: [{ key: "pass_video" }] }]);
  });

  it("joins a category's claims in video order; the row starts at the first one", () => {
    const rows = vid003(
      ctx({
        claims: [
          { t: 12, quote: "2 günde geçti", category: "absolute_result" },
          { t: 3, quote: "tamamen yok oldu", category: "absolute_result" },
        ],
      }),
      cfg,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].time_s).toBe(3);
    expect(rows[0].parts[0].params?.quotes).toBe("0:03'teki “tamamen yok oldu” ve 0:12'deki “2 günde geçti”");
    expect(rows[0].quotes?.map((q) => q.time_s)).toEqual([3, 12]);
  });

  it("takes the status from the rule config (data/rules.json params.status)", () => {
    const strict = { ...cfg, rules: cfg.rules.map((r) => (r.category === "absolute_result" ? { ...r, status: "fail" as const } : r)) };
    expect(vid003(DEMO, strict)[0].status).toBe("fail");
  });
});

describe("evaluateReels", () => {
  it("demo video (spec §11): VID_001 fail at 0:18, no spoken disclosure, two risky claims", () => {
    const vs = evaluateReels(DEMO);
    const by = (id: string) => vs.filter((v) => v.ruleId === id);

    const [v1] = by("VID_001");
    expect(v1.status).toBe("fail");
    expect(v1.time_s).toBe(18);
    expect(v1.message).toContain('"#işbirliği" 0:18\'de görünüyor');
    expect(v1.precedentIds).toEqual(["RK374_INFLUENCER"]);
    expect(v1.interpretation).toBe(true);

    for (const id of ["INF_004", "INF_005"]) {
      const [v] = by(id);
      expect(v.status).toBe("na");
      expect(v.message).toBe("Videoda “Reklam” ibaresi olmadığı için değerlendirilmedi.");
      expect(v.time_s).toBeUndefined();
    }

    expect(by("VID_002")[0].status).toBe("warn");

    const claims = vs.filter((v) => v.ruleId.startsWith("CLM_"));
    expect(claims.map((v) => [v.ruleId, v.status, v.time_s, v.title])).toEqual([
      ["CLM_RESULT", "warn", 7.2, "Kesin ve hızlı sonuç iddiası"],
      ["CLM_EXPERT", "warn", 14, "Doktor/uzman/akademik unvan atfı"],
    ]);
    expect(claims[0].message).toBe(
      "0:07'deki “iki haftada kırışıklıklarım tamamen yok oldu” kesin sonuç iddiası içeriyor. Kanıtlanamıyorsa aldatıcı reklam sayılabilir; hukuki inceleme önerilir.",
    );
    expect(claims[0].precedentIds).toEqual([]);

    const s = summarize(vs);
    expect(s.count).toEqual({ fail: 1, warn: 3, pass: 0, na: 2 });
  });

  it("a late disclosure in the bottom corner fails VID_001 and INF_005 (Reels UI zones)", () => {
    const tag = text("#reklam", 18, 21.5, BOTTOM_RIGHT);
    const vs = evaluateReels(ctx({ onscreen_texts: [tag] }, { contrastByBox: { [boxKey(BOTTOM_RIGHT)]: 1.6 } }));
    const get = (id: string) => vs.find((v) => v.ruleId === id)!;

    expect(get("VID_001").status).toBe("fail");
    const inf005 = get("INF_005");
    expect(inf005.status).toBe("fail");
    expect(inf005.measured?.zone).toBe("Alt açıklama ve profil alanı");
    expect(inf005.time_s).toBe(18);
    const inf004 = get("INF_004");
    expect(inf004.status).toBe("fail");
    expect(inf004.time_s).toBe(18);
    expect(inf004.message).toContain("kontrast 1,6:1");
  });

  it("INF_004 waits for the frame measurement", () => {
    const vs = evaluateReels(ctx({ onscreen_texts: [text("Reklam", 0, 5)] }));
    const inf004 = vs.find((v) => v.ruleId === "INF_004")!;
    expect(inf004.status).toBe("na");
    expect(inf004.message).toBe("Kontrast ölçülüyor…");
  });

  it("a clean video passes every on-screen check", () => {
    const vs = evaluateReels(
      ctx(
        {
          onscreen_texts: [text("Reklam · Lumi Cosmetics", 0, 5)],
          spoken_disclosure: { present: true, start_s: 0.5, quote: "Lumi Cosmetics hakkında reklam içerir" },
        },
        { contrastByBox: { [boxKey(TOP_CENTER)]: 8 } },
      ),
    );
    expect(summarize(vs).ok).toBe(true);
    expect(vs.map((v) => [v.ruleId, v.status])).toEqual([
      ["VID_001", "pass"],
      ["INF_004", "pass"],
      ["INF_005", "pass"],
      ["VID_002", "pass"],
      ["CLM_000", "pass"],
    ]);
    expect(vs.at(-1)!.message).toBe("Videoda riskli ifade bulunmadı.");
  });
});

describe("reelsSuggestions", () => {
  it("gives one suggestion per problem, in video order (demo video)", () => {
    const s = reelsSuggestions(evaluateReels(DEMO), "Lumi Cosmetics", "lumicosmetics");
    expect(s.map((x) => [x.ruleId, x.time_s])).toEqual([
      ["VID_001", 0],
      ["VID_002", undefined],
      ["CLM_RESULT", 7.2],
      ["CLM_EXPERT", 14],
    ]);
    expect(s[0].text).toBe("İlk 3 saniyede “Reklam · Lumi Cosmetics” etiketini ekleyin ve en az 3 saniye ekranda tutun.");
    expect(s[1].text).toBe("Videonun başında sesli olarak “Lumi Cosmetics hakkında reklam içerir.” deyin.");
    expect(s[2].text).toBe("0:07'deki “iki haftada kırışıklıklarım tamamen yok oldu” cümlesini kesin veya yeniden çekin.");
    expect(s[3].text).toBe("0:14'teki “dermatoloğum önerdi” cümlesini kesin veya yeniden çekin.");
  });

  it("gives one suggestion per quote when a category has several, in video order", () => {
    const c = ctx({
      claims: [
        { t: 12, quote: "2 günde geçti", category: "absolute_result" },
        { t: 3, quote: "tamamen yok oldu", category: "absolute_result" },
        { t: 7, quote: "dermatoloğum önerdi", category: "professional_endorsement" },
      ],
    });
    const s = reelsSuggestions(evaluateReels(c), "Lumi Cosmetics", "lumicosmetics").filter((x) => x.ruleId.startsWith("CLM_"));
    expect(s.map((x) => [x.ruleId, x.time_s])).toEqual([
      ["CLM_RESULT", 3],
      ["CLM_EXPERT", 7],
      ["CLM_RESULT", 12],
    ]);
    expect(s[0].text).toBe("0:03'teki “tamamen yok oldu” cümlesini kesin veya yeniden çekin.");
  });

  it("names the UI zone to move the disclosure out of", () => {
    const vs = evaluateReels(
      ctx({ onscreen_texts: [text("#reklam", 0, 5, BOTTOM_RIGHT)] }, { contrastByBox: { [boxKey(BOTTOM_RIGHT)]: 8 } }),
    );
    const s = reelsSuggestions(vs, "Lumi Cosmetics", "lumicosmetics");
    expect(s.map((x) => x.ruleId)).toContain("INF_005");
    expect(s.find((x) => x.ruleId === "INF_005")!.text).toContain("“Alt açıklama ve profil alanı”");
  });

  it("falls back to the @handle phrase when no brand name is given", () => {
    const s = reelsSuggestions(evaluateReels(DEMO), "", "lumicosmetics");
    expect(s[0].text).toContain("“Reklam · @lumicosmetics tarafından sağlandı”");
  });
});

describe("reelsTimeline", () => {
  it("demo video: a red band for #işbirliği at 0:18 and a marker per risky claim", () => {
    const { bands, markers, collisionZone } = reelsTimeline(DEMO.facts, evaluateReels(DEMO));
    expect(bands).toEqual([
      expect.objectContaining({ start: 18, end: 21.5, tone: "fail", label: "İbare sayılmaz", box_2d: BOTTOM_RIGHT }),
    ]);
    expect(markers.map((m) => [m.t, m.tone, m.label])).toEqual([
      [7.2, "warn", "Kesin ve hızlı sonuç iddiası"],
      [14, "warn", "Doktor/uzman/akademik unvan atfı"],
    ]);
    expect(collisionZone).toBeNull();
  });

  it("one marker per quote, even when a category has several", () => {
    const c = ctx({
      claims: [
        { t: 3, quote: "tamamen yok oldu", category: "absolute_result" },
        { t: 12, quote: "2 günde geçti", category: "absolute_result" },
      ],
    });
    const { markers } = reelsTimeline(c.facts, evaluateReels(c));
    expect(markers.map((m) => [m.t, m.tone, m.quote])).toEqual([
      [3, "warn", "tamamen yok oldu"],
      [12, "warn", "2 günde geçti"],
    ]);
  });

  it("a late disclosure under the UI names both problems and tints the zone", () => {
    const c = ctx({ onscreen_texts: [text("#reklam", 18, 21.5, BOTTOM_RIGHT)] }, { contrastByBox: { [boxKey(BOTTOM_RIGHT)]: 8 } });
    const { bands, collisionZone } = reelsTimeline(c.facts, evaluateReels(c));
    expect(bands.map((b) => [b.tone, b.label])).toEqual([["fail", "Geç görünüyor · Arayüz altında"]]);
    expect(collisionZone?.name).toBe("Alt açıklama ve profil alanı");
  });

  it("a clean disclosure is a green band; a spoken disclosure is a green marker", () => {
    const c = ctx(
      {
        onscreen_texts: [text("Reklam · Lumi Cosmetics", 0, 5)],
        spoken_disclosure: { present: true, start_s: 0.5, quote: "Lumi Cosmetics hakkında reklam içerir" },
      },
      { contrastByBox: { [boxKey(TOP_CENTER)]: 8 } },
    );
    const { bands, markers } = reelsTimeline(c.facts, evaluateReels(c));
    expect(bands.map((b) => [b.tone, b.label])).toEqual([["pass", "Reklam ibaresi"]]);
    expect(markers.map((m) => [m.t, m.tone])).toEqual([[0.5, "pass"]]);
  });
});

describe("CLM_DENIAL in Reels: on-screen \"reklam değil\" (2026-12-05)", () => {
  it("fails at the second the text appears", () => {
    const v = evaluateReels({
      facts: {
        duration_s: 10,
        onscreen_texts: [{ content: "#reklam değil", start_s: 2, end_s: 5, box_2d: [100, 100, 140, 600] }],
        spoken_disclosure: { present: false, start_s: null, quote: null },
        claims: [],
      },
      brandName: "Lumi Cosmetics",
      handle: "lumi",
    });
    const row = v.find((x) => x.ruleId === "CLM_DENIAL")!;
    expect(row.status).toBe("fail");
    expect(row.time_s).toBe(2);
  });
});

describe("CLM_DENIAL in Reels edge cases (review 2026-12-05)", () => {
  const base = { spoken_disclosure: { present: false, start_s: null, quote: null }, duration_s: 20 };
  const run = (facts: Omit<ReelsFacts, "duration_s" | "spoken_disclosure">) =>
    evaluateReels({ facts: { ...base, ...facts }, brandName: "Lumi", handle: "lumi" }).find((x) => x.ruleId === "CLM_DENIAL");

  it("reads overlays on screen together (\"#reklam\" + \"değil\")", () => {
    const row = run({
      onscreen_texts: [
        { content: "#reklam", start_s: 1, end_s: 4, box_2d: [500, 100, 530, 300] },
        { content: "değil", start_s: 1, end_s: 4, box_2d: [500, 310, 530, 420] },
      ],
      claims: [],
    });
    expect(row?.quotes?.[0].quote).toBe("#reklam değil…");
    expect(row?.time_s).toBe(1);
  });

  it("an unrelated spoken denial does not hide the on-screen one", () => {
    const row = run({
      onscreen_texts: [{ content: "reklam değil", start_s: 0, end_s: 20, box_2d: [100, 100, 140, 600] }],
      claims: [{ t: 10, quote: "kendi paramla aldım", category: "ad_denial" }],
    });
    expect(row?.quotes?.map((q) => q.time_s)).toEqual([0, 10]);
  });
});

describe("Reels caption", () => {
  const ids = (c: ReelsContext) => evaluateReels(c).map((v) => v.ruleId);
  const status = (c: ReelsContext, id: string) => evaluateReels(c).find((v) => v.ruleId === id)?.status;

  it("no caption: the Reels is judged as before, without caption rows", () => {
    expect(ids(DEMO)).toEqual(ids({ ...DEMO, caption: "  " }));
    expect(ids(DEMO)).not.toContain("INF_006");
  });

  it("a caption without the disclosure fails INF_001 on the caption only", () => {
    const c = { ...DEMO, caption: "Yeni serumum çok iyi #işbirliği @lumicosmetics" };
    const inf001 = evaluateReels(c).find((v) => v.ruleId === "INF_001")!;
    expect(inf001.status).toBe("fail");
    expect(inf001.message).toContain("Açıklamada");
    expect(inf001.message).not.toContain("Görselde");
    expect(status(c, "INF_002")).toBe("warn");
    expect(status(c, "INF_006")).toBe("na");
  });

  it("a good first line passes every caption rule, and the brand on screen counts for INF_002", () => {
    const c = { ...DEMO, caption: "Reklam · @lumicosmetics tarafından sağlandı.\nYeni serumum #cilt" };
    for (const id of ["INF_001", "INF_002", "INF_003", "INF_006"]) expect(status(c, id)).toBe("pass");
    const onScreen = ctx({ onscreen_texts: [text("Reklam · Lumi Cosmetics", 0, 5)] }, { caption: "#reklam güzel serum" });
    expect(status(onScreen, "INF_002")).toBe("pass");
  });

  it("the disclosure after other tags or below “...devamı” fails, and one caption suggestion is given", () => {
    const c = { ...DEMO, caption: `${"Bugün ".repeat(30)}#cilt #reklam` };
    expect(status(c, "INF_003")).toBe("fail");
    expect(status(c, "INF_006")).toBe("fail");
    const s = reelsSuggestions(evaluateReels(c), "Lumi Cosmetics", "lumicosmetics").filter((x) => x.text.includes("Açıklamanın"));
    expect(s).toHaveLength(1);
    expect(s[0].text).toContain("“Reklam · @lumicosmetics tarafından sağlandı.”");
  });
});
