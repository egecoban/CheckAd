import { describe, expect, it } from "vitest";
import {
  bandsAt,
  fixedProblems,
  parseReport,
  reelsFrameTime,
  reportId,
  reportPrecedentIds,
  type ReelsReport,
  type StoryReport,
} from "@/lib/report";
import type { TimelineBand, TimelineMarker } from "@/lib/reels-view";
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
    reading: { kind: "live", model: "ai-agent", ms: 4000 },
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

describe("Reels report (2026-12-05)", () => {
  const band = (start: number, end: number, tone: TimelineBand["tone"]): TimelineBand => ({
    id: `b-${start}`,
    start,
    end,
    tone,
    label: tone,
    content: "#reklam",
    box_2d: [890, 715, 922, 905],
  });
  const marker = (t: number): TimelineMarker => ({ id: `m-${t}`, t, tone: "warn", label: "Kesin sonuç", quote: "…" });
  const reels: ReelsReport = {
    version: 1,
    kind: "reels",
    id: "CA-2",
    createdAt: "2026-12-05T11:32:07.000Z",
    brandName: "Lumi Cosmetics",
    handle: "lumicosmetics",
    frame: "data:image/jpeg;base64,AAAA",
    frameTime: 7.4,
    duration: 9.5,
    bands: [band(6.8, 8, "fail")],
    markers: [marker(3.8)],
    violations: [v("VID_001", "fail", ["RK374_INFLUENCER"]), v("CLM_RESULT", "warn")],
    reading: { kind: "demo" },
  };

  it("shows the middle of the first problem band, else the first marker, else 0", () => {
    expect(reelsFrameTime([band(1, 2, "pass"), band(6.8, 8, "fail")], [])).toBeCloseTo(7.4);
    expect(reelsFrameTime([], [marker(3.8)])).toBe(3.8);
    expect(reelsFrameTime([], [])).toBe(0);
  });

  it("draws only the boxes on screen at the frame's second", () => {
    expect(bandsAt([band(1, 2, "pass"), band(6.8, 8, "fail")], 7.4).map((b) => b.start)).toEqual([6.8]);
  });

  it("round-trips, collects its precedents, and rejects a broken one", () => {
    expect(parseReport(JSON.stringify(reels))).toEqual(reels);
    expect(reportPrecedentIds(reels)).toEqual(["RK374_INFLUENCER"]);
    expect(parseReport(JSON.stringify({ ...reels, frame: "http://x" }))).toBeNull();
    expect(parseReport(JSON.stringify({ ...reels, bands: [{ start: 1 }] }))).toBeNull();
  });
});
