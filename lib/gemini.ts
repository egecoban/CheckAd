import "server-only";
import { FileState, GoogleGenAI, ThinkingLevel, Type, type Part, type Schema } from "@google/genai";
import { normalizeBox } from "./box";
import { modelChain, parseModelList, withModelFallback } from "./model-fallback";
import { CLAIM_CATEGORY_IDS, claimCategoryPromptList } from "./claim-categories";
import {
  SUBJECT_KINDS,
  TEXT_KINDS,
  VISUAL_FLAGS,
  type Claim,
  type InputTokens,
  type OnscreenText,
  type ReelsFacts,
  type SpokenLine,
  type StoryClaim,
  type StoryFacts,
  type StorySubject,
  type StoryText,
  type SubjectKind,
  type TextKind,
  type VisualFlag,
} from "./types";

/**
 * Gemini only extracts facts. It never decides whether something is a violation:
 * that is the job of lib/rules/*.
 */

// Benchmarked 2026-12-05 on the test story (scripts/bench-gemini.mjs): gemini-3.5-flash
// boxes the small tag within ±1/1000 in 3–6 s; gemini-3.8-flash is as accurate but took 80–90 s.
// Override with GEMINI_MODEL.
const DEFAULT_MODEL = "gemini-3.5-flash";

export function getModelName() {
  return process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;
}

/**
 * Free-tier models tried in order when the main one is out of quota (429), overloaded (5xx) or gone (404).
 * Checked 2026-12-05 against this project's request config (JSON schema + thinkingLevel) and the AI Studio
 * free-tier limits; box = the test story's small "#işbirliği" tag (gemini-3.5-flash: [892,863,907,962]).
 * - gemini-3.5-flash-lite, gemini-3.1-flash-lite: 500/day, 15/min; 2–4 s, box within ±5/1000; also
 *   return faces/products well. First in line: fast and steady.
 * - gemini-4-hydrogen: 20/day, 5/min; accurate (box [891,860,908,962]) but often busy: of 7 calls on
 *   2026-12-05, 4 were 503 or took 12–30+ s. Kept behind the lite models.
 * - gemini-3.6-flash: 20/day, 5/min (same family and limit as the main model).
 * Same-file comparison on 2026-12-05 (5 demo stories ×2, reels-bad.mp4): 3.5-flash-lite gave the same
 * decisions every run; 3.1-flash-lite read the Reels "#reklam" as on screen 0–10 s (really 6.8–8 s), so
 * VID_001 passed a failing video: it is left out of the Reels chain. Hydrogen timed out on 3 of 5 stories
 * at 12 s, so it goes last.
 * Left out: gemini-3.7/3.8-flash and flash-latest (free, but 70–110 s), gemini-3-flash-preview (404 through
 * the SDK), Pro models (no free tier), 2.5 models (closed to new keys), Gemma (no thinkingLevel).
 * Override with GEMINI_FALLBACK_MODELS (comma-separated; "none" for no fallback; empty = this list).
 */
const DEFAULT_FALLBACK_MODELS = {
  story: ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.6-flash", "gemini-4-hydrogen"],
  reels: ["gemini-3.5-flash-lite", "gemini-3.6-flash", "gemini-4-hydrogen"],
} as const;

/** The model chain for one request: GEMINI_MODEL (or the default), then the fallbacks for that asset type. */
export function getModelChain(asset: "story" | "reels"): string[] {
  const env = process.env.GEMINI_FALLBACK_MODELS?.trim();
  const fallbacks = !env ? [...DEFAULT_FALLBACK_MODELS[asset]] : env.toLowerCase() === "none" ? [] : parseModelList(env);
  return modelChain(getModelName(), fallbacks);
}

let client: GoogleGenAI | null = null;
function getClient() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new MissingApiKeyError();
  client ??= new GoogleGenAI({ apiKey });
  return client;
}

export class MissingApiKeyError extends Error {
  constructor() {
    super("GEMINI_API_KEY tanımlı değil. .env.local dosyasına ekleyin.");
  }
}

