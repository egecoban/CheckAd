import { describe, expect, it } from "vitest";
import {
  fixedProblems,
  parseReport,
  reportId,
  reportPrecedentIds,
  type StoryReport,
} from "@/lib/report";
import type { Violation } from "@/lib/types";

const v = (
  ruleId: string,
  status: Violation["status"],
  precedentIds: string[] = [],
): Violation => ({
  ruleId,
  status,
  title: ruleId,
  message: "",
  article: "",
  interpretation: false,
  precedentIds,
});

const report: StoryReport = {
  version: 1,
  id: "CA-1",
  createdAt: "2026-12-05T11:32:07.000Z",
  brandName: "Lumi Cosmetics",
  handle: "lumicosmetics",
  after: {
    image: "data:image/jpeg;base64,AA",
    violations: [v("INF_001", "pass")],
    caption: "",
    reading: { kind: "demo" },
  },
  before: {
    image: "data:image/jpeg;base64,AA",
    violations: [
      v("INF_001", "fail", ["RK374_INFLUENCER"]),
      v("INF_002", "warn", ["RK374_INFLUENCER"]),
      v("INF_006", "na"),
    ],
    caption: "",
    reading: { kind: "live", model: "gemini", ms: 4000 },
  },
};

describe("reportId", () => {
  it("uses Turkey's local time", () => {
    expect(reportId(new Date("2026-12-05T11:32:07Z"))).toBe(
      "CA-20261205-143207",
    );
  });
  it("rolls over the date at Turkish midnight", () => {
    expect(reportId(new Date("2026-12-05T22:00:00Z"))).toBe(
      "CA-20261206-010000",
    );
  });
});

describe("report contents", () => {
  it("lists only the problems that were fixed", () => {
    expect(fixedProblems(report).map((x) => x.ruleId)).toEqual([
      "INF_001",
      "INF_002",
    ]);
  });
  it("collects precedents from before and after once", () => {
    expect(reportPrecedentIds(report)).toEqual(["RK374_INFLUENCER"]);
  });
});

describe("parseReport", () => {
  it("round-trips a stored report", () => {
    expect(parseReport(JSON.stringify(report))).toEqual(report);
  });
  it("rejects missing, damaged or foreign data", () => {
    expect(parseReport(null)).toBeNull();
    expect(parseReport("{not json")).toBeNull();
    expect(parseReport(JSON.stringify({ ...report, version: 2 }))).toBeNull();
    expect(
      parseReport(
        JSON.stringify({
          ...report,
          after: { ...report.after, image: "javascript:alert(1)" },
        }),
      ),
    ).toBeNull();
    const unknownRule = { ...report.after, violations: [v("INF_999", "pass")] };
    expect(
      parseReport(JSON.stringify({ ...report, after: unknownRule })),
    ).toBeNull();
  });
});
