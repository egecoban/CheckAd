import { parseReport, type StoryReport } from "./report";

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

export function saveReport(report: StoryReport): boolean {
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

export function loadReport(): StoryReport | null {
  return parseReport(readStoredReport());
}
