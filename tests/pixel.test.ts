import { describe, expect, it } from "vitest";
import {
  contrastRatio,
  heightRatio,
  measureContrast,
  overlapRatio,
  relativeLuminance,
  worstOverlap,
  type RGB,
  type Zone,
} from "@/lib/pixel";

/** RGBA array with `textShare` of pixels in the text color, the rest in the background color. */
function patch(text: RGB, bg: RGB, total = 400, textShare = 0.2) {
  const out: number[] = [];
  const textCount = Math.round(total * textShare);
  for (let i = 0; i < total; i++) out.push(...(i < textCount ? text : bg), 255);
  return out;
}

describe("luminance and contrast", () => {
  it("matches WCAG reference values", () => {
    expect(relativeLuminance([0, 0, 0])).toBe(0);
    expect(relativeLuminance([255, 255, 255])).toBeCloseTo(1, 5);
    expect(contrastRatio(1, 0)).toBeCloseTo(21, 5);
    // #767676 on white is the classic 4.54:1
    expect(contrastRatio(relativeLuminance([255, 255, 255]), relativeLuminance([118, 118, 118]))).toBeCloseTo(4.54, 2);
  });

  it("is symmetric", () => {
    expect(contrastRatio(0.2, 0.8)).toBe(contrastRatio(0.8, 0.2));
  });
});

describe("measureContrast", () => {
  it("finds black text on white as ~21:1", () => {
    const r = measureContrast(patch([0, 0, 0], [255, 255, 255]))!;
    expect(r.contrast).toBeGreaterThan(20);
    expect(r.dark).toEqual([0, 0, 0]);
    expect(r.light).toEqual([255, 255, 255]);
  });

  it("flags pale pink text on pink as low contrast", () => {
    const r = measureContrast(patch([251, 227, 232], [242, 167, 181]))!;
    expect(r.contrast).toBeLessThan(2);
  });

  it("works for light text on a dark ground", () => {
    const r = measureContrast(patch([255, 255, 255], [20, 20, 20], 400, 0.25))!;
    expect(r.contrast).toBeGreaterThan(15);
  });

  it("ignores transparent pixels and handles empty input", () => {
    expect(measureContrast([])).toBeNull();
    expect(measureContrast([0, 0, 0, 0, 255, 255, 255, 0])).toBeNull();
  });

  it("a flat patch has contrast 1", () => {
    expect(measureContrast(patch([90, 90, 90], [90, 90, 90]))!.contrast).toBeCloseTo(1, 5);
  });
});

describe("geometry", () => {
  const bottom: Zone = { name: "Alt", x: 0, y: 0.88, w: 1, h: 0.12 };
  const top: Zone = { name: "Üst", x: 0, y: 0, w: 1, h: 0.11 };

  it("heightRatio", () => {
    expect(heightRatio([880, 0, 905, 100])).toBeCloseTo(0.025, 6);
  });

  it("box fully inside a zone overlaps 100%", () => {
    expect(overlapRatio([890, 820, 910, 960], bottom)).toBeCloseTo(1, 6);
  });

  it("box half inside a zone overlaps 50%", () => {
    expect(overlapRatio([860, 0, 900, 100], bottom)).toBeCloseTo(0.5, 6);
  });

  it("box outside all zones does not overlap", () => {
    expect(overlapRatio([130, 40, 165, 500], top)).toBe(0);
    expect(worstOverlap([130, 40, 165, 500], [top, bottom])).toBeNull();
  });

  it("zero-area box gives 0", () => {
    expect(overlapRatio([900, 10, 900, 50], bottom)).toBe(0);
  });

  it("worstOverlap picks the zone covering most of the box", () => {
    const w = worstOverlap([870, 0, 920, 100], [top, bottom])!;
    expect(w.zone.name).toBe("Alt");
    expect(w.ratio).toBeCloseTo(0.8, 6);
  });
});
