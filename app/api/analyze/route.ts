import { extractStoryFacts, MissingApiKeyError } from "@/lib/gemini";
import type { AnalyzeResponse } from "@/lib/types";

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

function fail(error: string, status: number) {
  return Response.json({ ok: false, error } satisfies AnalyzeResponse, { status });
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

  if (assetType === "reels") return fail("Reels analizi henüz hazır değil (M5).", 501);
  if (assetType !== "story") return fail("assetType 'story' veya 'reels' olmalı.", 400);

  if (!IMAGE_TYPES.has(file.type)) return fail("Görsel PNG, JPEG veya WebP olmalı.", 415);
  if (file.size > MAX_IMAGE_BYTES) return fail("Görsel 8 MB'tan büyük olamaz.", 413);

  const started = Date.now();
  try {
    const base64 = Buffer.from(await file.arrayBuffer()).toString("base64");
    const { facts, model } = await extractStoryFacts({ base64, mimeType: file.type });
    return Response.json({
      ok: true,
      assetType: "story",
      facts,
      meta: { model, ms: Date.now() - started },
    } satisfies AnalyzeResponse);
  } catch (err) {
    if (err instanceof MissingApiKeyError) return fail(err.message, 500);
    console.error("[analyze]", err);
    const detail = err instanceof Error ? err.message : String(err);
    return fail(`Gemini çağrısı başarısız: ${detail}`, 502);
  }
}
