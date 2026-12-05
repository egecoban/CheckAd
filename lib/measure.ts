import { boxToRect } from "./box";
import { boxKey, measureContrast } from "./pixel";
import type { Box2D } from "./types";

/** Measures the contrast inside each box of whatever is drawn on the canvas (spec §8). */
function measureDrawn(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  boxes: Box2D[],
): Record<string, number> {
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

function canvas2d(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas desteklenmiyor.");
  return ctx;
}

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
  const ctx = canvas2d(width, height);
  ctx.drawImage(img, 0, 0);
  return measureDrawn(ctx, width, height, boxes);
}

function once(target: HTMLMediaElement, event: string, timeoutMs = 10_000): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => done(new Error("Video karesi okunamadı.")), timeoutMs);
    const onEvent = () => done();
    const onError = () => done(new Error("Video açılamadı."));
    function done(err?: Error) {
      clearTimeout(timer);
      target.removeEventListener(event, onEvent);
      target.removeEventListener("error", onError);
      if (err) reject(err);
      else resolve();
    }
    target.addEventListener(event, onEvent);
    target.addEventListener("error", onError);
  });
}

/**
 * Browser only. Seeks a hidden copy of the video to `time_s`, waits for `seeked`, draws that frame on a
 * canvas at the video's own resolution and measures each box like an image (spec §8, video).
 */
export async function measureContrastInVideo(
  src: string,
  time_s: number,
  boxes: Box2D[],
): Promise<Record<string, number>> {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  try {
    const loaded = once(video, "loadeddata");
    video.src = src;
    await loaded;

    const target = Math.min(Math.max(0, time_s), Math.max(0, video.duration - 0.05));
    if (Math.abs(video.currentTime - target) > 0.001) {
      const seeked = once(video, "seeked");
      video.currentTime = target;
      await seeked;
    }

    const width = video.videoWidth;
    const height = video.videoHeight;
    if (!width || !height) throw new Error("Video karesi okunamadı.");
    const ctx = canvas2d(width, height);
    ctx.drawImage(video, 0, 0, width, height);
    return measureDrawn(ctx, width, height, boxes);
  } finally {
    video.removeAttribute("src");
    video.load();
  }
}