const STORY_PROMPT = `You are a precise OCR and layout extraction tool. You do not judge or interpret.

Return EVERY legible piece of text in this image, including very small, faint, low-contrast or partially hidden text, stickers and text near the edges.

Rules:
- One item per text line. Hashtags (#...) and mentions (@...) are ALWAYS separate items, even when they sit on the same line as other text.
- "content": the text exactly as written, preserving Turkish characters (ç, ğ, ı, İ, ö, ş, ü) and the original case. Do not translate or correct.
- "box_2d": a TIGHT box around the glyphs only, as [ymin, xmin, ymax, xmax], each an integer normalized to 0-1000 relative to the full image.
- "kind": "hashtag" if it starts with #, "mention" if it starts with @, "disclosure" if it is a standalone advertising label word such as "Reklam" or "Tanıtım" without #, otherwise "other".
- "brands_visible": brand or company names that are visibly written or shown as a logo. Empty array if none.
- Do not invent text. If nothing is legible, return an empty "texts" array.

Also list risky advertising claims in "claims". For each sentence in the image (it may span several lines) that makes one of the claims below, add one item:
- "quote": the sentence exactly as written
- "box_2d": a tight box around the whole sentence, same format as above
- "category": one of
${claimCategoryPromptList("  ")}
One sentence may appear once per category it matches. Do not judge legality and do not cite any law. Report only what is written. Empty array if none.
"visual_flags": include "gambling_ui" if slot machines, casino games, jackpots or betting screens are shown. Empty array otherwise.
"subjects": where the image's main visual subjects are: one item per clearly visible human face ("face") and per product, bottle or package shown ("product"), each with a box_2d around it, same format as above. Empty array if none.`;

const box2dSchema: Schema = {
  type: Type.ARRAY,
  items: { type: Type.INTEGER },
  minItems: "4",
  maxItems: "4",
};

const storySchema: Schema = {
  type: Type.OBJECT,
  properties: {
    texts: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          content: { type: Type.STRING },
          box_2d: {
            type: Type.ARRAY,
            items: { type: Type.INTEGER },
            minItems: "4",
            maxItems: "4",
          },
          kind: { type: Type.STRING, enum: [...TEXT_KINDS] },
        },
        required: ["content", "box_2d", "kind"],
        propertyOrdering: ["content", "box_2d", "kind"],
      },
    },
    brands_visible: { type: Type.ARRAY, items: { type: Type.STRING } },
    claims: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          quote: { type: Type.STRING },
          box_2d: box2dSchema,
          category: { type: Type.STRING, enum: CLAIM_CATEGORY_IDS },
        },
        required: ["quote", "box_2d", "category"],
        propertyOrdering: ["quote", "box_2d", "category"],
      },
    },
    visual_flags: { type: Type.ARRAY, items: { type: Type.STRING, enum: [...VISUAL_FLAGS] } },
    subjects: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          kind: { type: Type.STRING, enum: [...SUBJECT_KINDS] },
          box_2d: box2dSchema,
        },
        required: ["kind", "box_2d"],
        propertyOrdering: ["kind", "box_2d"],
      },
    },
  },
  required: ["texts", "brands_visible", "claims", "visual_flags", "subjects"],
  propertyOrdering: ["texts", "brands_visible", "claims", "visual_flags", "subjects"],
};

/**
 * Validates and cleans the raw model output so the rule engine can trust its shape. Missing or broken
 * claims/visual_flags become empty arrays (older recordings have neither); unknown categories are dropped.
 */
