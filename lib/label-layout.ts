/**
 * Where to put the label chip of each annotated box so it covers no text: the other boxes, every text
 * AI Agent read (`obstacles`), and the chips already placed. Pure; all values in pixels of the shown image.
 */

export type Rect = { x: number; y: number; w: number; h: number };

export type LabelRequest = {
  /** The box as drawn (already including its outline). */
  box: Rect;
  /** Chip size. */
  w: number;
  h: number;
};

export type LabelPlacement = {
  /** Best spot found (the one with the least covered text). */
  x: number;
  y: number;
  /** True when the best spot still covers text: show a small badge instead, the chip only on hover. */
  crowded: boolean;
};

/** Weights: covering a flagged box is worse than covering plain text; chips must not stack. */
const WEIGHT = { box: 3, text: 1, chip: 5 } as const;
/** Overlap below this share of the chip's area is a touch, not a covered word. */
const TOLERANCE = 0.04;

function overlap(a: Rect, b: Rect): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

/** Spots around a box, in order of preference: above, below, then beside it. */
function candidates(box: Rect, w: number, h: number, gap: number): Rect[] {
  const right = box.x + box.w - w;
  const left = box.x;
  const above = box.y - gap - h;
  const below = box.y + box.h + gap;
  const middle = box.y + (box.h - h) / 2;
  return [
    { x: right, y: above, w, h },
    { x: left, y: above, w, h },
    { x: right, y: below, w, h },
    { x: left, y: below, w, h },
    { x: box.x + box.w + gap, y: middle, w, h },
    { x: box.x - gap - w, y: middle, w, h },
  ];
}

function inside(r: Rect, width: number, height: number): boolean {
  return r.x >= 0 && r.y >= 0 && r.x + r.w <= width && r.y + r.h <= height;
}

/**
 * Places labels in the given order (the worst problems first get the free spots). Spots outside the
 * image are never used; if none is inside, the chip is pushed back inside above the box and marked crowded.
 */
export function placeLabels(
  labels: LabelRequest[],
  obstacles: Rect[],
  width: number,
  height: number,
  gap = 4,
): LabelPlacement[] {
  const placed: Rect[] = [];
  const cost = (r: Rect) =>
    labels.reduce((sum, l) => sum + overlap(r, l.box) * WEIGHT.box, 0) +
    obstacles.reduce((sum, o) => sum + overlap(r, o) * WEIGHT.text, 0) +
    placed.reduce((sum, c) => sum + overlap(r, c) * WEIGHT.chip, 0);

  return labels.map(({ box, w, h }) => {
    let best: { rect: Rect; cost: number } | null = null;
    for (const rect of candidates(box, w, h, gap)) {
      if (!inside(rect, width, height)) continue;
      const c = cost(rect);
      if (!best || c < best.cost) best = { rect, cost: c };
      if (c === 0) break;
    }
    if (!best) {
      const rect = {
        x: Math.min(Math.max(0, box.x + box.w - w), Math.max(0, width - w)),
        y: Math.min(Math.max(0, box.y - gap - h), Math.max(0, height - h)),
        w,
        h,
      };
      best = { rect, cost: Infinity };
    }
    const crowded = best.cost > TOLERANCE * w * h * WEIGHT.text;
    if (!crowded) placed.push(best.rect);
    return { x: best.rect.x, y: best.rect.y, crowded };
  });
}
