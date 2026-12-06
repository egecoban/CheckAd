import type { AnalyzeMeta } from "./types";

/**
 * Browser only. The campaign agent's tools that talk to the outside: reading an item with AI Agent
 * (/api/analyze, the same route /story and /reels use) and fingerprinting files for the audit record.
 */

export type Reading<T> = { facts: T; meta: AnalyzeMeta | null; demo: boolean };

/**
 * Reads a story or Reels with AI Agent. Falls back to `recorded` (the demo campaign's saved AI Agent output)
 * when the call fails or demo mode is forced; returns the error text when there is nothing to fall back to.
 */
export async function readAsset<T>(
  kind: "story" | "reels",
  file: File,
  recorded: T | null,
  { forceDemo, timeoutMs }: { forceDemo: boolean; timeoutMs: number },
): Promise<Reading<T> | { error: string }> {
  let error = "Okunamadı.";
  if (!forceDemo) {
    try {
      const body = new FormData();
      body.set("assetType", kind);
      body.set("file", file);
      const res = await fetch("/api/analyze", { method: "POST", body, signal: AbortSignal.timeout(timeoutMs) });
      const data = (await res.json()) as { ok: true; facts: T; meta: AnalyzeMeta } | { ok: false; error: string };
      if (data.ok) return { facts: data.facts, meta: data.meta, demo: false };
      error = data.error;
    } catch (err) {
      error =
        err instanceof DOMException && err.name === "TimeoutError"
          ? `${timeoutMs / 1000} saniyede okunamadı.`
          : "Sunucuya ulaşılamadı.";
    }
  }
  // Demo assets answer instantly; the processor paces the steps (data/demo-campaign.json analysisMs).
  if (recorded) return { facts: recorded, meta: null, demo: true };
  return { error };
}

/** SHA-256 of a file, hex: shows in the audit record that the file was not changed afterwards. */
export async function sha256(file: Blob): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
