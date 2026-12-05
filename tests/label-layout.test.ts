import { describe, expect, it } from "vitest";
import { placeLabels, type Rect } from "@/lib/label-layout";

const W = 400;
const H = 800;
const chip = { w: 80, h: 20 };

describe("placeLabels", () => {
  it("puts the chip above the box, right-aligned, when that is free", () => {
    const box: Rect = { x: 50, y: 300, w: 300, h: 40 };
    const [p] = placeLabels([{ box, ...chip }], [], W, H);
    expect(p).toEqual({ x: 270, y: 276, crowded: false });
  });

  it("moves below when the text above would be covered", () => {
    const box: Rect = { x: 50, y: 300, w: 300, h: 40 };
    const textAbove: Rect = { x: 40, y: 250, w: 320, h: 45 };
    const [p] = placeLabels([{ box, ...chip }], [textAbove], W, H);
    expect(p.y).toBe(344);
    expect(p.crowded).toBe(false);
  });

  it("does not stack two chips on the same spot", () => {
    const a: Rect = { x: 50, y: 300, w: 300, h: 40 };
    const b: Rect = { x: 50, y: 300, w: 300, h: 40 };
    const [p, q] = placeLabels([{ box: a, ...chip }, { box: b, ...chip }], [], W, H);
    expect([p.x, p.y]).not.toEqual([q.x, q.y]);
    expect(q.crowded).toBe(false);
  });

  it("is crowded when every spot covers text, and never leaves the image", () => {
    const box: Rect = { x: 20, y: 300, w: 360, h: 40 };
    const above: Rect = { x: 0, y: 250, w: W, h: 48 };
    const below: Rect = { x: 0, y: 342, w: W, h: 48 };
    const [p] = placeLabels([{ box, ...chip }], [above, below], W, H);
    expect(p.crowded).toBe(true);
    expect(p.x).toBeGreaterThanOrEqual(0);
    expect(p.x + chip.w).toBeLessThanOrEqual(W);
  });

  it("drops below a box at the top edge", () => {
    const box: Rect = { x: 50, y: 5, w: 300, h: 30 };
    const [p] = placeLabels([{ box, ...chip }], [], W, H);
    expect(p.y).toBe(39);
  });
});
