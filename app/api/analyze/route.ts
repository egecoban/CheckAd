import { extractReelsFacts, extractStoryFacts, MissingApiKeyError } from "@/lib/ai-agent";
import type { AnalyzeResponse, ReelsAnalyzeResponse } from "@/lib/types";

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
/** Reels are ≤ 30 s (spec §4); anything this large is not a demo clip. */
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
const VIDEO_TYPES = new Set(["video/mp4", "video/quicktime", "video/webm"]);

function fail(error: string, status: number) {
  return Response.json({ ok: false, error } satisfies AnalyzeResponse, { status });
}

function agentError(err: unknown) {
  if (err instanceof MissingApiKeyError) return fail(err.message, 500);
  console.error("[analyze]", err);
  const detail = err instanceof Error ? err.message : String(err);
  return fail(`AI Agent çağrısı başarısız: ${detail}`, 502);
}

export async function POST(request: Request) {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail("İstek multipart/form-data olmalı.", 400);
  }

  const assetType = form.get("assetType");
  const file = form.get("file");

  if (!(file instanceof File)) return fail("Dosya bulunamadı.", 400);

  if (assetType === "reels") return analyzeReels(file, request.signal);
  if (assetType !== "story") return fail("assetType 'story' veya 'reels' olmalı.", 400);

  if (!IMAGE_TYPES.has(file.type)) return fail("Görsel PNG, JPEG veya WebP olmalı.", 415);
  if (file.size > MAX_IMAGE_BYTES) return fail("Görsel 8 MB'tan büyük olamaz.", 413);

  const started = Date.now();
  try {
    const base64 = Buffer.from(await file.arrayBuffer()).toString("base64");
    // request.signal: when the browser gives up, the AI Agent call and the fallback chain stop too.
    const { facts, model } = await extractStoryFacts({ base64, mimeType: file.type }, request.signal);
    return Response.json({
      ok: true,
      assetType: "story",
      facts,
      meta: { model, ms: Date.now() - started },
    } satisfies AnalyzeResponse);
  } catch (err) {
    return agentError(err);
  }
}

async function analyzeReels(file: File, signal: AbortSignal) {
  if (!VIDEO_TYPES.has(file.type)) return fail("Video MP4, MOV veya WebM olmalı.", 415);
  if (file.size > MAX_VIDEO_BYTES) return fail("Video 50 MB'tan büyük olamaz.", 413);

  const started = Date.now();
  try {
    const data = Buffer.from(await file.arrayBuffer());
    const { facts, model, tokens, fps } = await extractReelsFacts({ data, mimeType: file.type }, signal);
    return Response.json({
      ok: true,
      assetType: "reels",
      facts,
      meta: { model, ms: Date.now() - started, tokens, fps },
    } satisfies ReelsAnalyzeResponse);
  } catch (err) {
    return agentError(err);
  }
}
