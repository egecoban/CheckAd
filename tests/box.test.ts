import { describe, expect, it } from "vitest";
import { boxToPercentStyle, boxToRect, normalizeBox } from "@/lib/box";

describe("normalizeBox", () => {
  it("keeps a valid box unchanged", () => {
    expect(normalizeBox([880, 610, 905, 720])).toEqual([880, 610, 905, 720]);
  });

  it("clamps values outside 0–1000", () => {
    expect(normalizeBox([-5, 10, 1200, 990])).toEqual([0, 10, 1000, 990]);
  });

  it("swaps reversed min/max", () => {
    expect(normalizeBox([905, 720, 880, 610])).toEqual([880, 610, 905, 720]);
  });

  it("accepts numeric strings", () => {
    expect(normalizeBox(["1", "2", "3", "4"])).toEqual([1, 2, 3, 4]);
  });

  it("rejects malformed input", () => {
    expect(normalizeBox([1, 2, 3])).toBeNull();
    expect(normalizeBox("nope")).toBeNull();
    expect(normalizeBox([1, 2, "x", 4])).toBeNull();
  });
});

describe("boxToRect", () => {
  it("maps to pixels for a 1080×1920 story", () => {
    expect(boxToRect([500, 250, 750, 500], 1080, 1920)).toEqual({
      x: 270,
      y: 960,
      w: 270,
      h: 480,
    });
  });
});

describe("boxToPercentStyle", () => {
  it("maps to CSS percentages", () => {
    expect(boxToPercentStyle([100, 200, 300, 600])).toEqual({
      top: "10%",
      left: "20%",
      width: "40%",
      height: "20%",
    });
  });
});
