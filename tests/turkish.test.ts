import { describe, expect, it } from "vitest";
import { foldTr, normalizeHandle, normalizeTr, tokenize } from "@/lib/turkish";

describe("normalizeTr", () => {
  it("lowercases with Turkish rules", () => {
    expect(normalizeTr("TANITIM")).toBe("tanıtım");
    expect(normalizeTr("İŞBİRLİĞİ")).toBe("işbirliği");
    expect(normalizeTr("REKLAM")).toBe("reklam");
  });

  it("treats composed and decomposed forms the same", () => {
    expect(normalizeTr("ş")).toBe(normalizeTr("ş"));
  });
});

describe("foldTr", () => {
  it("matches foreign brand names written in capitals", () => {
    expect(foldTr("LUMI COSMETICS")).toBe(foldTr("Lumi Cosmetics"));
    expect(foldTr("TANITIM")).toBe("tanitim");
  });

  it("keeps the string length so indexes stay valid", () => {
    const s = "İŞBİRLİĞİ · LUMI";
    expect(foldTr(s)).toHaveLength(s.normalize("NFC").length);
  });
});

describe("tokenize", () => {
  it("splits words, hashtags and mentions with positions", () => {
    const tokens = tokenize("Reklam #işbirliği @lumi'ye teşekkürler");
    expect(tokens.map((t) => t.raw)).toEqual(["Reklam", "#işbirliği", "@lumi'ye", "teşekkürler"]);
    expect(tokens[1]).toMatchObject({ prefix: "#", word: "işbirliği", start: 7, end: 17 });
    expect(tokens[2].prefix).toBe("@");
  });

  it("keeps dotted handles together", () => {
    expect(tokenize("@lumi.cosmetics tarafından").map((t) => t.raw)).toEqual(["@lumi.cosmetics", "tarafından"]);
  });
});

describe("normalizeHandle", () => {
  it("strips @ and lowercases", () => {
    expect(normalizeHandle(" @Lumi.Cosmetics ")).toBe("lumi.cosmetics");
  });
});
