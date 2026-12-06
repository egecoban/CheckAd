import type { Box2D } from "./types";

const clamp = (n: number) => Math.min(1000, Math.max(0, n));

/**
 * Makes a AI Agent box safe to use: numbers only, clamped to 0–1000,
 * min/max swapped if the model returned them reversed.
 * Returns null when the input is not a 4-number array.
 */
export function normalizeBox(input: unknown): Box2D | null {
  if (!Array.isArray(input) || input.length !== 4) return null;
  const nums = input.map(Number);
  if (nums.some((n) => !Number.isFinite(n))) return null;
  const [a, b, c, d] = nums.map(clamp);
  return [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)];
}

/** Converts a normalized box to a pixel rectangle for an image of the given size. */
export function boxToRect(box: Box2D, width: number, height: number) {
  const [ymin, xmin, ymax, xmax] = box;
  return {
    x: (xmin / 1000) * width,
    y: (ymin / 1000) * height,
    w: ((xmax - xmin) / 1000) * width,
    h: ((ymax - ymin) / 1000) * height,
  };
}

/** Converts a normalized box to CSS percentages for an overlay on a scaled image. */
export function boxToPercentStyle(box: Box2D) {
  const [ymin, xmin, ymax, xmax] = box;
  return {
    top: `${ymin / 10}%`,
    left: `${xmin / 10}%`,
    width: `${(xmax - xmin) / 10}%`,
    height: `${(ymax - ymin) / 10}%`,
  };
}
