import type { Box2D } from "./types";

/**
 * Pixel measurements (spec §8). Pure functions over RGBA arrays, so they run the same
 * in the browser (canvas getImageData) and in tests. No AI involved.
 */

export type RGB = [number, number, number];

/** A platform UI region as fractions of the image (0–1). */
export type Zone = { name: string; x: number; y: number; w: number; h: number };

const channel = (c: number) => {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};

/** WCAG relative luminance of an sRGB color (0 = black, 1 = white). */
export function relativeLuminance([r, g, b]: RGB): number {
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** WCAG contrast ratio between two luminances, 1–21. */
export function contrastRatio(a: number, b: number): number {
  const [hi, lo] = a >= b ? [a, b] : [b, a];
  return (hi + 0.05) / (lo + 0.05);
}

export type ContrastResult = {
  contrast: number;
  /** Mean color of the darkest pixels (usually text on a light ground, or the ground under light text). */
  dark: RGB;
  light: RGB;
};

/**
 * Estimates text/background contrast inside a text box: the mean colors of the darkest and the
 * lightest `fraction` of pixels stand for text and background (spec §8 step 3). Fully transparent
 * pixels are ignored. Returns null when there are no usable pixels.
 */
export function measureContrast(rgba: ArrayLike<number>, fraction = 0.15): ContrastResult | null {
  const pixels: { lum: number; rgb: RGB }[] = [];
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    if (rgba[i + 3] === 0) continue;
    const rgb: RGB = [rgba[i], rgba[i + 1], rgba[i + 2]];
    pixels.push({ lum: relativeLuminance(rgb), rgb });
  }
  if (pixels.length === 0) return null;
  pixels.sort((a, b) => a.lum - b.lum);
  const n = Math.max(1, Math.round(pixels.length * fraction));
  const mean = (list: { rgb: RGB }[]): RGB =>
    [0, 1, 2].map((c) => list.reduce((sum, p) => sum + p.rgb[c], 0) / list.length) as RGB;
  const dark = mean(pixels.slice(0, n));
  const light = mean(pixels.slice(-n));
  return { contrast: contrastRatio(relativeLuminance(light), relativeLuminance(dark)), dark, light };
}

/** Height of a box as a fraction of the image height. */
export function heightRatio(box: Box2D): number {
  return (box[2] - box[0]) / 1000;
}

/**
 * Share of the box's area that lies inside the zone (0–1). Zero-area boxes give 0.
 * Computed in the boxes' 0–1000 units so a box exactly at a threshold is not tipped over by float error.
 */
export function overlapRatio(box: Box2D, zone: Zone): number {
  const [ymin, xmin, ymax, xmax] = box;
  const zx = Math.round(zone.x * 1000);
  const zy = Math.round(zone.y * 1000);
  const zx2 = Math.round((zone.x + zone.w) * 1000);
  const zy2 = Math.round((zone.y + zone.h) * 1000);
  const area = (ymax - ymin) * (xmax - xmin);
  if (area <= 0) return 0;
  const w = Math.min(xmax, zx2) - Math.max(xmin, zx);
  const h = Math.min(ymax, zy2) - Math.max(ymin, zy);
  return w > 0 && h > 0 ? (w * h) / area : 0;
}

/** The zone covering the largest share of the box, or null when none touches it. */
export function worstOverlap(box: Box2D, zones: Zone[]): { ratio: number; zone: Zone } | null {
  let worst: { ratio: number; zone: Zone } | null = null;
  for (const zone of zones) {
    const ratio = overlapRatio(box, zone);
    if (ratio > 0 && (!worst || ratio > worst.ratio)) worst = { ratio, zone };
  }
  return worst;
}

/** Stable key for a box, used to attach measurements to it. */
export const boxKey = (box: Box2D) => box.join(",");
