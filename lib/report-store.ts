import { parseReport, type Report } from "./report";

/** Browser only. Keeps the latest report in localStorage so /report can open it in a new tab. */

const KEY = "checkad:report";

/** Re-encodes an image (blob URL) as a JPEG data URL, longest edge at most `maxEdge` px. */
export async function imageToDataUrl(
  src: string,
  maxEdge = 1000,
): Promise<string> {
  const img = new Image();
  img.src = src;
  await img.decode();
  const scale = Math.min(
    1,
    maxEdge / Math.max(img.naturalWidth, img.naturalHeight),
  );
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas desteklenmiyor.");
  ctx.fillStyle = "#ffffff"; // JPEG has no alpha: transparent areas print white, not black
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.88);
}

/** One frame of a video (blob URL) at `t` seconds as a JPEG data URL, longest edge at most `maxEdge` px. */
export async function videoFrameToDataUrl(src: string, t: number, maxEdge = 1000): Promise<string> {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  const once = (event: string) =>
    new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Video karesi okunamadı.")), 10_000);
      video.addEventListener(event, () => (clearTimeout(timer), resolve()), { once: true });
      video.addEventListener("error", () => (clearTimeout(timer), reject(new Error("Video açılamadı."))), { once: true });
    });
  try {
    const loaded = once("loadeddata");
    video.src = src;
    await loaded;
    const target = Math.min(Math.max(0, t), Math.max(0, video.duration - 0.05));
    if (Math.abs(video.currentTime - target) > 0.001) {
      const seeked = once("seeked");
      video.currentTime = target;
      await seeked;
    }
    const scale = Math.min(1, maxEdge / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas desteklenmiyor.");
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.88);
  } finally {
    video.removeAttribute("src");
    video.load();
  }
}

export function saveReport(report: Report): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(report));
    window.dispatchEvent(new StorageEvent("storage", { key: KEY }));
    return true;
  } catch {
    return false; // quota or private mode
  }
}

export function readStoredReport(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function subscribeReport(onChange: () => void): () => void {
  const handler = (e: StorageEvent) => {
    if (e.key === KEY || e.key === null) onChange();
  };
  window.addEventListener("storage", handler);
  return () => window.removeEventListener("storage", handler);
}

export function loadReport(): Report | null {
  return parseReport(readStoredReport());
}