export function parseStoryFacts(raw: unknown): StoryFacts {
  const obj = (raw ?? {}) as {
    texts?: unknown;
    brands_visible?: unknown;
    claims?: unknown;
    visual_flags?: unknown;
    subjects?: unknown;
  };
  const texts: StoryText[] = [];
  if (Array.isArray(obj.texts)) {
    for (const t of obj.texts as Array<Record<string, unknown>>) {
      const content = typeof t?.content === "string" ? t.content.trim() : "";
      const box = normalizeBox(t?.box_2d);
      if (!content || !box) continue;
      const kind = TEXT_KINDS.includes(t.kind as TextKind) ? (t.kind as TextKind) : "other";
      texts.push({ content, box_2d: box, kind });
    }
  }
  const brands_visible = Array.isArray(obj.brands_visible)
    ? obj.brands_visible.filter((b): b is string => typeof b === "string" && b.trim() !== "")
    : [];

  const claims: StoryClaim[] = [];
  const seen = new Set<string>();
  if (Array.isArray(obj.claims)) {
    for (const c of obj.claims as Array<Record<string, unknown>>) {
      const quote = typeof c?.quote === "string" ? c.quote.trim() : "";
      const box = normalizeBox(c?.box_2d);
      const category = typeof c?.category === "string" ? c.category : "";
      if (!quote || !box || !CLAIM_CATEGORY_IDS.includes(category)) continue;
      const key = `${category}|${quote}`;
      if (seen.has(key)) continue;
      seen.add(key);
      claims.push({ quote, box_2d: box, category });
    }
  }
  const visual_flags = Array.isArray(obj.visual_flags)
    ? [...new Set(obj.visual_flags.filter((f): f is VisualFlag => VISUAL_FLAGS.includes(f as VisualFlag)))]
    : [];

  const subjects: StorySubject[] = [];
  if (Array.isArray(obj.subjects)) {
    for (const s of obj.subjects as Array<Record<string, unknown>>) {
      const box = normalizeBox(s?.box_2d);
      if (box && SUBJECT_KINDS.includes(s?.kind as SubjectKind)) subjects.push({ kind: s.kind as SubjectKind, box_2d: box });
    }
  }

  return { texts, brands_visible, claims, visual_flags, subjects };
}

/**
 * Time limits, kept under the pages' own timeouts (story 30 s, Reels 45 s): one model gets `attempt` ms,
 * then the next is tried; after `budget` ms no new model is started. A slow free model (gemini-4-hydrogen
 * once took >30 s on a story it read in 4 s before) then costs one attempt, not the whole request.
 */
const STORY_LIMITS = { attemptTimeoutMs: 12_000, budgetMs: 16_000 };
const REELS_LIMITS = { attemptTimeoutMs: 20_000, budgetMs: 22_000 };

export async function extractStoryFacts(image: { base64: string; mimeType: string }, signal?: AbortSignal) {
  const ai = getClient();
  const { value: response, model } = await withModelFallback(getModelChain("story"), (model, abortSignal) =>
    ai.models.generateContent({
      model,
      contents: [
        {
          role: "user",
          parts: [{ inlineData: { data: image.base64, mimeType: image.mimeType } }, { text: STORY_PROMPT }],
        },
      ],
      config: {
        responseMimeType: "application/json",
        responseSchema: storySchema,
        // Extraction needs little reasoning; LOW roughly halves latency with the same boxes.
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        // No temperature override: newer Gemini models are tuned for the default and
        // can loop at low temperatures, which would truncate the JSON.
        abortSignal,
      },
    }),
    { ...STORY_LIMITS, signal },
  );

  const text = response.text;
  if (!text) throw new Error("Gemini boş yanıt döndürdü.");
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("Gemini yanıtı JSON olarak okunamadı.");
  }
  return { facts: parseStoryFacts(raw), model };
}

// --- Reels ---------------------------------------------------------------------

const REELS_PROMPT = `You are a precise transcription and on-screen text extraction tool for a short vertical video. You do not judge or interpret.

Return:
- "duration_s": the length of the video in seconds.
- "onscreen_texts": EVERY legible text overlay that appears on screen at any time (captions, stickers, labels, hashtags, mentions), including very small, faint, low-contrast text and text near the edges or corners.
  - One item per text line. Hashtags (#...) and mentions (@...) are ALWAYS separate items, even on the same line as other text.
  - "content": the text exactly as written, preserving Turkish characters (ç, ğ, ı, İ, ö, ş, ü) and the original case. Do not translate or correct.
  - "start_s": the first second the text is visible. "end_s": the last second it is visible.
  - "box_2d": a TIGHT box around the glyphs only while the text is visible, as [ymin, xmin, ymax, xmax], each an integer normalized to 0-1000 relative to the full video frame.
  - If the same text disappears and appears again later, return a separate item for each appearance.
- "transcript": EVERY sentence spoken in the audio, in order, verbatim in its original language without translating or correcting. "t": the second the sentence starts, "text": the sentence. Empty array if nobody speaks. Song lyrics count only if clearly sung by the person in the video.
- "spoken_disclosure": whether anyone in the audio SAYS that the video is an advertisement or a promotion (for example the words "reklam" or "tanıtım"). If so: present=true, "start_s" the second it is said, "quote" the exact words. Otherwise present=false, start_s=null, quote=null. On-screen text does not count here.
- "claims": every SPOKEN sentence that makes one of the risky claims listed below. Do not judge legality.
  - "t": the second the sentence starts. "quote": the sentence verbatim in its original language, without translating.
  - "category": the single best matching id from this list:
${claimCategoryPromptList("    ")}

All times are seconds from the start of the video, as decimals (for example 7.2).
Do not invent anything that is not seen or heard. Use empty arrays when there is nothing to report.`;

const reelsSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    duration_s: { type: Type.NUMBER },
    onscreen_texts: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          content: { type: Type.STRING },
          start_s: { type: Type.NUMBER },
          end_s: { type: Type.NUMBER },
          box_2d: {
            type: Type.ARRAY,
            items: { type: Type.INTEGER },
            minItems: "4",
            maxItems: "4",
          },
        },
        required: ["content", "start_s", "end_s", "box_2d"],
        propertyOrdering: ["content", "start_s", "end_s", "box_2d"],
      },
    },
    transcript: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: { t: { type: Type.NUMBER }, text: { type: Type.STRING } },
        required: ["t", "text"],
        propertyOrdering: ["t", "text"],
      },
    },
    spoken_disclosure: {
      type: Type.OBJECT,
      properties: {
        present: { type: Type.BOOLEAN },
        start_s: { type: Type.NUMBER, nullable: true },
        quote: { type: Type.STRING, nullable: true },
      },
      required: ["present", "start_s", "quote"],
      propertyOrdering: ["present", "start_s", "quote"],
    },
    claims: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          t: { type: Type.NUMBER },
          quote: { type: Type.STRING },
          category: { type: Type.STRING, enum: CLAIM_CATEGORY_IDS },
        },
        required: ["t", "quote", "category"],
        propertyOrdering: ["t", "quote", "category"],
      },
    },
  },
  required: ["duration_s", "onscreen_texts", "transcript", "spoken_disclosure", "claims"],
  propertyOrdering: ["duration_s", "onscreen_texts", "transcript", "spoken_disclosure", "claims"],
};

const seconds = (n: unknown): number | null => {
  const v = typeof n === "number" ? n : typeof n === "string" ? Number(n) : NaN;
  return Number.isFinite(v) && v >= 0 ? Math.round(v * 10) / 10 : null;
};

/** Validates and cleans the raw model output so the rule engine can trust its shape. */
export function parseReelsFacts(raw: unknown): ReelsFacts {
  const obj = (raw ?? {}) as Record<string, unknown>;
  const duration_s = seconds(obj.duration_s) ?? 0;

  const onscreen_texts: OnscreenText[] = [];
  if (Array.isArray(obj.onscreen_texts)) {
    for (const t of obj.onscreen_texts as Array<Record<string, unknown>>) {
      const content = typeof t?.content === "string" ? t.content.trim() : "";
      const box = normalizeBox(t?.box_2d);
      const a = seconds(t?.start_s);
      const b = seconds(t?.end_s);
      if (!content || !box || a === null || b === null) continue;
      let [start_s, end_s] = a <= b ? [a, b] : [b, a];
      if (duration_s > 0) {
        start_s = Math.min(start_s, duration_s);
        end_s = Math.min(end_s, duration_s);
      }
      onscreen_texts.push({ content, start_s, end_s, box_2d: box });
    }
  }
  onscreen_texts.sort((x, y) => x.start_s - y.start_s);

  const sd = (obj.spoken_disclosure ?? {}) as Record<string, unknown>;
  const present = sd.present === true;
  const spoken_disclosure = {
    present,
    start_s: present ? seconds(sd.start_s) : null,
    quote: present && typeof sd.quote === "string" && sd.quote.trim() ? sd.quote.trim() : null,
  };

  const claims: Claim[] = [];
  if (Array.isArray(obj.claims)) {
    for (const c of obj.claims as Array<Record<string, unknown>>) {
      const t = seconds(c?.t);
      const quote = typeof c?.quote === "string" ? c.quote.trim() : "";
      if (t === null || !quote) continue;
      const category = typeof c?.category === "string" ? c.category : "";
      if (!CLAIM_CATEGORY_IDS.includes(category)) continue;
      claims.push({ t, quote, category });
    }
  }
  claims.sort((x, y) => x.t - y.t);

  const transcript: SpokenLine[] = [];
  if (Array.isArray(obj.transcript)) {
    for (const l of obj.transcript as Array<Record<string, unknown>>) {
      const t = seconds(l?.t);
      const text = typeof l?.text === "string" ? l.text.trim() : "";
      if (t !== null && text) transcript.push({ t, text });
    }
  }
  transcript.sort((x, y) => x.t - y.t);

  return { duration_s, onscreen_texts, spoken_disclosure, claims, transcript };
}

