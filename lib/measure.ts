import { boxToRect } from "./box";
import { boxKey, measureContrast } from "./pixel";
import type { Box2D } from "./types";

/**
 * Browser only. Draws the image on a canvas at full resolution and measures the text/background
 * contrast inside each box (spec §8). Boxes with no usable pixels are left out of the result.
 */
export async function measureContrastByBox(src: string, boxes: Box2D[]): Promise<Record<string, number>> {
  const img = new Image();
  img.src = src;
  await img.decode();

  const width = img.naturalWidth;
  const height = img.naturalHeight;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas desteklenmiyor.");
  ctx.drawImage(img, 0, 0);

  const result: Record<string, number> = {};
  for (const box of boxes) {
    const r = boxToRect(box, width, height);
    const x = Math.max(0, Math.floor(r.x));
    const y = Math.max(0, Math.floor(r.y));
    const w = Math.min(width - x, Math.max(1, Math.ceil(r.w)));
    const h = Math.min(height - y, Math.max(1, Math.ceil(r.h)));
    if (w <= 0 || h <= 0) continue;
    const measured = measureContrast(ctx.getImageData(x, y, w, h).data);
    if (measured) result[boxKey(box)] = measured.contrast;
  }
  return result;
}