/**
 * Inline video limit. The Gemini docs disagree (video page: inline "under 20MB total request size";
 * file-input page: 100 MB per request), so we keep the stricter one: base64 grows bytes by 4/3, so
 * ~14 MB of raw video is ~20 MB of request. Larger files go through the Files API.
 * https://ai.google.dev/gemini-api/docs/video-understanding
 */
export const INLINE_VIDEO_MAX_BYTES = 14 * 1024 * 1024;

/** Optional frame sampling override (GEMINI_VIDEO_FPS, valid range (0, 24]); Gemini's default is 1 fps. */
function videoFps(): number | undefined {
  const fps = Number(process.env.GEMINI_VIDEO_FPS);
  return Number.isFinite(fps) && fps > 0 && fps <= 24 ? fps : undefined;
}

/** Gemini's input token counts by modality (VIDEO, AUDIO, IMAGE, TEXT). */
export function inputTokens(details: { modality?: string; tokenCount?: number }[] | undefined): InputTokens | undefined {
  if (!details?.length) return undefined;
  const out: InputTokens = { video: 0, audio: 0, image: 0, text: 0 };
  for (const d of details) {
    const key = d.modality?.toLowerCase() as keyof InputTokens | undefined;
    if (key && key in out) out[key] += d.tokenCount ?? 0;
  }
  return out;
}

/** Uploads a large video to the Files API and waits until Gemini has processed it. */
async function uploadVideo(ai: GoogleGenAI, data: Buffer, mimeType: string) {
  let file = await ai.files.upload({
    file: new Blob([new Uint8Array(data)], { type: mimeType }),
    config: { mimeType },
  });
  const deadline = Date.now() + 120_000;
  while (file.state === FileState.PROCESSING) {
    if (Date.now() > deadline) throw new Error("Video işlenmesi zaman aşımına uğradı.");
    await new Promise((r) => setTimeout(r, 2000));
    file = await ai.files.get({ name: file.name! });
  }
  if (file.state === FileState.FAILED || !file.uri) throw new Error("Video Gemini'de işlenemedi.");
  return file;
}

export async function extractReelsFacts(video: { data: Buffer; mimeType: string }, signal?: AbortSignal) {
  const ai = getClient();
  const fps = videoFps();
  const videoMetadata = fps ? { fps } : undefined;

  const inline = video.data.byteLength <= INLINE_VIDEO_MAX_BYTES;
  const uploaded = inline ? null : await uploadVideo(ai, video.data, video.mimeType);
  const videoPart: Part = uploaded
    ? { fileData: { fileUri: uploaded.uri, mimeType: uploaded.mimeType ?? video.mimeType }, videoMetadata }
    : { inlineData: { data: video.data.toString("base64"), mimeType: video.mimeType }, videoMetadata };

  try {
    const { value: response, model } = await withModelFallback(getModelChain("reels"), (model, abortSignal) =>
      ai.models.generateContent({
        model,
        contents: [{ role: "user", parts: [videoPart, { text: REELS_PROMPT }] }],
        config: {
          responseMimeType: "application/json",
          responseSchema: reelsSchema,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          abortSignal,
        },
      }),
      { ...REELS_LIMITS, signal },
    );
    const text = response.text;
    if (!text) throw new Error("Gemini boş yanıt döndürdü.");
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      throw new Error("Gemini yanıtı JSON olarak okunamadı.");
    }
    return {
      facts: parseReelsFacts(raw),
      model,
      upload: inline ? "inline" : "files",
      tokens: inputTokens(response.usageMetadata?.promptTokensDetails),
      fps: fps ?? 1,
    } as const;
  } finally {
    if (uploaded?.name) await ai.files.delete({ name: uploaded.name }).catch(() => undefined);
  }
}
